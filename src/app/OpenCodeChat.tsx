/**
 * Real OpenCode conversation for an agent managed by the workbench.
 *
 * Each selected character targets its own native session. Child sessions are resolved
 * through a registered root and verified ancestry by the authenticated gateway.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { AgentSnapshot } from '../../shared/protocol.ts';
import type { WorkConversation, WorkMessage, WorkPermission, WorkQuestion, WorkSession } from '../../shared/workbench.ts';
import { workbenchRequest, setFullAccess } from '../data/workbench.ts';
import { useT } from '../i18n/index.ts';
import { useOfficeStore, type ChatMessage } from '../state/store.ts';
import { IconClose } from './icons.tsx';
import { Avatar, cx, StateBadge, Tag } from './ui.tsx';
import { WorkPermissionCard } from './WorkPermissionCard.tsx';
import { WorkQuestionCard } from './WorkQuestionCard.tsx';

interface Props {
  /** Agent whose chat button was pressed (may be a subagent). */
  agent: AgentSnapshot;
  session: WorkSession;
  token?: string;
  onClose: () => void;
  onOpenAlex?: () => void;
}

const field = 'w-full rounded-lg border border-ink-600 bg-ink-950 px-3 py-2 text-sm text-ink-100 outline-none placeholder:text-ink-400 focus:border-brand/70 disabled:opacity-50';
const POLL_MS = 1500;

