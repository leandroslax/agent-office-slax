import { afterEach, expect, it, vi } from 'vitest';
import { CHAT_TOKEN_HEADER } from '../../shared/chat.ts';
import { getWorkbenchInfo, resetWorkbenchInfo, subscribeWorkbenchSession, workbenchRequest } from './workbench.ts';

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });

afterEach(() => {
  vi.unstubAllGlobals();
  resetWorkbenchInfo();
});

it('does not cache a transient workbench-info failure', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(json({ error: 'temporary' }, 503))
    .mockResolvedValueOnce(json({ enabled: true, token: 'fresh-token', sessions: [] }));
  vi.stubGlobal('fetch', fetchMock);
  resetWorkbenchInfo();
  expect((await getWorkbenchInfo()).enabled).toBe(false);
  expect(await getWorkbenchInfo()).toMatchObject({ enabled: true, token: 'fresh-token' });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('refreshes the per-run token and replays a mutation once after a service restart', async () => {
  const calls: { path: string; token: string | null }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input), 'http://localhost').pathname;
    const headers = new Headers(init?.headers);
    const token = headers.get(CHAT_TOKEN_HEADER);
    calls.push({ path, token });
    if (path === '/api/workbench') return json({ enabled: true, token: 'fresh-token', sessions: [] });
    if (token !== 'fresh-token') return json({ error: 'Atualize a página e tente novamente.' }, 403);
    return json({ ok: true });
  }));
  resetWorkbenchInfo();
  await expect(workbenchRequest('/sessions/ses_1/messages', { token: 'stale-token', body: { message: 'oi', agent: 'build' } }))
    .resolves.toEqual({ ok: true });
  expect(calls.map((call) => call.token)).toEqual(['stale-token', null, 'fresh-token']);
  expect(calls.map((call) => call.path)).toEqual(['/api/workbench/sessions/ses_1/messages', '/api/workbench', '/api/workbench/sessions/ses_1/messages']);
});


it('parses authenticated SSE change events and ignores unrelated events', async () => {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(': connected\n\nevent: change\ndata: {}\n\nevent: other\ndata: {}\n\n'));
      controller.enqueue(encoder.encode('event: change\ndata: {}\n\n'));
      controller.close();
    },
  });
  const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    expect(new Headers(init?.headers).get(CHAT_TOKEN_HEADER)).toBe('fresh-token');
    return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  });
  vi.stubGlobal('fetch', fetchMock);
  let changes = 0;
  await subscribeWorkbenchSession('ses_1', 'fresh-token', () => { changes += 1; }, new AbortController().signal);
  expect(changes).toBe(2);
});
