import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { opencodeAdapter } from '../server/adapters/opencode/index.ts';
import { createNvidiaChat } from '../server/chat/nvidia.ts';
import { startServer } from '../server/app.ts';
import { AgentOfficePlugin } from '../integrations/opencode/agent-office.mjs';
import type { ChatRequest } from '../server/chat/types.ts';
import type { ChatStreamEvent } from '../shared/chat.ts';
import { OfficeEngine } from '../shared/engine.ts';
import { rawRequest } from './helpers/http.ts';

const token = 'a'.repeat(48);
const fixture = { v: 1, source: 'hook', ts: Date.now(), payload: { hook_event_name: 'SessionStart', session_id: 'ses_test', cwd: '/project/slax' } };
function request(): ChatRequest {
  const engine = new OfficeEngine();
  engine.ingest(opencodeAdapter.normalize(fixture, Date.now())[0]);
  return { agent: engine.snapshot().agents[0], message: 'O que está fazendo?', history: [], locale: 'pt-BR' };
}
afterEach(() => { vi.unstubAllGlobals(); });

describe('OpenCode adapter', () => {
  it('validates lifecycle data and strips prompts, outputs, errors, arguments and keys', () => {
    const data = { ...fixture, payload: { ...fixture.payload, prompt: 'SECRET', output: 'SECRET', api_key: 'SECRET', tool_input: { command: 'SECRET' } } };
    const events = opencodeAdapter.normalize(data, Date.now());
    expect(events[0].provider).toBe('opencode');
    expect(events[0].kind).toBe('session.start');
    expect(JSON.stringify(events)).not.toContain('SECRET');
    expect(opencodeAdapter.normalize({ ...fixture, payload: { ...fixture.payload, session_id: '../bad' } }, Date.now())).toEqual([]);
    expect(opencodeAdapter.normalize(null, Date.now())).toEqual([]);
    expect(opencodeAdapter.normalize({ ...fixture, source: 'simulator' }, Date.now())[0].simulated).toBe(true);
  });

  it('plugin sends real lifecycle/subagent/tool events with no raw messages and never blocks on an unavailable office', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'office-opencode-'));
    const configFile = path.join(dir, 'config.json');
    fs.writeFileSync(configFile, JSON.stringify({ token, port: 4317 }));
    const sent: Record<string, unknown>[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url, options: RequestInit) => {
      sent.push(JSON.parse(String(options.body))); return new Response('', { status: 202 });
    }));
    try {
      const plugin = await AgentOfficePlugin({ directory: '/project/slax' }, { configFile });
      await plugin.event({ event: { type: 'session.created', properties: { info: { id: 'ses_parent', title: 'SECRET' } } } });
      await plugin.event({ event: { type: 'session.created', properties: { info: { id: 'ses_child', parentID: 'ses_parent' } } } });
      await plugin['tool.execute.before']({ sessionID: 'ses_child', tool: 'read', callID: 'tool_1', args: { secret: 'SECRET' } });
      await plugin.event({ event: { type: 'session.status', properties: { sessionID: 'ses_parent', status: { type: 'busy' } } } });
      await plugin.event({ event: { type: 'message.updated', properties: { info: { role: 'assistant', sessionID: 'ses_parent', modelID: 'nvidia/nemotron-3-ultra-550b-a55b', content: 'SECRET' } } } });
      await plugin.event({ event: { type: 'session.idle', properties: { sessionID: 'ses_parent' } } });
      await vi.waitFor(() => expect(sent.length).toBe(6));
      const events = sent.flatMap(body => opencodeAdapter.normalize(body, Date.now()));
      expect(events.map(e => e.kind)).toEqual(['session.start', 'subagent.start', 'tool.start', 'prompt.submit', 'notification', 'turn.stop']);
      expect(events[4].model).toBe('nvidia/nemotron-3-ultra-550b-a55b');
      expect(events[2].sessionId).toBe('ses_parent'); expect(events[2].agentId).toBe('ses_child');
      expect(JSON.stringify(sent)).not.toContain('SECRET');
      vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
      await expect(plugin['tool.execute.after']({ sessionID: 'ses_parent', tool: 'read' })).resolves.toBeUndefined();
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
});