export function OpenCodeChat({ agent, session, token, onClose, onOpenAlex }: Props) {
  const t = useT();
  const pt = useOfficeStore((s) => s.settings.locale === 'pt-BR');
  const [conversation, setConversation] = useState<WorkConversation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [action, setAction] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [mode, setMode] = useState<'build' | 'plan'>('build');
  const [sending, setSending] = useState(false);
  const [awaiting, setAwaiting] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const awaitingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bubbleSignature = useRef('');
  const head = agent;
  const child = agent.kind === 'subagent' ? agent.agentId : undefined;
  const route = `/sessions/${encodeURIComponent(session.id)}${child ? `/agents/${encodeURIComponent(child)}` : ''}`;

  const clearAwaiting = useCallback(() => {
    if (awaitingTimer.current) { clearTimeout(awaitingTimer.current); awaitingTimer.current = null; }
    setAwaiting(false);
  }, []);

  const refresh = useCallback(async () => {
    const value = await workbenchRequest<WorkConversation>(route);
    setConversation(value);
    setLoading(false);
    setError('');
    if (value.status !== 'idle' || value.permissions.length || value.questions.length) clearAwaiting();
    return value;
  }, [route, clearAwaiting]);

  useEffect(() => {
    let active = true;
    let pending = false;
    setConversation(null); setLoading(true); setError(''); setDraft(''); setAwaiting(false);
    const poll = async () => {
      if (pending) return;
      pending = true;
      try {
        const value = await workbenchRequest<WorkConversation>(route);
        if (!active) return;
        setConversation(value); setLoading(false); setError('');
        if (value.status !== 'idle' || value.permissions.length || value.questions.length) {
          if (awaitingTimer.current) { clearTimeout(awaitingTimer.current); awaitingTimer.current = null; }
          setAwaiting(false);
        }
      } catch (caught) {
        if (active) {
          setLoading(false);
          setError((caught as Error).message || 'request_failed');
        }
      } finally { pending = false; }
    };
    void poll();
    const timer = setInterval(() => { void poll(); }, POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
      if (awaitingTimer.current) { clearTimeout(awaitingTimer.current); awaitingTimer.current = null; }
    };
  }, [route]);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [conversation?.messages.length, conversation?.status, conversation?.permissions.length, conversation?.questions.length]);

  const loaded = conversation !== null;
  useEffect(() => {
    if (loaded) inputRef.current?.focus({ preventScroll: true });
  }, [loaded]);

  // Mirror only completed assistant replies into a separate store list for the 3D speech bubble.
  // The observation chat/history stays isolated, and no synthetic "typing" bubble can get stuck.
  useEffect(() => {
    if (!conversation) return;
    const list: ChatMessage[] = conversation.messages.slice(-8).flatMap((message) => {
      if (message.role !== 'assistant') return [];
      const text = message.parts
        .filter((part) => part.type === 'text' && part.text?.trim())
        .map((part) => part.text)
        .join('\n')
        .trim();
      if (!text) return [];
      return [{ id: `wb-${message.id}`, role: 'agent' as const, text, ts: 0 }];
    });
    const signature = JSON.stringify(list);
    if (signature !== bubbleSignature.current) {
      bubbleSignature.current = signature;
      useOfficeStore.getState().setChatBubble(agent.key, list);
    }
  }, [agent.key, conversation]);

  if (!agent) return null;
  const status = conversation?.status ?? 'idle';
  const pendingPermissions = conversation?.permissions ?? [];
  const pendingQuestions = conversation?.questions ?? [];
  const blocked = pendingPermissions.length > 0 || pendingQuestions.length > 0;
  const working = awaiting || status !== 'idle' || blocked;
  const running = status !== 'idle' || awaiting;
  const fullAccess = conversation?.session.fullAccess === true;
  const statusKey = blocked ? 'waiting' : status === 'retry' ? 'retry' : working ? 'working' : 'idle';

  async function runAction(id: string, task: () => Promise<void>) {
    if (action) return;
    setAction(id); setError('');
    try {
      await task();
      await refresh();
    } catch (caught) {
      setError((caught as Error).message || 'request_failed');
    } finally { setAction(null); }
  }

  const send = async (event?: FormEvent) => {
    event?.preventDefault();
    const text = draft.trim();
    if (!text || !token || sending || working || !conversation) return;
    setSending(true); setError('');
    try {
      await workbenchRequest(`${route}/messages`, {
        token,
        body: { message: text, agent: mode },
      });
      setDraft('');
      setAwaiting(true);
      if (awaitingTimer.current) clearTimeout(awaitingTimer.current);
      awaitingTimer.current = setTimeout(() => { awaitingTimer.current = null; setAwaiting(false); }, 4000);
      await refresh();
    } catch (caught) {
      setError((caught as Error).message || 'request_failed');
    } finally { setSending(false); }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
    event.stopPropagation();
  };

  const stop = () => {
    if (!token) return;
    void runAction('abort', async () => {
      await workbenchRequest(`${route}/abort`, { token, body: {} });
      setAwaiting(false);
    });
  };

  const reply = (permission: WorkPermission, value: 'once' | 'reject') => {
    if (!token) return;
    void runAction(`perm:${permission.id}:${value}`, async () => {
      await workbenchRequest(`${route}/permissions/${encodeURIComponent(permission.id)}`, {
        token,
        body: { reply: value },
      });
    });
  };

  const allowAll = () => {
    if (!token) return;
    void runAction('access-total', async () => {
      await setFullAccess(session.id, token, true);
    });
  };

  const revokeAccess = () => {
    if (!token) return;
    void runAction('access-revoke', async () => {
      await setFullAccess(session.id, token, false);
    });
  };

  const answer = (question: WorkQuestion, answers: string[][]) => {
    if (!token) return;
    void runAction(`question:${question.id}`, async () => {
      await workbenchRequest(`${route}/questions/${encodeURIComponent(question.id)}`, {
        token,
        body: { answers },
      });
    });
  };

  const rejectQuestion = (question: WorkQuestion) => {
    if (!token) return;
    void runAction(`question-reject:${question.id}`, async () => {
      await workbenchRequest(`${route}/questions/${encodeURIComponent(question.id)}`, {
        token,
        body: { reject: true },
      });
    });
  };

  const errorMessage = error === 'network' ? t('chat.error.network') : error === 'request_failed' ? t('chat.error.failed') : error;
  const options = { build: session.agent === 'projetos' ? (pt ? 'Analisar com Projetos' : 'Analyze with Projects') : t('chat.mode.build'), plan: t('chat.mode.plan') };
  const partStatus = (value?: string) => ({ running: t('work.status.running'), pending: t('work.status.pending'), completed: t('work.status.completed'), error: t('work.status.error') }[value ?? ''] || value);
  const providerError = (message: string) => /\b429\b|Too Many Requests/i.test(message)
    ? (pt
      ? 'A NVIDIA limitou as requisições (HTTP 429). Esta tentativa falhou após as repetições do OpenCode.'
      : 'NVIDIA rate limited the requests (HTTP 429). This attempt failed after OpenCode retries.')
    : message;

  return (
    <aside
      aria-labelledby="agent-chat-title"
      className={cx(
        'z-40 flex min-h-0 flex-col border-ink-700 bg-ink-900',
        'max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[84dvh] max-sm:rounded-t-2xl max-sm:border-t max-sm:shadow-2xl max-sm:shadow-ink-300/40',
        'sm:absolute sm:inset-y-0 sm:right-0 sm:w-[380px] sm:border-l sm:shadow-2xl sm:shadow-ink-300/30',
        'xl:static xl:w-[420px] xl:shrink-0 xl:shadow-none',
      )}
    >
      <header className="flex items-start gap-3 border-b border-ink-700 p-4">
        <Avatar name={head.name} color={head.color} size="lg" dim={head.state === 'disconnected'} />
        <div className="min-w-0 flex-1">
          <h2 id="agent-chat-title" className="truncate text-base font-semibold text-ink-100">{t('chat.title', { name: head.name })}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <StateBadge state={head.state} />
            <Tag tone="brand">OpenCode</Tag>
            {agent.kind === 'subagent' && <Tag>{t('work.permission.subagent')}</Tag>}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('chat.close')}
          title={`${t('chat.close')} (Esc)`}
          className="-mt-1 -mr-1 rounded p-1.5 text-ink-300 hover:text-ink-100"
        >
          <IconClose size={16} />
        </button>
      </header>

      <p className="border-b border-ink-700 px-4 py-2 text-[11px] leading-snug text-ink-300">{pt ? `Conversa direta com ${agent.name}. Histórico e pedidos deste agente.` : `Direct conversation with ${agent.name}. This agent’s history and requests.`}</p>

      {fullAccess && !child && (
        <div role="status" title={t('work.fullAccess.note')} className="flex items-center gap-2 border-b border-state-waiting/20 bg-state-waiting/5 px-4 py-1.5 text-[11px] text-state-waiting">
          <span className="min-w-0 flex-1 truncate">{t('work.fullAccess')}</span>
          <button type="button" className="shrink-0 underline decoration-state-waiting/40 underline-offset-2 disabled:opacity-40" disabled={!!action} onClick={revokeAccess}>
            {t('work.fullAccess.revoke')}
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-ink-700 px-4 py-2 text-[11px] text-ink-300">
        <span className="font-mono uppercase tracking-wide">{t(`work.status.${statusKey}`)}</span>
        <span className="text-ink-500">·</span>
        <span className="truncate" title={session.project}>{session.title}</span>
        {!!conversation?.runs?.length && (
          <>
            <span className="text-ink-500">·</span>
            <span className="whitespace-nowrap">
              {t('work.subagents', {
                active: conversation.runs.filter((run) => run.status !== 'idle').length,
                total: conversation.runs.length,
              })}
            </span>
          </>
        )}
        {running && (
          <button type="button" className="ml-auto shrink-0 text-state-error underline disabled:opacity-40" disabled={!!action || !token} onClick={stop}>
            {t('chat.stop')}
          </button>
        )}
      </div>

      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-3" aria-live="polite">
        {loading && !conversation && <p className="py-6 text-center text-sm text-ink-400">{t('chat.loading')}</p>}
        {!loading && !conversation && errorMessage && <p role="alert" className="rounded-lg border border-state-error/50 bg-ink-950/60 p-3 text-sm text-state-error">{errorMessage}</p>}
        {conversation && conversation.messages.length === 0 && <p className="py-6 text-center text-sm text-ink-400">{t('chat.opencodeEmpty')}</p>}
        {conversation?.messages.map((message) => (
          <Message key={message.id} message={message} agentName={head.name} partStatus={partStatus} providerError={providerError} />
        ))}
        {pendingPermissions.map((permission) => (
          <WorkPermissionCard
            key={permission.id}
            permission={permission}
            fromSubagent={permission.sessionID !== session.id}
            automatic={fullAccess}
            disabled={!!action || sending}
            onAllow={() => reply(permission, 'once')}
            onAllowAll={child ? undefined : allowAll}
            onDeny={() => reply(permission, 'reject')}
          />
        ))}
        {pendingQuestions.map((question) => (
          <WorkQuestionCard
            key={question.id}
            question={question}
            disabled={!!action || sending}
            answer={(answers) => answer(question, answers)}
            reject={() => rejectQuestion(question)}
          />
        ))}
        {running && !pendingPermissions.length && !pendingQuestions.length && (
          <p role="status" className="text-sm text-ink-300">
            {status === 'retry' && conversation?.runs?.some((run) => run.status === 'retry')
              ? t('chat.opencodeRetry')
              : t('chat.opencodeWorking')}
          </p>
        )}
      </div>

      {errorMessage && conversation && (
        <p role="alert" className="border-t border-state-error/30 px-4 py-2 text-xs text-state-error">{errorMessage}</p>
      )}

      {working && onOpenAlex && (
        <div className="mx-3 mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-brand-400/40 bg-brand-400/5 px-3 py-2 text-xs text-ink-300">
          <span className="min-w-0 flex-1">{pt ? 'Enquanto este agente executa, peça status ou uma alteração ao Alex; ele consulta o quadro real e delega.' : 'While this agent is running, ask Alex for status or a change; Alex reads the real board and delegates.'}</span>
          <button type="button" onClick={onOpenAlex} className="rounded-md bg-brand px-2.5 py-1.5 font-semibold text-ink-950">{pt ? 'Perguntar ao Alex' : 'Ask Alex'}</button>
        </div>
      )}
      <form onSubmit={(event) => { void send(event); }} className="border-t border-ink-700 p-3">
        {blocked && <p className="mb-2 text-[11px] text-state-waiting">{t('chat.opencodeBlocked')}</p>}
        <textarea
          ref={inputRef}
          value={draft}
          onChange={(event) => setDraft(event.target.value.slice(0, 16000))}
          onKeyDown={onKeyDown}
          onKeyUp={(event) => event.stopPropagation()}
          rows={3}
          maxLength={16000}
          placeholder={t('chat.placeholder', { name: head.name })}
          aria-label={t('chat.placeholder', { name: head.name })}
          disabled={working || sending || !conversation}
          className={field + ' min-h-20 resize-y'}
        />
        <div className="mt-2 flex items-center gap-2">
          <select
            aria-label={t('chat.mode.label')}
            className={field + ' max-w-32'}
            value={mode}
            onChange={(event) => setMode(event.target.value as 'build' | 'plan')}
            disabled={working || sending || !conversation}
          >
            <option value="build">{options.build}</option>
            <option value="plan">{options.plan}</option>
          </select>
          <span className="min-w-0 flex-1" />
          <button
            type="submit"
            disabled={!draft.trim() || !token || working || sending || !conversation}
            className="rounded-md bg-brand px-3 py-2 text-sm font-medium text-ink-950 transition-opacity disabled:opacity-40"
          >
            {sending ? t('chat.sending') : t('chat.send')}
          </button>
        </div>
      </form>
    </aside>
  );
}

