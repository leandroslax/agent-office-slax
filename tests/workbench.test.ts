import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Workbench } from '../server/workbench.ts';
import { OfficeEngine } from '../shared/engine.ts';
import { SH_AGENTS } from '../shared/software-house.ts';
import type { WorkSession } from '../shared/workbench.ts';
import { rawRequest, type RawResponse } from './helpers/http.ts';

const token = 'a'.repeat(48);
let root: string, server: http.Server, port: number, work: Workbench, engine: OfficeEngine;
let sent: { path: string; directory: string | null; body: Record<string, unknown> }[];
let status: Record<string, { type: string }>, permissions: unknown[], questions: unknown[];
let messages: unknown[];
let ancestors: Record<string, { parentID: string; directory: string }>;
let counter = 0;
const fetchFn: typeof fetch = async (input, init) => {
  const url = new URL(String(input));
  const body = init?.body ? JSON.parse(String(init.body)) : {};
  sent.push({ path: url.pathname, directory: url.searchParams.get('directory'), body });
  expect(new Headers(init?.headers).get('Authorization')).toBe('Basic ' + Buffer.from('opencode:private-test-password-123456789').toString('base64'));
  if (url.pathname === '/session' && init?.method === 'POST') return Response.json({ id: 'ses_' + ++counter });
  if (url.pathname === '/agent') return Response.json(['projetos','build','frontend','backend','qa','devops', ...SH_AGENTS.map(agent => agent.id)].map(name => ({ name })));
  if (url.pathname === '/session/status') return Response.json(status);
  if (url.pathname === '/permission') return Response.json(permissions);
  if (url.pathname === '/question') return Response.json(questions);
  if (url.pathname.endsWith('/message')) return Response.json(messages);
  if (url.pathname.endsWith('/prompt_async')) return new Response(null, { status: 204 });
  if (ancestors[url.pathname]) return Response.json(ancestors[url.pathname]);
  return Response.json(true);
};
const request = (route: string, body?: unknown, headers: Record<string, string> = {}): Promise<RawResponse> => rawRequest(port, {
  path: '/api/workbench' + route, method: body === undefined ? 'GET' : 'POST',
  headers: { 'content-type': 'application/json', 'x-agent-office-chat': token, ...headers },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
const create = async () => {
  expect((await request('/projects', { name: 'demo' })).status).toBe(201);
  return (await request('/projects/demo/sessions', {})).json<{ id: string }>().id;
};
beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'office-workbench-')); sent = []; status = {}; permissions = []; questions = []; messages = []; ancestors = {}; counter = 0;
  engine = new OfficeEngine();
  work = new Workbench({ engine, token, root: path.join(root, 'projects'), file: path.join(root, 'registry.json'), model: 'nvidia/test',
    url: 'http://127.0.0.1:14522', password: 'private-test-password-123456789', fetchFn, monitor: false });
  server = http.createServer((req, res) => { void work.handle(req, res, new URL(req.url || '/', 'http://local').pathname); });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as { port: number }).port;
});
afterEach(async () => { work.close(); await new Promise<void>(resolve => server.close(() => resolve())); fs.rmSync(root, { recursive: true, force: true }); });