describe('NVIDIA side chat', () => {
  it('uses the configured NVIDIA model, sanitized activity and chat history without tools or terminal memory claims', async () => {
    let body: Record<string, unknown> = {};
    const adapter = createNvidiaChat({ key: 'TEST-KEY', model: 'nvidia/nemotron-3-ultra-550b-a55b', fetchFn: async (_url, init) => {
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer TEST-KEY');
      expect(init?.redirect).toBe('error');
      body = JSON.parse(String(init?.body));
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'Estou acompanhando a atividade.' } }] });
    } });
    const events: ChatStreamEvent[] = [];
    const req = request(); req.history = [{ role: 'agent', text: 'Resposta anterior' }];
    await adapter.send(req, event => events.push(event), new AbortController().signal);
    expect(body.model).toBe('nvidia/nemotron-3-ultra-550b-a55b');
    expect(body.chat_template_kwargs).toEqual({ enable_thinking: false });
    expect(body).not.toHaveProperty('tools');
    expect(JSON.stringify(body)).toContain('cannot see the terminal conversation');
    expect(JSON.stringify(body)).not.toContain('TEST-KEY');
    expect(events).toEqual([{ type: 'start' }, { type: 'delta', text: 'Estou acompanhando a atividade.' }, { type: 'done', text: 'Estou acompanhando a atividade.' }]);
  });

  it.each([401, 429, 500])('sanitizes provider failures (%s)', async (status) => {
    const adapter = createNvidiaChat({ key: 'TEST-KEY', model: 'test', fetchFn: async () => new Response('SECRET', { status, headers: { 'retry-after': '90' } }) });
    const events: ChatStreamEvent[] = [];
    await adapter.send(request(), e => events.push(e), new AbortController().signal);
    expect(JSON.stringify(events)).not.toContain('SECRET');
    expect(events.at(-1)).toEqual({ type: 'error', code: status === 429 ? 'busy' : 'agent_failed' });
  });

  it('retries a temporary rate limit and respects cancellation', async () => {
    let calls = 0;
    const adapter = createNvidiaChat({ key: 'test', model: 'test', fetchFn: async () => ++calls === 1
      ? new Response('', { status: 429, headers: { 'retry-after': '0' } })
      : Response.json({ choices: [{ message: { content: 'ok' } }] }) });
    const events: ChatStreamEvent[] = [];
    await adapter.send(request(), e => events.push(e), new AbortController().signal);
    expect(calls).toBe(2); expect(events.at(-1)).toEqual({ type: 'done', text: 'ok' });
    const ac = new AbortController(); ac.abort();
    const canceled: ChatStreamEvent[] = [];
    await adapter.send(request(), e => canceled.push(e), ac.signal);
    expect(canceled.at(-1)).toEqual({ type: 'error', code: 'aborted' });
  });

  it('works through authenticated ingest and protected chat endpoints', async () => {
    const nvidia = createNvidiaChat({ key: 'test', model: 'test', fetchFn: async () => Response.json({ choices: [{ message: { content: 'NVIDIA OK' } }] }) });
    const server = await startServer({ port: 0, token, staticDir: null, quiet: true, chat: true, chatAdapters: [nvidia] });
    try {
      const ingest = await rawRequest(server.port, { path: '/api/events/opencode', method: 'POST', headers: { 'content-type': 'application/json', 'x-agent-office-token': token }, body: JSON.stringify(fixture) });
      expect(ingest.status).toBe(202);
      const info = (await rawRequest(server.port, { path: '/api/chat' })).json<{ token: string }>();
      const reply = await rawRequest(server.port, { path: '/api/chat/opencode%3Ases_test', method: 'POST', headers: { 'content-type': 'application/json', 'x-agent-office-chat': info.token }, body: JSON.stringify({ message: 'oi', locale: 'pt-BR' }) });
      expect(reply.status).toBe(200); expect(reply.body).toContain('NVIDIA OK');
      expect((await rawRequest(server.port, { path: '/api/chat/opencode%3Ases_test', method: 'POST', headers: { 'content-type': 'application/json', Origin: 'https://foreign.example' }, body: '{}' })).status).toBe(403);
    } finally { await server.close(); }
  });
});