function Message({ message, agentName, partStatus, providerError }: {
  message: WorkMessage;
  agentName: string;
  partStatus: (status?: string) => string | undefined;
  providerError: (error: string) => string;
}) {
  const t = useT();
  return (
    <article className={cx('rounded-2xl border p-3.5', message.role === 'user' ? 'ml-5 border-brand-cyan/20 bg-gradient-to-br from-brand-cyan/10 via-ink-900 to-brand-pink/10 shadow-sm' : 'mr-5 border-ink-700 bg-ink-900 shadow-sm')}>
      <div className="mb-2 text-xs font-semibold text-ink-300">{message.role === 'user' ? t('chat.you') : agentName}</div>
      {message.parts.map((part, index) => part.type === 'text'
        ? <div key={index} className="whitespace-pre-wrap break-words text-[0.98rem] leading-7">{part.text}</div>
        : (
          <details key={index} open={part.status === 'error' ? true : undefined} className={cx('my-2 rounded border p-2 text-xs', part.status === 'error' ? 'border-state-error/50' : 'border-ink-700')}>
            <summary className="cursor-pointer font-mono">{part.label || part.tool} · {partStatus(part.status)}</summary>
            {part.error && <p className="mt-2 whitespace-pre-wrap break-words text-state-error">{providerError(part.error)}</p>}
            {part.output && <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all text-ink-300">{part.output}</pre>}
            <details className="mt-2 text-ink-400">
              <summary className="cursor-pointer">{t('work.tool.params')}</summary>
              <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all">{part.input}</pre>
            </details>
          </details>
        ))}
      {message.error && <p className="mt-2 text-sm text-state-error">{providerError(message.error)}</p>}
    </article>
  );
}
