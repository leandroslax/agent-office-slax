// Private inference gateway for OpenCode. The default remains one NVIDIA request at a
// time (including subagents); NVIDIA_QUEUE_CONCURRENCY can raise it after capacity is
// validated. NVIDIA_FALLBACK_MODEL optionally retries a second model on provider errors.
import http from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const RETRYABLE = [429, 502, 503, 504];
const CAN_FALLBACK = [404, 429, 500, 502, 503, 504];

export async function createNvidiaQueue({ key, fetchFn = fetch, port = 4097, minGapMs = 2000, retryBaseMs = 3000, maxRetryMs = 60000, timeoutMs = 300000, concurrency = 1, fallbackModel = '' } = {}) {
  if (!key) throw new Error('Missing protected NVIDIA key');
  const parallel = Math.max(1, Math.min(8, Math.trunc(Number(concurrency) || 1)));
  const fallback = typeof fallbackModel === 'string' ? fallbackModel.trim() : '';
  const pending = [], controllers = new Set();
  let active = 0, stopped = false, lastStarted = 0, timer;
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
  const retryDelay = (response, attempt) => {
    const retry = response.headers.get('retry-after');
    return retry ? (/^\d+(\.\d+)?$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - Date.now()) : retryBaseMs * 2 ** attempt;
  };
  const run = async ({ body, parsed, res, controller }) => {
    const models = [parsed.model, ...(fallback && fallback !== parsed.model ? [fallback] : [])];
    let lastStatus = 502, lastMessage = 'NVIDIA connection unavailable.';
    for (let index = 0; index < models.length; index++) {
      const model = models[index];
      const payload = index === 0 ? body : JSON.stringify({ ...parsed, model });
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(timeoutMs)]);
      for (let attempt = 0; attempt < 4; attempt++) {
        let response;
        try {
          response = await fetchFn('https://integrate.api.nvidia.com/v1/chat/completions', {
            method: 'POST', headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json', Accept: 'application/json' },
            body: payload, signal, redirect: 'error',
          });
        } catch {
          lastStatus = signal.aborted ? 504 : 502;
          lastMessage = signal.aborted ? 'NVIDIA request cancelled or timed out.' : 'NVIDIA connection unavailable.';
          break;
        }
        if (response.ok) {
          res.writeHead(response.status, { 'content-type': response.headers.get('content-type') || 'application/json', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
          if (response.body) await pipeline(Readable.fromWeb(response.body), res, { signal }); else res.end();
          return;
        }
        lastStatus = response.status;
        lastMessage = response.status === 429 ? 'NVIDIA rate limit (HTTP 429). Wait before retrying; the provider is limiting requests.' : `NVIDIA request failed (HTTP ${response.status}).`;
        const canRetry = RETRYABLE.includes(response.status) && attempt < 3;
        const delay = canRetry ? retryDelay(response, attempt) : 0;
        await response.body?.cancel();
        if (!canRetry || !Number.isFinite(delay) || delay > maxRetryMs) break;
        try { await wait(Math.max(10, delay), signal); } catch { break; }
      }
      if (controller.signal.aborted) break;
      if (index + 1 < models.length && CAN_FALLBACK.includes(lastStatus)) continue;
      break;
    }
    if (!res.headersSent) send(res, lastStatus, lastMessage, lastStatus === 429 ? 30 : undefined);
    else res.destroy();
  };
  const pump = () => {
    if (stopped || timer) return;
    while (pending.length && pending[0].controller.signal.aborted) controllers.delete(pending.shift().controller);
    if (!pending.length || active >= parallel) return;
    const delay = Math.max(0, lastStarted + minGapMs - Date.now());
    if (delay) { timer = setTimeout(() => { timer = undefined; pump(); }, delay); return; }
    while (pending.length && active < parallel) {
      const item = pending.shift();
      if (item.controller.signal.aborted) { controllers.delete(item.controller); continue; }
      active += 1; lastStarted = Date.now();
      void run(item).finally(() => { active -= 1; controllers.delete(item.controller); pump(); });
      if (minGapMs > 0) break;
    }
    if (pending.length && active < parallel && minGapMs > 0) {
      const waitMs = Math.max(0, lastStarted + minGapMs - Date.now());
      if (waitMs > 0) timer = setTimeout(() => { timer = undefined; pump(); }, waitMs);
    }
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
      controllers.add(controller); pending.push({ body, parsed, res, controller }); pump();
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
