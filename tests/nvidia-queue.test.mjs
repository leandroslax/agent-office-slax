import { expect, it } from 'vitest';
import { createNvidiaQueue } from '../scripts/nvidia-queue.mjs';

const body = JSON.stringify({ model: 'test', stream: true, messages: [{ role: 'user', content: 'test' }] });
const request = (port, signal) => fetch(`http://127.0.0.1:${port}/v1/chat/completions`, { method: 'POST', body, signal });
it('serializes concurrent requests, forwards streaming data and keeps the key upstream only', async () => {
  let active = 0, max = 0;
  const proxy = await createNvidiaQueue({ key: 'private-test-key', port: 0, minGapMs: 0, fetchFn: async (_url, options) => {
    expect(options.headers.Authorization).toBe('Bearer private-test-key'); active++; max = Math.max(max, active);
    await new Promise(resolve => setTimeout(resolve, 15)); active--;
    return new Response('data: {"text":"OK"}\n\ndata: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
  } });
  try {
    const results = await Promise.all([1, 2, 3].map(async () => (await request(proxy.port)).text()));
    expect(max).toBe(1); expect(results.every(s => s.includes('[DONE]') && !s.includes('private-test-key'))).toBe(true);
  } finally { await proxy.close(); }
});
it('retries throttling without relaying provider error bodies', async () => {
  let attempts = 0;
  const proxy = await createNvidiaQueue({ key: 'test', port: 0, minGapMs: 0, retryBaseMs: 1, fetchFn: async () => ++attempts < 3
    ? new Response('SECRET', { status: 429, headers: { 'retry-after': '0' } }) : Response.json({ answer: 'ok' }) });
  try { const response = await request(proxy.port); expect(response.status).toBe(200); expect(await response.text()).toContain('ok'); expect(attempts).toBe(3); }
  finally { await proxy.close(); }
  const fail = await createNvidiaQueue({ key: 'test', port: 0, fetchFn: async () => new Response('SECRET', { status: 429, headers: { 'retry-after': '120' } }) });
  try { const response = await request(fail.port); expect(response.status).toBe(429); expect(await response.text()).not.toContain('SECRET'); }
  finally { await fail.close(); }
});
it('allows bounded parallel requests when concurrency is configured', async () => {
  let active = 0, max = 0;
  const proxy = await createNvidiaQueue({ key: 'test', port: 0, minGapMs: 0, concurrency: 2, fetchFn: async () => {
    active++; max = Math.max(max, active);
    await new Promise(resolve => setTimeout(resolve, 20)); active--;
    return Response.json({ answer: 'ok' });
  } });
  try {
    await Promise.all([1, 2, 3].map(async () => (await request(proxy.port)).text()));
    expect(max).toBe(2);
  } finally { await proxy.close(); }
});
it('falls back to the configured model after the primary provider fails', async () => {
  const models = [];
  const proxy = await createNvidiaQueue({ key: 'test', port: 0, minGapMs: 0, retryBaseMs: 1, maxRetryMs: 1, fallbackModel: 'fallback-model', fetchFn: async (_url, options) => {
    const body = JSON.parse(options.body); models.push(body.model);
    if (body.model === 'test') return new Response('SECRET', { status: 502 });
    return Response.json({ answer: 'fallback-ok' });
  } });
  try {
    const response = await request(proxy.port);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('fallback-ok');
    expect(models[0]).toBe('test');
    expect(models).toContain('fallback-model');
  } finally { await proxy.close(); }
});
