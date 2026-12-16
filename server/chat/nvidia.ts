import fs from 'node:fs';
import type { AgentChatAdapter } from './types.ts';

export interface NvidiaChatOptions {
  key?: string;
  model?: string;
  fetchFn?: typeof fetch;
}

/** Side chat using sanitized agent activity, never a fork of the terminal session. */
export function createNvidiaChat(options: NvidiaChatOptions = {}): AgentChatAdapter {
  const model = options.model || process.env.NVIDIA_MODEL;
  let key = options.key || process.env.NVIDIA_API_KEY;
  if (!key && process.env.NVIDIA_API_KEY_FILE) {
    try { key = fs.readFileSync(process.env.NVIDIA_API_KEY_FILE, 'utf8').trim(); } catch { /* Disabled without a key. */ }
  }
  const request = options.fetchFn || fetch;
  return {
    id: 'opencode', displayName: 'OpenCode · NVIDIA', implemented: Boolean(key && model),
    async send(req, emit, signal) {
      if (!key || !model) { emit({ type: 'error', code: 'unsupported_provider' }); return; }
      const combined = AbortSignal.any([signal, AbortSignal.timeout(180_000)]);
      const activity = req.agent.recent.slice(0, 8).map((entry) => ({ kind: entry.kind, time: entry.ts, tool: entry.params?.tool }));
      const context = { state: req.agent.state, project: req.agent.projectName, model: req.agent.model, activity };
      const system = 'You answer a side chat in Agent Office 3D using only the sanitized activity metadata below and this chat history. ' +
        'You cannot see the terminal conversation, source files, commands or tool results. Do not invent access to them. ' +
        'You cannot run tools or change files. This chat does not send instructions to the running agent. ' +
        `Answer briefly in ${req.locale === 'pt-BR' ? 'Brazilian Portuguese' : 'English'}.\nActivity metadata: ${JSON.stringify(context)}`;
      emit({ type: 'start' });
      try {
        let response: Response | undefined;
        for (let attempt = 0; attempt < 3; attempt++) {
          response = await request('https://integrate.api.nvidia.com/v1/chat/completions', {
            method: 'POST', redirect: 'error', signal: combined,
            headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
            body: JSON.stringify({ model, stream: false, max_tokens: 1200,
              ...(model.startsWith('nvidia/nemotron-3-ultra') ? { chat_template_kwargs: { enable_thinking: false } } : {}),
              messages: [{ role: 'system', content: system }, ...req.history.map((turn) => ({ role: turn.role === 'agent' ? 'assistant' : 'user', content: turn.text })),
                { role: 'user', content: req.message }],
            }),
          });
          if (![429, 502, 503, 504].includes(response.status) || attempt === 2) break;
          const retry = response.headers.get('retry-after');
          const wait = retry ? Number(retry) * 1000 : 2000 * 2 ** attempt;
          if (!Number.isFinite(wait) || wait > 10000) break;
          await response.body?.cancel();
          await new Promise<void>((resolve, reject) => {
            const stop = () => { clearTimeout(timer); reject(new Error('aborted')); };
            const timer = setTimeout(() => { combined.removeEventListener('abort', stop); resolve(); }, Math.max(100, wait));
            combined.addEventListener('abort', stop, { once: true });
            if (combined.aborted) stop();
          });
        }
        if (!response?.ok) { emit({ type: 'error', code: response?.status === 429 ? 'busy' : 'agent_failed' }); return; }
        const data = await response.json() as { choices?: { finish_reason?: string; message?: { content?: string; tool_calls?: unknown[]; refusal?: string } }[] };
        const choice = data.choices?.[0];
        const text = choice?.message?.content;
        if (choice?.finish_reason === 'length' || choice?.finish_reason === 'content_filter' || choice?.message?.refusal || choice?.message?.tool_calls?.length || typeof text !== 'string' || !text.trim()) {
          emit({ type: 'error', code: 'agent_failed' }); return;
        }
        const reply = text.trim().slice(0, 8000);
        if (combined.aborted) { emit({ type: 'error', code: 'aborted' }); return; }
        emit({ type: 'delta', text: reply }); emit({ type: 'done', text: reply });
      } catch {
        emit({ type: 'error', code: signal.aborted ? 'aborted' : combined.aborted ? 'timeout' : 'agent_failed' });
      }
    },
  };
}
