/**
 * Real OpenCode conversation for an agent managed by the workbench.
 *
 * The main/root session is the single source of truth; subagents and their permission
 * requests belong to that root. The panel polls the authenticated office gateway, can send
 * prompts, stop a run, answer questions and allow permissions for the root session.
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
  /** Main/root agent that owns the workbench session. */
  principal?: AgentSnapshot;
  session: WorkSession;
  token?: string;
  onClose: () => void;
}

const field = 'w-full rounded-lg border border-ink-600 bg-ink-950 px-3 py-2 text-sm text-ink-100 outline-none placeholder:text-ink-400 focus:border-brand/70 disabled:opacity-50';
const POLL_MS = 1500;

export function OpenCodeChat({ agent, principal, session, token, onClose }: Props) {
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
  const head = principal ?? agent;

  const clearAwaiting = useCallback(() => {
    if (awaitingTimer.current) { clearTimeout(awaitingTimer.current); awaitingTimer.current = null; }
    setAwaiting(false);
  }, []);

  const refresh = useCallback(async () => {
    const value = await workbenchRequest<WorkConversation>(`/sessions/${encodeURIComponent(session.id)}`);
    setConversation(value);
    setLoading(false);
    setError('');
    if (value.status !== 'idle' || value.permissions.length || value.questions.length) clearAwaiting();
    return value;
  }, [session.id, clearAwaiting]);

  useEffect(() => {
    let active = true;
    let pending = false;
    setConversation(null); setLoading(true); setError(''); setDraft(''); setAwaiting(false);
    const poll = async () => {
      if (pending) return;
      pending = true;
      try {
        const value = await workbenchRequest<WorkConversation>(`/sessions/${encodeURIComponent(session.id)}`);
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
  }, [session.id]);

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
    if (!principal || !conversation) return;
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
      useOfficeStore.getState().setChatBubble(principal.key, list);
    }
  }, [principal, conversation]);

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
      await workbenchRequest(`/sessions/${encodeURIComponent(session.id)}/messages`, {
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
      await workbenchRequest(`/sessions/${encodeURIComponent(session.id)}/abort`, { token, body: {} });
      setAwaiting(false);
    });
  };

  const reply = (permission: WorkPermission, value: 'once' | 'reject') => {
    if (!token) return;
    void runAction(`perm:${permission.id}:${value}`, async () => {
      await workbenchRequest(`/sessions/${encodeURIComponent(session.id)}/permissions/${encodeURIComponent(permission.id)}`, {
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
      await workbenchRequest(`/sessions/${encodeURIComponent(session.id)}/questions/${encodeURIComponent(question.id)}`, {
        token,
        body: { answers },
      });
    });
  };

  const rejectQuestion = (question: WorkQuestion) => {
    if (!token) return;
    void runAction(`question-reject:${question.id}`, async () => {
      await workbenchRequest(`/sessions/${encodeURIComponent(session.id)}/questions/${encodeURIComponent(question.id)}`, {
        token,
        body: { reject: true },
      });
    });
  };

  const errorMessage = error === 'network' ? t('chat.error.network') : error === 'request_failed' ? t('chat.error.failed') : error;
  const options = { build: t('chat.mode.build'), plan: t('chat.mode.plan') };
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
        'max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[62dvh] max-sm:rounded-t-xl max-sm:border-t max-sm:shadow-2xl max-sm:shadow-black/70',
        'sm:absolute sm:inset-y-0 sm:right-0 sm:w-[340px] sm:border-l sm:shadow-2xl sm:shadow-black/60',
        'xl:static xl:w-[360px] xl:shrink-0 xl:shadow-none',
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

      <p className="border-b border-ink-700 px-4 py-2 text-[11px] leading-snug text-ink-300">{t('chat.opencodeNote')}</p>

      {fullAccess && (
        <div role="status" className="flex items-start gap-2 border-b border-state-waiting/40 bg-state-waiting/10 px-4 py-2 text-[11px] text-state-waiting">
          <div className="min-w-0 flex-1">
            <strong>{t('work.fullAccess')}</strong>
            <p className="mt-0.5 text-ink-300">{t('work.fullAccess.note')}</p>
          </div>
          <button type="button" className="shrink-0 underline disabled:opacity-40" disabled={!!action} onClick={revokeAccess}>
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
            onAllowAll={allowAll}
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
    <article className={cx('rounded-xl border p-3', message.role === 'user' ? 'ml-5 border-brand-400/20 bg-brand-400/10' : 'mr-5 border-ink-700 bg-ink-950/60')}>
      <div className="mb-2 text-xs font-semibold text-ink-300">{message.role === 'user' ? t('chat.you') : agentName}</div>
      {message.parts.map((part, index) => part.type === 'text'
        ? <div key={index} className="whitespace-pre-wrap break-words text-sm leading-relaxed">{part.text}</div>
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
