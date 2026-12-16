// Private inference gateway: one NVIDIA request at a time, including OpenCode subagents.
import http from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export async function createNvidiaQueue({ key, fetchFn = fetch, port = 4097, minGapMs = 2000, retryBaseMs = 3000, maxRetryMs = 60000, timeoutMs = 300000 } = {}) {
  if (!key) throw new Error('Missing protected NVIDIA key');
  const pending = [], controllers = new Set();
  let active = false, stopped = false, lastFinished = 0, timer;
  const send = (res, status, message, retryAfter) => {
    if (res.destroyed || res.writableEnded) return;
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...(retryAfter ? { 'retry-after': String(retryAfter) } : {}) });
    res.end(JSON.stringify({ error: { message, type: status === 429 ? 'rate_limit_error' : 'provider_error' } }));
  };
  const wait = (ms, signal) => new Promise((resolve, reject) => {
    const abort = () => { clearTimeout(t); reject(new Error('aborted')); };
    const t = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, ms);
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
  });
  const run = async ({ body, res, controller }) => {
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(timeoutMs)]);
    try {
      let response;
      for (let attempt = 0; attempt < 4; attempt++) {
        response = await fetchFn('https://integrate.api.nvidia.com/v1/chat/completions', {
          method: 'POST', headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json', Accept: 'application/json' },
          body, signal, redirect: 'error',
        });
        if (![429, 502, 503, 504].includes(response.status) || attempt === 3) break;
        const retry = response.headers.get('retry-after');
        const delay = retry ? (/^\d+(\.\d+)?$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - Date.now()) : retryBaseMs * 2 ** attempt;
        if (!Number.isFinite(delay) || delay > maxRetryMs) break;
        await response.body?.cancel(); await wait(Math.max(10, delay), signal);
      }
      if (!response?.ok) {
        const status = response?.status || 502;
        await response?.body?.cancel();
        send(res, status, status === 429 ? 'NVIDIA rate limit (HTTP 429). Wait before retrying; the provider is limiting requests.' : `NVIDIA request failed (HTTP ${status}).`, status === 429 ? 30 : undefined);
        return;
      }
      res.writeHead(response.status, { 'content-type': response.headers.get('content-type') || 'application/json', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
      if (response.body) await pipeline(Readable.fromWeb(response.body), res, { signal }); else res.end();
    } catch {
      if (!res.headersSent) send(res, signal.aborted ? 504 : 502, signal.aborted ? 'NVIDIA request cancelled or timed out.' : 'NVIDIA connection unavailable.');
      else res.destroy();
    }
  };
  const pump = () => {
    if (stopped || active || timer) return;
    while (pending.length && pending[0].controller.signal.aborted) controllers.delete(pending.shift().controller);
    if (!pending.length) return;
    const delay = Math.max(0, lastFinished + minGapMs - Date.now());
    if (delay) { timer = setTimeout(() => { timer = undefined; pump(); }, delay); return; }
    const item = pending.shift(); active = true;
    void run(item).finally(() => { active = false; controllers.delete(item.controller); lastFinished = Date.now(); pump(); });
  };
  const server = http.createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') { send(res, 404, 'Not found.'); return; }
    if (pending.length >= 16) { send(res, 429, 'NVIDIA request queue is full. Retry later.', 30); return; }
    const controller = new AbortController();
    req.on('aborted', () => controller.abort());
    res.on('close', () => { if (!res.writableFinished) controller.abort(); });
    try {
      const chunks = []; let size = 0;
      for await (const chunk of req) { size += chunk.length; if (size > 4 * 1024 * 1024) { send(res, 413, 'Request too large.'); return; } chunks.push(chunk); }
      const body = Buffer.concat(chunks).toString('utf8');
      const parsed = JSON.parse(body);
      if (!parsed || typeof parsed.model !== 'string' || !Array.isArray(parsed.messages)) { send(res, 400, 'Invalid completion request.'); return; }
      if (controller.signal.aborted) return;
      controllers.add(controller); pending.push({ body, res, controller }); pump();
    } catch { send(res, 400, 'Invalid JSON.'); }
  });
  server.requestTimeout = 15000;
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  return {
    port: server.address().port,
    close: async () => {
      stopped = true; clearTimeout(timer); for (const controller of controllers) controller.abort(); pending.length = 0;
      await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
    },
  };
}