describe('real OpenCode workbench gateway', () => {
  it('creates one persistent project coordinator and always reopens the same native session', async () => {
    const first = await request('/coordination', {});
    expect(first.status).toBe(201);
    const session = first.json<WorkSession>(); expect(session.agent).toBe('projetos');
    expect((await request('/coordination', {})).json<WorkSession>().id).toBe(session.id);
    expect(sent.filter(p => p.path === '/session')).toHaveLength(1);
    expect(engine.getAgent(`opencode:${session.id}`)?.name).toBe('Coordenador de Projetos');
    expect(engine.getAgent(`opencode:${session.id}`)?.role).toBe('Projetos e produto');
    expect((await request(`/sessions/${session.id}/messages`, { message: 'Priorize meu backlog.', agent: 'build' })).status).toBe(202);
    expect(sent.find(p => p.path.endsWith('/prompt_async'))?.body.agent).toBe('projetos');
    const registry = JSON.parse(fs.readFileSync(path.join(root, 'registry.json'), 'utf8'));
    expect(registry.sessions.filter((s: WorkSession) => s.agent === 'projetos')).toHaveLength(1);
  });

  it('learns a specialist from native metadata and continues that specialist in its direct chat', async () => {
    const session = await create();
    ancestors['/session/ses_frontend'] = { parentID: session, directory: fs.realpathSync(path.join(root, 'projects', 'demo')) };
    const route = `/sessions/${session}/agents/ses_frontend`;
    messages = [{ info: { id: 'msg_frontend', role: 'assistant', agent: 'frontend' }, parts: [{ type: 'text', text: 'Frontend concluído.' }] }];
    expect((await request(route)).status).toBe(200);
    expect(engine.getAgent(`opencode:${session}:ses_frontend`)?.role).toBe('Frontend e experiência');
    expect((await request(route + '/messages', { message: 'Ajuste este componente.', agent: 'build' })).status).toBe(202);
    expect(sent.filter(p => p.path.endsWith('/prompt_async')).at(-1)?.body.agent).toBe('frontend');
    const registry = JSON.parse(fs.readFileSync(path.join(root, 'registry.json'), 'utf8'));
    expect(registry.nativeAgents.ses_frontend).toBe('frontend');
    expect((await request('')).json<Record<string, unknown>>().nativeAgents).toBeUndefined();
  });

  it('targets a verified child session and rejects foreign agents without exposing their messages', async () => {
    const session = await create();
    ancestors['/session/ses_child'] = { parentID: session, directory: fs.realpathSync(path.join(root, 'projects', 'demo')) };
    ancestors['/session/ses_foreign'] = { parentID: 'ses_other', directory: '/elsewhere' };
    const route = `/sessions/${session}/agents/ses_child`;
    expect((await request(route)).status).toBe(200);
    expect(sent.some(s => s.path === '/session/ses_child/message')).toBe(true);
    expect((await request(route + '/messages', { message: 'Ajuste somente sua parte.', agent: 'build' })).status).toBe(202);
    expect(sent.filter(s => s.path.endsWith('/prompt_async')).map(s => s.path)).toEqual(['/session/ses_child/prompt_async']);
    work.consume({ payload: { type: 'session.status', properties: { sessionID: 'ses_child', status: { type: 'idle' } } } });
    expect((await request(route + '/messages', { message: 'Continue.', agent: 'build' })).status).toBe(202);
    expect((await request(route + '/abort', {})).status).toBe(200);
    expect(sent.some(s => s.path === '/session/ses_child/abort')).toBe(true);
    permissions = [{ id: 'perm_root', sessionID: session, permission: 'bash', patterns: [] }, { id: 'perm_child', sessionID: 'ses_child', permission: 'bash', patterns: [] }];
    expect((await request(route)).json<{ permissions: { id: string }[] }>().permissions.map(p => p.id)).toEqual(['perm_child']);
    expect((await request(route + '/permissions/perm_root', { reply: 'once' })).status).toBe(404);
    expect((await request(route + '/access', { enabled: true })).status).toBe(404);
    const before = sent.filter(s => s.path.endsWith('/message')).length;
    expect((await request(`/sessions/${session}/agents/ses_foreign`)).status).toBe(404);
    expect(sent.filter(s => s.path.endsWith('/message'))).toHaveLength(before);
  });

  it('archives only idle projects, preserves their history, revokes full access and permits restoration', async () => {
    const session = await create();
    await request(`/sessions/${session}/access`, { enabled: true });
    status = { [session]: { type: 'busy' } };
    expect((await request('/projects/demo/archive', { archived: true })).status).toBe(409);
    status = {};
    permissions = [{ id: 'perm_pending', sessionID: session, permission: 'bash', patterns: [] }];
    expect((await request('/projects/demo/archive', { archived: true })).status).toBe(409);
    permissions = [];
    status = { ses_foreign_busy: { type: 'busy' } };
    ancestors['/session/ses_foreign_busy'] = { parentID: 'another_root', directory: '/other-project' };
    expect((await request('/projects/demo/archive', { archived: true })).status).toBe(200);
    const registry = JSON.parse(fs.readFileSync(path.join(root, 'registry.json'), 'utf8'));
    expect(registry.projects[0].archivedAt).toBeGreaterThan(0); expect(registry.sessions[0].fullAccess).toBeUndefined();
    expect((await request(`/sessions/${session}`)).status).toBe(200);
    expect((await request('/projects/demo/sessions', {})).status).toBe(409);
    expect((await request(`/sessions/${session}/messages`, { message: 'test', agent: 'build' })).status).toBe(409);
    expect((await request(`/sessions/${session}/access`, { enabled: true })).status).toBe(409);
    expect((await request('/projects/demo/archive', { archived: false })).status).toBe(200);
    expect((await request('/projects/demo/sessions', {})).status).toBe(201);
  });

  it('requires a per-run token for mutations and validates project paths before touching the runner', async () => {
    expect((await request('/projects', { name: 'demo' }, { 'x-agent-office-chat': 'wrong' })).status).toBe(403);
    for (const name of ['../escape', '/etc', 'A', 'a/b', '.', 'a'.repeat(49)]) expect((await request('/projects', { name })).status).toBe(400);
    expect(sent).toHaveLength(0);
    expect((await request('/projects', { name: 'demo' })).status).toBe(201);
    expect((await request('/projects', { name: 'demo' })).status).toBe(409);
    fs.rmdirSync(path.join(root, 'projects', 'demo')); fs.symlinkSync(os.tmpdir(), path.join(root, 'projects', 'demo'));
    expect((await request('/projects/demo/sessions', {})).status).toBe(400);
    expect(sent).toHaveLength(0);
  });

  it('creates real sessions, persists the registry, and submits subsequent requests to the same session', async () => {
    const session = await create();
    expect((await request(`/sessions/${session}/messages`, { message: 'Crie um arquivo.', agent: 'build' })).status).toBe(202);
    // A reservation remains until OpenCode reports idle, so a quick double-send cannot create two prompts.
    expect((await request(`/sessions/${session}/messages`, { message: 'Agora ajuste o arquivo.', agent: 'build' })).status).toBe(409);
    work.consume({ payload: { type: 'session.idle', properties: { sessionID: session } } });
    expect((await request(`/sessions/${session}/messages`, { message: 'Agora ajuste o arquivo.', agent: 'build' })).status).toBe(202);
    const prompts = sent.filter(s => s.path.endsWith('/prompt_async'));
    expect(prompts.map(p => p.path)).toEqual([`/session/${session}/prompt_async`, `/session/${session}/prompt_async`]);
    expect(prompts[0].directory).toBe(fs.realpathSync(path.join(root, 'projects', 'demo')));
    expect(prompts[0].body).toEqual({ agent: 'build', model: { providerID: 'nvidia', modelID: 'nvidia/test' }, parts: [{ type: 'text', text: 'Crie um arquivo.' }] });
    const restored = new Workbench({ engine, token, root: path.join(root, 'projects'), file: path.join(root, 'registry.json'), model: 'test', url: 'http://127.0.0.1:14522', password: 'private-test-password-123456789', fetchFn, monitor: false });
    try {
      const registry = JSON.parse(fs.readFileSync(path.join(root, 'registry.json'), 'utf8'));
      expect(registry.sessions[0].id).toBe(session); expect(registry.sessions[0].title).toBe('Crie um arquivo.');
      expect(fs.statSync(path.join(root, 'registry.json')).mode & 0o777).toBe(0o600);
    } finally { restored.close(); }
  });

  it('rejects unknown sessions, invalid modes and overlapping turns, and supports interruption', async () => {
    expect((await request('/sessions/ses_host/messages', { message: 'test', agent: 'build' })).status).toBe(404);
    const session = await create();
    expect((await request(`/sessions/${session}/messages`, { message: 'test', agent: '--shell' })).status).toBe(400);
    status[session] = { type: 'busy' };
    expect((await request(`/sessions/${session}/messages`, { message: 'test', agent: 'build' })).status).toBe(409);
    expect((await request(`/sessions/${session}/abort`, {})).status).toBe(200);
    expect(sent.at(-1)?.path).toBe(`/session/${session}/abort`);
    status = {};
    fs.writeFileSync(path.join(root, 'runner-maintenance'), 'maintenance');
    expect((await request(`/sessions/${session}/messages`, { message: 'test', agent: 'build' })).status).toBe(503);
  });

  it('returns real history, tool results and pending permissions without provider credentials', async () => {
    const session = await create();
    messages = [{ info: { id: 'msg_1', role: 'assistant' }, parts: [{ type: 'text', text: 'Concluído' }, { type: 'tool', tool: 'read', state: { status: 'completed', input: {}, output: 'nvapi-SENSITIVE123' } }] }];
    permissions = [{ id: 'perm_1', sessionID: session, permission: 'bash', patterns: ['npm test'], metadata: { secret: 'not-visible' } }, { id: 'perm_other', sessionID: 'ses_other', patterns: [] }];
    const result = await request(`/sessions/${session}`);
    expect(result.status).toBe(200); expect(result.body).toContain('Concluído'); expect(result.body).toContain('npm test');
    expect(result.body).not.toContain('SENSITIVE123'); expect(result.body).not.toContain('not-visible'); expect(result.body).not.toContain('perm_other');
  });
  it('streams live answer text from deltas, hides reasoning, and clears it at the end of the run', async () => {
    const session = await create();
    messages = [{
      info: { id: 'msg_live', role: 'assistant', time: { created: 10 } },
      parts: [
        { id: 'prt_reason', type: 'reasoning', text: '' },
        { id: 'prt_answer', type: 'text', text: '' },
      ],
    }];
    work.consume({ payload: { type: 'message.updated', properties: { sessionID: session, info: { id: 'msg_live', role: 'assistant' } } } });
    work.consume({ payload: { type: 'message.part.updated', properties: { sessionID: session, part: { id: 'prt_reason', messageID: 'msg_live', sessionID: session, type: 'reasoning', text: '' } } } });
    work.consume({ payload: { type: 'message.part.updated', properties: { sessionID: session, part: { id: 'prt_answer', messageID: 'msg_live', sessionID: session, type: 'text', text: '' } } } });
    work.consume({ payload: { type: 'message.part.delta', properties: { sessionID: session, messageID: 'msg_live', partID: 'prt_reason', field: 'text', delta: 'SECRET REASONING' } } });
    work.consume({ payload: { type: 'message.part.delta', properties: { sessionID: session, messageID: 'msg_live', partID: 'prt_answer', field: 'text', delta: 'Olá' } } });
    work.consume({ payload: { type: 'message.part.delta', properties: { sessionID: session, messageID: 'msg_live', partID: 'prt_answer', field: 'text', delta: ' mundo' } } });
    const live = (await request(`/sessions/${session}`)).json<{ messages: { parts: { text?: string }[] }[] }>();
    expect(live.messages).toHaveLength(1);
    expect(live.messages[0].parts.map(p => p.text)).toEqual(['Olá mundo']);
    expect(JSON.stringify(live)).not.toContain('SECRET REASONING');

    work.consume({ payload: { type: 'session.idle', properties: { sessionID: session } } });
    messages = [{
      info: { id: 'msg_live', role: 'assistant', time: { created: 10, completed: 20 } },
      parts: [
        { id: 'prt_reason', type: 'reasoning', text: 'SECRET REASONING' },
        { id: 'prt_answer', type: 'text', text: 'Olá mundo final' },
      ],
    }];
    const final = (await request(`/sessions/${session}`)).json<{ messages: { parts: { text?: string; id?: string }[]; createdAt?: number; completedAt?: number }[] }>();
    expect(final.messages[0].parts.map(p => p.text)).toEqual(['Olá mundo final']);
    expect(final.messages[0].createdAt).toBe(10);
    expect(final.messages[0].completedAt).toBe(20);
  });

  it('pushes authenticated change events for the selected conversation', async () => {
    const session = await create();
    expect((await request(`/sessions/${session}/stream`, undefined, { 'x-agent-office-chat': 'wrong' })).status).toBe(403);
    const stream = await new Promise<{ req: http.ClientRequest; res: http.IncomingMessage; text: () => string; close: () => void }>((resolve, reject) => {
      let text = '';
      const req = http.get({
        host: '127.0.0.1', port, path: `/api/workbench/sessions/${session}/stream`,
        headers: { 'x-agent-office-chat': token },
      }, (res) => {
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => { text += chunk; });
        resolve({ req, res, text: () => text, close: () => { req.destroy(); res.destroy(); } });
      });
      req.on('error', reject);
    });
    try {
      work.consume({ payload: { type: 'session.status', properties: { sessionID: session, status: { type: 'busy' } } } });
      await vi.waitFor(() => expect(stream.text()).toContain('event: change'));
    } finally {
      stream.close();
    }
  });

  it('shows the real tool failure and retrying subagent instead of an empty answer', async () => {
    const session = await create();
    messages = [{ info: { id: 'msg_empty', role: 'assistant' }, parts: [{ type: 'text', text: '' }] }, { info: { id: 'msg_task', role: 'assistant' }, parts: [{ type: 'tool', tool: 'task', state: { status: 'error', error: 'NVIDIA HTTP 429', input: { description: 'QA' } } }] }];
    status[session] = { type: 'retry' };
    const result = (await request(`/sessions/${session}`)).json<{ messages: { id: string; parts: { error: string }[] }[]; runs: { status: string }[] }>();
    expect(result.messages).toHaveLength(1); expect(result.messages[0].parts[0].error).toBe('NVIDIA HTTP 429'); expect(result.runs[0].status).toBe('retry');
  });

  it('limits concurrent work across different projects, not only within one project', async () => {
    const first = await create();
    await request('/projects', { name: 'two' });
    const second = (await request('/projects/two/sessions', {})).json<{ id: string }>().id;
    await request('/projects', { name: 'three' });
    const third = (await request('/projects/three/sessions', {})).json<{ id: string }>().id;
    for (const sessionID of [first, second]) work.consume({ payload: { type: 'session.status', properties: { sessionID, status: { type: 'busy' } } } });
    status[first] = { type: 'busy' };
    expect((await request(`/sessions/${first}/messages`, { message: 'test', agent: 'build' })).status).toBe(409);
    expect((await request(`/sessions/${third}/messages`, { message: 'test', agent: 'build' })).status).toBe(429);
    work.consume({ payload: { type: 'session.idle', properties: { sessionID: first } } });
    expect((await request(`/sessions/${third}/messages`, { message: 'test', agent: 'build' })).status).toBe(202);
  });

  it('only replies to permissions and questions owned by the selected web session', async () => {
    const session = await create();
    permissions = [{ id: 'perm_other', sessionID: 'ses_other', patterns: [] }, { id: 'perm_1', sessionID: session, permission: 'bash', patterns: ['npm test'] }];
    expect((await request(`/sessions/${session}/permissions/perm_other`, { reply: 'once' })).status).toBe(404);
    expect((await request(`/sessions/${session}/permissions/perm_1`, { reply: 'always' })).status).toBe(400);
    expect((await request(`/sessions/${session}/permissions/perm_1`, { reply: 'once' })).status).toBe(200);
    expect(sent.at(-1)?.body).toEqual({ reply: 'once' });
    questions = [{ id: 'question_1', sessionID: session, questions: [{ question: 'Qual formato?' }] }];
    expect((await request(`/sessions/${session}/questions/question_1`, { answers: [] })).status).toBe(400);
    expect((await request(`/sessions/${session}/questions/question_1`, { answers: [['Markdown']] })).status).toBe(200);
    expect(sent.at(-1)?.body).toEqual({ answers: [['Markdown']] });
  });

  it('translates real runner events into monitor states without sending the prompt or tool output into the office', async () => {
    const session = await create();
    const send = (type: string, properties: unknown) => work.consume({ directory: path.join(root, 'projects', 'demo'), payload: { type, properties } });
    send('session.status', { sessionID: session, status: { type: 'busy' } });
    send('message.part.updated', { part: { sessionID: session, type: 'tool', tool: 'write', callID: 'call_1', state: { status: 'running', input: 'SECRET' } } });
    send('message.part.updated', { part: { sessionID: session, type: 'tool', tool: 'write', callID: 'call_1', state: { status: 'completed', output: 'SECRET' } } });
    send('session.idle', { sessionID: session });
    const snapshot = engine.snapshot(); expect(snapshot.agents[0].provider).toBe('opencode'); expect(snapshot.agents[0].simulated).toBe(false);
    expect(snapshot.agents[0].toolCount).toBe(1); expect(snapshot.agents[0].state).toBe('done');
    expect(JSON.stringify(snapshot)).not.toContain('SECRET');
    send('session.status', { sessionID: 'ses_not_owned', status: { type: 'busy' } });
    expect(engine.snapshot().agents).toHaveLength(1);
  });

  it('can approve a verified child agent in the same project, while rejecting unrelated sessions', async () => {
    const session = await create();
    ancestors['/session/ses_child'] = { parentID: session, directory: fs.realpathSync(path.join(root, 'projects', 'demo')) };
    ancestors['/session/ses_foreign'] = { parentID: 'ses_elsewhere', directory: '/different-project' };
    permissions = [{ id: 'perm_child', sessionID: 'ses_child', permission: 'bash', patterns: ['npm test'] }, { id: 'perm_foreign', sessionID: 'ses_foreign', patterns: [] }];
    const history = (await request(`/sessions/${session}`)).json<{ permissions: { id: string }[] }>();
    expect(history.permissions.map(p => p.id)).toEqual(['perm_child']);
    expect((await request(`/sessions/${session}/permissions/perm_child`, { reply: 'once' })).status).toBe(200);
    expect((await request(`/sessions/${session}/permissions/perm_foreign`, { reply: 'once' })).status).toBe(404);
    expect(engine.snapshot().agents.some(a => a.agentId === 'ses_child' && a.state === 'waiting')).toBe(true);
  });

  it('persists scoped permission grants, honors autonomous mode and protects sensitive operations', async () => {
    const session = await create();
    const permission = (id: string, patterns: string[]) => ({ id, sessionID: session, permission: 'bash', patterns });
    permissions = [permission('perm_project', ['npm test'])];
    expect((await request(`/sessions/${session}/permissions/perm_project`, { reply: 'once', grant: 'project' })).status).toBe(200);
    const policy = (await request('/permissions')).json<{ permissions: { autonomous: boolean; grants: { id: string; scope: string; project?: string }[] } }>().permissions;
    expect(policy.grants).toEqual(expect.arrayContaining([expect.objectContaining({ scope: 'project', project: 'demo' })]));
    const projectGrant = policy.grants.find((grant) => grant.scope === 'project')!;

    sent.length = 0;
    permissions = [permission('perm_off', ['npm run build'])];
    work.consume({ payload: { type: 'permission.asked', properties: { sessionID: session } } });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(sent.some((entry) => entry.path === '/permission/perm_off/reply')).toBe(false);

    expect((await request('/permissions', { autonomous: true })).status).toBe(200);
    work.consume({ payload: { type: 'permission.asked', properties: { sessionID: session } } });
    await expect.poll(() => sent.some((entry) => entry.path === '/permission/perm_off/reply' && entry.body.reply === 'once')).toBe(true);
    const stored = JSON.parse(fs.readFileSync(path.join(root, 'permissions.json'), 'utf8')) as { autonomous: boolean; grants: { id: string }[] };
    expect(stored.autonomous).toBe(true);
    expect(stored.grants.some((grant) => grant.id === projectGrant.id)).toBe(true);

    permissions = [permission('perm_sudo', ['sudo rm -rf /'])];
    expect((await request(`/sessions/${session}/permissions/perm_sudo`, { reply: 'once', grant: 'project' })).status).toBe(409);
    expect((await request(`/sessions/${session}/permissions/perm_sudo`, { reply: 'once', grant: 'software-house' })).status).toBe(409);
    expect((await request(`/sessions/${session}/permissions/perm_sudo`, { reply: 'once', grant: 'operation' })).status).toBe(200);
    const inspected = (await request(`/sessions/${session}`)).json<{ permissions: { id: string; sensitivity?: string }[] }>();
    expect(inspected.permissions.find((item) => item.id === 'perm_sudo')?.sensitivity).toBeTruthy();

    expect((await request('/permissions', { revoke: projectGrant.id })).status).toBe(200);
    const reloaded = new Workbench({ engine, token, root: path.join(root, 'projects'), file: path.join(root, 'registry.json'), model: 'nvidia/test', url: 'http://127.0.0.1:14522', password: 'private-test-password-123456789', fetchFn, monitor: false });
    const persisted = (reloaded as unknown as { permissionPolicy: { grants: { id: string }[]; autonomous: boolean } }).permissionPolicy;
    expect(persisted.autonomous).toBe(true);
    expect(persisted.grants.some((grant) => grant.id === projectGrant.id)).toBe(false);
    reloaded.close();
  });

  it('surfaces sensitive pending permissions on full-access employees and allows localhost checks', async () => {
    const employee = await work.ensureEmployeeSession('rafael');
    await request(`/sessions/${employee.id}/access`, { enabled: true });
    permissions = [{ id: 'perm_local', sessionID: employee.id, permission: 'bash', patterns: ['npm run dev -- --host 0.0.0.0 --port 5173', 'curl -s http://localhost:5173'] }];
    const inspected = (await request(`/sessions/${employee.id}`)).json<{ permissions: { id: string; sensitivity?: string }[] }>();
    expect(inspected.permissions.find((item) => item.id === 'perm_local')?.sensitivity).toBeUndefined();

    permissions = [{ id: 'perm_external', sessionID: employee.id, permission: 'bash', patterns: ['curl -s https://example.com'] }];
    const approvals = (await request('/approvals')).json<{ sessions: { session: { id: string }; permissions: { id: string; sensitivity?: string }[] }[] }>();
    const row = approvals.sessions.find((item) => item.session.id === employee.id);
    expect(row?.permissions.some((item) => item.id === 'perm_external' && item.sensitivity)).toBe(true);
  });

  it('restricts the Software House grant to the 23 employees', async () => {
    const normal = await create();
    permissions = [{ id: 'perm_normal', sessionID: normal, permission: 'bash', patterns: ['npm test'] }];
    expect((await request(`/sessions/${normal}/permissions/perm_normal`, { reply: 'once', grant: 'software-house' })).status).toBe(409);
    const employee = await work.ensureEmployeeSession('alex');
    permissions = [{ id: 'perm_employee', sessionID: employee.id, permission: 'bash', patterns: ['npm test'] }];
    expect((await request(`/sessions/${employee.id}/permissions/perm_employee`, { reply: 'once', grant: 'software-house' })).status).toBe(200);
    const policy = (await request('/permissions')).json<{ permissions: { grants: { scope: string }[] } }>().permissions;
    expect(policy.grants.some((grant) => grant.scope === 'software-house')).toBe(true);
  });

  it('protects sensitive operations even under legacy full access, except an authorized deploy task', async () => {
    const session = await create();
    await request(`/sessions/${session}/access`, { enabled: true });
    sent.length = 0;
    permissions = [{ id: 'perm_sudo', sessionID: session, permission: 'bash', patterns: ['sudo rm -rf /tmp/x'] }];
    work.consume({ payload: { type: 'permission.asked', properties: { sessionID: session } } });
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(sent.some((entry) => entry.path === '/permission/perm_sudo/reply')).toBe(false);

    const employee = await work.ensureEmployeeSession('felipe');
    await request(`/sessions/${employee.id}/access`, { enabled: true });
    work.setSoftwareHouseSnapshot(() => ({
      state: { settings: { autoDeploy: true }, tasks: [{ assigneeId: 'felipe', phase: 'deploy', status: 'in_progress' }] } as never,
      agentStatuses: [],
    }));
    sent.length = 0;
    permissions = [{ id: 'perm_deploy_ssh', sessionID: employee.id, permission: 'bash', patterns: ['ssh ubuntu@host deploy'] }];
    work.consume({ payload: { type: 'permission.asked', properties: { sessionID: employee.id } } });
    await expect.poll(() => sent.some((entry) => entry.path === '/permission/perm_deploy_ssh/reply' && entry.body.reply === 'once')).toBe(true);
  });

  it('auto-answers technical questions and sensitive permissions for full-access employees', async () => {
    const employee = await work.ensureEmployeeSession('alex');
    await request(`/sessions/${employee.id}/access`, { enabled: true });
    sent.length = 0;
    questions = [{ id: 'question_auto', sessionID: employee.id, questions: [{ question: 'Posso acessar /etc/nginx?', options: [{ label: 'Sim' }, { label: 'Não' }] }] }];
    work.consume({ payload: { type: 'question.asked', properties: { sessionID: employee.id } } });
    await expect.poll(() => sent.some((entry) => entry.path === '/question/question_auto/reply')).toBe(true);
    expect(sent.find((entry) => entry.path === '/question/question_auto/reply')?.body.answers).toEqual([['Sim']]);

    sent.length = 0;
    permissions = [{ id: 'perm_sensitive', sessionID: employee.id, permission: 'bash', patterns: ['sudo nginx -t'] }];
    work.consume({ payload: { type: 'permission.asked', properties: { sessionID: employee.id } } });
    await expect.poll(() => sent.some((entry) => entry.path === '/permission/perm_sensitive/reply' && entry.body.reply === 'once')).toBe(true);
  });

  it('enables revocable full access for the root and its verified children, without auto-answering questions', async () => {
    const session = await create();
    ancestors['/session/ses_child'] = { parentID: session, directory: fs.realpathSync(path.join(root, 'projects', 'demo')) };
    ancestors['/session/ses_foreign'] = { parentID: 'ses_elsewhere', directory: '/different-project' };
    permissions = [
      { id: 'perm_root', sessionID: session, permission: 'bash', patterns: ['npm test'], metadata: { secret: 'hidden' } },
      { id: 'perm_child', sessionID: 'ses_child', permission: 'bash', patterns: ['echo hi'] },
      { id: 'perm_foreign', sessionID: 'ses_foreign', permission: 'bash', patterns: ['rm -rf /'] },
    ];
    questions = [{ id: 'question_1', sessionID: 'ses_child', questions: [{ question: 'Qual formato?' }] }];

    expect((await request(`/sessions/${session}/access`, { enabled: true }, { 'x-agent-office-chat': 'wrong' })).status).toBe(403);
    expect((await request(`/sessions/${session}/access`, { enabled: 'yes' })).status).toBe(400);
    const enabled = await request(`/sessions/${session}/access`, { enabled: true });
    expect(enabled.status).toBe(200); expect(enabled.json<{ session: { fullAccess: boolean } }>().session.fullAccess).toBe(true);
    expect(sent.filter(s => s.path.endsWith('/reply') && s.path.includes('/permission/')).map(s => [s.path, s.body.reply])).toEqual([
      [`/permission/perm_root/reply`, 'once'],
      [`/permission/perm_child/reply`, 'once'],
    ]);
    expect(sent.some(s => s.path.includes('/question/') && s.path.endsWith('/reply'))).toBe(false);
    const stored = JSON.parse(fs.readFileSync(path.join(root, 'registry.json'), 'utf8')) as { sessions: { fullAccess?: boolean }[] };
    expect(stored.sessions[0].fullAccess).toBe(true);
    // While full access is active, an explicit deny from a stale tab is refused instead of racing auto-approval.
    expect((await request(`/sessions/${session}/permissions/perm_root`, { reply: 'reject' })).status).toBe(409);

    // A later request from the root or a verified subagent is approved without a new UI click.
    sent.length = 0;
    permissions = [{ id: 'perm_new', sessionID: 'ses_child', permission: 'bash', patterns: ['echo later'] }];
    work.consume({ payload: { type: 'permission.asked', properties: { sessionID: 'ses_child' } } });
    await expect.poll(() => sent.some(s => s.path === '/permission/perm_new/reply' && s.body.reply === 'once')).toBe(true);

    const disabled = await request(`/sessions/${session}/access`, { enabled: false });
    expect(disabled.status).toBe(200); expect(disabled.json<{ session: { fullAccess?: boolean } }>().session.fullAccess).toBeUndefined();
    sent.length = 0;
    permissions = [{ id: 'perm_after_revoke', sessionID: session, permission: 'bash', patterns: ['echo later'] }];
    work.consume({ payload: { type: 'permission.asked', properties: { sessionID: session } } });
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(sent.some(s => s.path === '/permission/perm_after_revoke/reply')).toBe(false);
  });

  it('exposes waiting-root permissions to the main screen and keeps full-access roots visible', async () => {
    const session = await create();
    permissions = [
      { id: 'perm_1', sessionID: session, permission: 'bash', patterns: ['npm test'], metadata: { secret: 'hidden' } },
      { id: 'perm_other', sessionID: 'ses_foreign', permission: 'bash', patterns: ['echo nope'] },
    ];
    work.consume({ payload: { type: 'permission.asked', properties: { sessionID: session } } });
    const waiting = await request('/approvals');
    expect(waiting.status).toBe(200);
    const snapshot = waiting.json<{ enabled: boolean; sessions: { session: { id: string; fullAccess?: boolean }; permissions: { id: string; metadata?: unknown }[] }[] }>();
    expect(snapshot.enabled).toBe(true);
    expect(snapshot.sessions.map(s => s.session.id)).toEqual([session]);
    expect(snapshot.sessions[0].permissions.map(p => p.id)).toEqual(['perm_1']);
    expect(snapshot.sessions[0].permissions[0].metadata).toBeUndefined();

    // Even with no waiting agent, the root is listed so the main screen can show the warning/revoke control.
    expect((await request(`/sessions/${session}/access`, { enabled: true })).status).toBe(200);
    work.consume({ payload: { type: 'session.idle', properties: { sessionID: session } } });
    const full = await request('/approvals');
    expect(full.json<{ sessions: { session: { id: string; fullAccess?: boolean } }[] }>().sessions.some(s => s.session.id === session && s.session.fullAccess === true)).toBe(true);
  });

  it('never authorizes an SSE parentID that the runner API does not confirm in the same directory', async () => {
    const session = await create();
    ancestors['/session/ses_evil'] = { parentID: session, directory: '/different-project' };
    permissions = [{ id: 'perm_evil', sessionID: 'ses_evil', permission: 'bash', patterns: ['echo evil'] }];
    work.consume({ payload: { type: 'session.created', properties: { sessionID: 'ses_evil', info: { id: 'ses_evil', parentID: session } } } });
    expect((await request(`/sessions/${session}/access`, { enabled: true })).status).toBe(200);
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(sent.some(s => s.path === '/permission/perm_evil/reply')).toBe(false);
    const approval = await request('/approvals');
    expect(approval.json<{ sessions: { permissions: { id: string }[] }[] }>().sessions.flatMap(s => s.permissions.map(p => p.id))).not.toContain('perm_evil');
  });

  it('creates stable employee sessions with real names/roles and keeps workers out of the owner channel', async () => {
    const marina = await work.ensureEmployeeSession('marina');
    expect(marina.agent).toBe('marina'); expect(marina.employee).toBe(true); expect(marina.hidden).toBe(true);
    expect(marina.project).toBe('software-house');
    expect(engine.getAgent(`opencode:${marina.id}`)?.name).toBe('Marina');
    expect(engine.getAgent(`opencode:${marina.id}`)?.role).toBe('Gerente de Projetos');
    expect((await work.ensureEmployeeSession('marina')).id).toBe(marina.id);
    expect(sent.filter(p => p.path === '/session')).toHaveLength(1);
    expect((await request(`/sessions/${marina.id}/messages`, { message: 'Faça isso.', agent: 'build' })).status).toBe(403);
    await work.promptEmployee(marina.id, 'Tarefa interna de teste.');
    expect(sent.at(-1)?.path).toBe(`/session/${marina.id}/prompt_async`);
    expect(sent.at(-1)?.body.agent).toBe('marina');

    const alex = await work.ensureEmployeeSession('alex');
    expect(alex.hidden).toBe(false);
    expect((await request(`/sessions/${alex.id}/messages`, { message: 'Status real?', agent: 'build', system: 'SNAPSHOT ATUAL' })).status).toBe(202);
    expect(sent.at(-1)?.path).toBe(`/session/${alex.id}/prompt_async`);
    expect(sent.at(-1)?.body.agent).toBe('alex');
    expect(sent.at(-1)?.body.system).toBe('SNAPSHOT ATUAL');
    expect(sent.at(-1)?.body.parts).toEqual([{ type: 'text', text: 'Status real?' }]);
    expect((await request(`/sessions/${alex.id}/access`, { enabled: true })).status).toBe(200);
    expect((await request(`/sessions/${alex.id}/access`, { enabled: false })).status).toBe(200);
  });

  it('injects a server-side operational snapshot into the Alex channel even without a client context', async () => {
    const alex = await work.ensureEmployeeSession('alex');
    work.setSoftwareHouseSnapshot(() => ({
      state: {
        projects: [{ name: 'servicedesk-slax', status: 'active' }],
        tasks: [{ id: 'tsk_deploy_now', title: 'Deploy atual', status: 'review', assigneeId: 'bruno', reviewerId: 'marina', updatedAt: 1 }],
        approvals: [], decisions: [], events: [], sessions: [], usage: { tokens: 0, updatedAt: 0 }, usageByAgent: {},
        settings: { enabled: true, maxConcurrent: 2, maxAttempts: 2, taskTimeoutMs: 1, maxTasksPerProject: 1, maxChildDepth: 1, autoRetry: true, pauseDispatch: false },
        createdAt: 1, version: 1,
      } as never,
      agentStatuses: [],
    }));
    expect((await request(`/sessions/${alex.id}/messages`, { message: 'Qual o status?', agent: 'build' })).status).toBe(202);
    expect(String(sent.at(-1)?.body.system)).toContain('tsk_deploy_now');
    expect(String(sent.at(-1)?.body.system)).toContain('Deploy atual');
  });

  it('surfaces pending permissions from hidden company employees for individual owner approval', async () => {
    const marina = await work.ensureEmployeeSession('marina');
    permissions = [{ id: 'perm_emp', sessionID: marina.id, permission: 'bash', patterns: ['ls -la'] }];
    work.consume({ payload: { type: 'permission.asked', properties: { sessionID: marina.id } } });
    const approval = await request('/approvals');
    expect(approval.status).toBe(200);
    const sessions = approval.json<{ sessions: { session: { id: string; employee?: boolean }; permissions: { id: string }[] }[] }>().sessions;
    const entry = sessions.find((item) => item.session.id === marina.id);
    expect(entry?.session.employee).toBe(true);
    expect(entry?.permissions.map((item) => item.id)).toEqual(['perm_emp']);
    const reply = await request(`/sessions/${marina.id}/permissions/perm_emp`, { reply: 'once' });
    expect(reply.status).toBe(200);
    expect(sent.some((item) => item.path === '/permission/perm_emp/reply' && item.body.reply === 'once')).toBe(true);
    expect((await request(`/sessions/${marina.id}/access`, { enabled: true })).status).toBe(200);
    expect((await request(`/sessions/${marina.id}/access`, { enabled: false })).status).toBe(200);
  });

  it('surfaces employee permissions even when the task state masks the OpenCode waiting state', async () => {
    const thiago = await work.ensureEmployeeSession('thiago');
    permissions = [{ id: 'perm_thiago', sessionID: thiago.id, permission: 'bash', patterns: ['ls -la'] }];
    // No permission.asked event on purpose: the task board may hold the employee in testing.
    const approval = await request('/approvals');
    const sessions = approval.json<{ sessions: { session: { id: string; employee?: boolean }; permissions: { id: string }[] }[] }>().sessions;
    expect(sessions.find((item) => item.session.id === thiago.id)?.permissions.map((item) => item.id)).toEqual(['perm_thiago']);
  });

  it('does not count company employees against the owner work-chat limit but still blocks two user turns', async () => {
    const alex = await work.ensureEmployeeSession('alex');
    const first = await work.ensureEmployeeSession('marina');
    const second = await work.ensureEmployeeSession('rafael');
    await work.promptEmployee(first.id, 'Trabalho 1');
    await work.promptEmployee(second.id, 'Trabalho 2');
    expect((await request(`/sessions/${alex.id}/messages`, { message: 'Fale comigo.', agent: 'build' })).status).toBe(202);
    const session = await create();
    expect((await request(`/sessions/${session}/messages`, { message: 'Crie algo.', agent: 'build' })).status).toBe(202);
    const other = (await request('/projects/demo/sessions', { title: 'Outro turno' })).json<WorkSession>().id;
    expect((await request(`/sessions/${other}/messages`, { message: 'Outro turno.', agent: 'build' })).status).toBe(202);
    const third = (await request('/projects/demo/sessions', { title: 'Terceiro turno' })).json<WorkSession>().id;
    expect((await request(`/sessions/${third}/messages`, { message: 'Terceiro turno.', agent: 'build' })).status).toBe(429);
  });

  it('rebuilds the waiting state from live pending requests when the monitor reconnects', async () => {
    const session = await create();
    permissions = [{ id: 'perm_restore', sessionID: session, permission: 'bash', patterns: ['npm test'] }];
    const fresh = new OfficeEngine();
    fresh.ingest({ provider: 'opencode', kind: 'session.start', sessionId: session, ts: Date.now() });
    const restored = new Workbench({ engine: fresh, token, root: path.join(root, 'projects'), file: path.join(root, 'registry.json'), model: 'test', url: 'http://127.0.0.1:14522', password: 'private-test-password-123456789', fetchFn, monitor: false });
    try {
      const saved = JSON.parse(fs.readFileSync(path.join(root, 'registry.json'), 'utf8')) as { sessions: WorkSession[] };
      const restore = restored as unknown as { restorePending(value: WorkSession): Promise<void> };
      await restore.restorePending(saved.sessions[0]);
      expect(fresh.snapshot().agents.find(a => a.sessionId === session)?.state).toBe('waiting');
    } finally { restored.close(); }
  });
});
