import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type RunningServer } from '../server/app.ts';

const TOKEN = 'b'.repeat(48);
let server: RunningServer;

beforeAll(async () => {
  server = await startServer({ port: 0, token: TOKEN, staticDir: null, quiet: true, chat: true, uiPassword: 'test-password-123456', uiUser: 'leandro' });
});
afterAll(async () => { await server.close(); });

describe('Office owner login', () => {
  it('challenges unauthenticated API calls and accepts the owner password', async () => {
    const url = server.url;
    expect((await fetch(`${url}/api/state`)).status).toBe(401);
    expect((await fetch(`${url}/api/auth/session`)).status).toBe(401);
    const wrong = await fetch(`${url}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'leandro', password: 'wrong' }) });
    expect(wrong.status).toBe(401);
    const login = await fetch(`${url}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'leandro', password: 'test-password-123456' }) });
    expect(login.status).toBe(200);
    const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
    expect(cookie).toMatch(/^slax_session=/);
    const state = await fetch(`${url}/api/state`, { headers: { cookie } });
    expect(state.status).toBe(200);
    const session = await fetch(`${url}/api/auth/session`, { headers: { cookie } });
    expect(session.status).toBe(200);
    const logout = await fetch(`${url}/api/auth/logout`, { method: 'POST', headers: { cookie } });
    expect(logout.status).toBe(200);
    expect((await fetch(`${url}/api/state`, { headers: { cookie } })).status).toBe(401);
  });

  it('lets only the Software House MCP handler validate its own token', async () => {
    const mcp = await fetch(`${server.url}/api/software-house/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-agent-office-software-house': 'invalid' }, body: JSON.stringify({ tool: 'get_state', args: {} }) });
    expect(mcp.status).not.toBe(401);
    expect((await fetch(`${server.url}/api/software-house`, { method: 'GET' })).status).toBe(401);
  });

  it('still lets local agents use the per-run chat token', async () => {
    const login = await fetch(`${server.url}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'leandro', password: 'test-password-123456' }) });
    const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
    const info = await (await fetch(`${server.url}/api/chat`, { headers: { cookie } })).json() as { token?: string };
    expect(info.token).toBeTruthy();
    expect((await fetch(`${server.url}/api/state`, { headers: { 'x-agent-office-chat': info.token || '' } })).status).toBe(200);
  });
});
