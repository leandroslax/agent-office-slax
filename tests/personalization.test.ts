import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startServer, type RunningServer } from '../server/app.ts';
import { rawRequest } from './helpers/http.ts';
import { connectWs } from './helpers/ws.ts';
import { lookFor } from '../src/office/characters/look.ts';

let server: RunningServer, directory: string, token: string;
const key = 'opencode:ses_profile';
const ingest = () => server.engine.ingest({ provider: 'opencode', kind: 'session.start', sessionId: 'ses_profile', ts: Date.now() });
const save = (body: unknown, overrides = {}) => rawRequest(server.port, { path: '/api/personalization/' + encodeURIComponent(key), method: 'POST',
  headers: { 'content-type': 'application/json', 'x-agent-office-chat': token, ...overrides }, body: JSON.stringify(body) });
beforeEach(async () => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'office-profile-')); vi.stubEnv('AGENT_OFFICE_HOME', directory);
  server = await startServer({ port: 0, token: 'a'.repeat(48), quiet: true, staticDir: null }); ingest();
  token = (await rawRequest(server.port, { path: '/api/personalization' })).json<{ token: string }>().token;
});
afterEach(async () => { await server.close(); vi.unstubAllEnvs(); fs.rmSync(directory, { recursive: true, force: true }); });

it('saves the name and appearance without changing identity, and updates activity and WebSocket snapshots', async () => {
  const ws = await connectWs(`ws://127.0.0.1:${server.port}/ws`);
  try {
    const response = await save({ name: 'Lili', gender: 'female' }); expect(response.status).toBe(200);
    expect(server.engine.getAgent(key)).toMatchObject({ key, name: 'Lili', avatarGender: 'female', provider: 'opencode' });
    expect(server.engine.snapshot().activity.every(e => e.agentName === 'Lili')).toBe(true);
    await ws.waitFor(m => m.type === 'hello' && m.snapshot.agents.some(a => a.name === 'Lili' && a.avatarGender === 'female'));
    const stored = path.join(directory, 'agent-profiles.json'); expect(fs.statSync(stored).mode & 0o777).toBe(0o600);
    await server.close(); server = await startServer({ port: 0, token: 'a'.repeat(48), quiet: true, staticDir: null }); ingest();
    expect(server.engine.getAgent(key)).toMatchObject({ name: 'Lili', avatarGender: 'female' });
  } finally { ws.close(); }
});

it('rejects unauthenticated edits and invalid profiles and supports returning to generated defaults', async () => {
  expect((await save({ name: 'X', gender: 'male' }, { 'x-agent-office-chat': 'wrong' })).status).toBe(403);
  for (const value of [{ name: '', gender: 'male' }, { name: 'x'.repeat(61), gender: 'male' }, { name: 'X', gender: 'invalid' }]) expect((await save(value)).status).toBe(400);
  const original = server.engine.getAgent(key)?.name;
  await save({ name: 'Maloka', gender: 'male' }); expect(server.engine.getAgent(key)?.name).toBe('Maloka');
  await save({ reset: true }); expect(server.engine.getAgent(key)?.name).toBe(original); expect(server.engine.getAgent(key)?.avatarGender).toBeUndefined();
});

it('keeps appearance stable for an ID while changing the chosen character style', () => {
  const female = lookFor(key, 'female'); expect(['long', 'bun', 'curly']).toContain(female.hair);
  expect(lookFor(key, 'female')).toEqual(female);
  expect(lookFor(key, 'male').skin).toBe(female.skin);
  expect(lookFor(key, 'male').height).toBe(female.height);
});
