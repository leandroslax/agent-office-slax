/**
 * Main-screen permission prompt. The 3D office keeps rendering behind it; the first pending
 * permission of any managed OpenCode root is actionable here, and active full-access sessions
 * stay visible until revoked. Everything is scoped to the root session.
 */
import { useCallback, useEffect, useState } from 'react';
import type { AgentSnapshot } from '../../shared/protocol.ts';
import type { WorkApprovalSession, WorkPermission } from '../../shared/workbench.ts';
import { getWorkbenchApprovals, getWorkbenchInfo, setFullAccess, workbenchRequest } from '../data/workbench.ts';
import { useT } from '../i18n/index.ts';
import { useOfficeStore } from '../state/store.ts';

interface Props {
  enabled: boolean;
  onOpenChat?: (agentKey: string) => void;
}

export function OfficeApprovals({ enabled, onOpenChat }: Props) {
  const t = useT();
  const agents = useOfficeStore((s) => s.agents);
  const project = useOfficeStore(s => s.filters.project);
  const archived = useOfficeStore(s => s.archivedProjects);
  const [sessions, setSessions] = useState<WorkApprovalSession[]>([]);
  const [token, setToken] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    const [info, approvals] = await Promise.all([getWorkbenchInfo(), getWorkbenchApprovals()]);
    setToken(info.enabled ? info.token : undefined);
    setSessions(approvals.sessions);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let polling = false;
    const poll = async () => {
      if (polling) return;
      polling = true;
      try {
        const [info, approvals] = await Promise.all([getWorkbenchInfo(), getWorkbenchApprovals()]);
        if (!active) return;
        setToken(info.enabled ? info.token : undefined);
        setSessions(approvals.sessions);
        setError('');
      } catch { /* Keep the last cards while the service restarts. */ }
      finally { polling = false; }
    };
    void poll();
    const timer = setInterval(() => { void poll(); }, 2000);
    return () => { active = false; clearInterval(timer); };
  }, [enabled]);

  const act = async (id: string, task: () => Promise<void>) => {
    if (busy || !token) return;
    setBusy(id); setError('');
    try {
      await task();
    } catch (caught) {
      setError((caught as Error).message || 'request_failed');
    } finally {
      setBusy(null);
      try { await reload(); } catch { /* The poll retries. */ }
    }
  };

  if (!enabled) return null;

  // Individual permission actions would race the automatic approval of a full-access root.
  const pending = sessions.flatMap((entry) => entry.session.fullAccess ? [] : entry.permissions.map((permission) => ({ entry, permission })));
  const questions = sessions.flatMap((entry) => entry.questions.map((question) => ({ entry, question })));
  const fullAccess = sessions.filter((entry) => entry.session.fullAccess && !archived.includes(entry.session.project) && (!project || entry.session.project === project));
  const first = pending[0];
  const firstQuestion = questions[0];
  const rootOf = (sessionID: string): AgentSnapshot | undefined =>
    Object.values(agents).find((agent) => agent.provider === 'opencode' && agent.kind === 'main' && agent.sessionId === sessionID);

  if (!first && !firstQuestion && fullAccess.length === 0 && !error) return null;

  const openChat = (agentKey: string) => {
    if (onOpenChat) onOpenChat(agentKey);
    else useOfficeStore.getState().openChat(agentKey);
  };

  const reply = (entry: WorkApprovalSession, permission: WorkPermission, value: 'once' | 'reject') => {
    void act(`perm:${permission.id}:${value}`, async () => {
      await workbenchRequest(`/sessions/${encodeURIComponent(entry.session.id)}/permissions/${encodeURIComponent(permission.id)}`, {
        token,
        body: { reply: value },
      });
    });
  };

  const access = (entry: WorkApprovalSession, enabledNow: boolean) => {
    void act(`access:${entry.session.id}:${enabledNow}`, async () => {
      if (!token) return;
      await setFullAccess(entry.session.id, token, enabledNow);
    });
  };

  const remaining = pending.length + questions.length - (first || firstQuestion ? 1 : 0);

  return (
    <div className="pointer-events-none absolute inset-x-3 top-3 z-20 mx-auto flex max-w-xl flex-col items-stretch gap-2">
      {first && (() => {
        const root = rootOf(first.entry.session.id);
        const name = root?.name ?? first.entry.session.title;
        const patterns = first.permission.patterns.join('\n') || '—';
        return (
          <section
            aria-label={t('work.approval.title', { name })}
            className="pointer-events-auto rounded-xl border border-state-waiting/70 bg-ink-900/95 p-3 shadow-2xl shadow-black/60 backdrop-blur"
          >
            <div className="flex items-start gap-2">
              <span className="mt-1 inline-flex size-2 shrink-0 animate-pulse rounded-full bg-state-waiting" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="font-mono text-[10px] font-semibold tracking-wide text-state-waiting uppercase">
                  {t('work.approval.title', { name })}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-ink-100">
                  {first.permission.permission} · {first.entry.session.title}
                  {first.permission.sessionID !== first.entry.session.id && <span className="ml-2 font-normal text-ink-400">{t('work.permission.subagent')}</span>}
                </p>
                <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap break-all text-xs text-ink-300">{patterns}</pre>
              </div>
              {root && !first.entry.session.employee && (
                <button
                  type="button"
                  className="shrink-0 rounded-lg border border-ink-600 px-2.5 py-1.5 text-xs text-ink-200 hover:bg-ink-700"
                  onClick={() => openChat(root.key)}
                >
                  {t('work.approval.openChat')}
                </button>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" disabled={!!busy || !token} className="rounded-lg border border-ink-600 px-3 py-1.5 text-sm text-ink-100 hover:bg-ink-700 disabled:opacity-40" onClick={() => reply(first.entry, first.permission, 'once')}>
                {t('work.permission.once')}
              </button>
              {!first.entry.session.employee && <button type="button" disabled={!!busy || !token} className="rounded-lg border border-ink-600 px-3 py-1.5 text-sm text-ink-100 hover:bg-ink-700 disabled:opacity-40" title={t('work.permission.allHint')} onClick={() => access(first.entry, true)}>
                {t('work.permission.all')}
              </button>}
              <button type="button" disabled={!!busy || !token} className="rounded-lg border border-ink-600 px-3 py-1.5 text-sm text-ink-100 hover:bg-ink-700 disabled:opacity-40" onClick={() => reply(first.entry, first.permission, 'reject')}>
                {t('work.permission.deny')}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] leading-snug text-ink-400">{t('work.permission.allHint')}</p>
            {remaining > 0 && <p className="mt-1 text-[11px] text-ink-400">{t('work.approval.more', { count: remaining })}</p>}
          </section>
        );
      })()}

      {!first && firstQuestion && (() => {
        const root = rootOf(firstQuestion.entry.session.id);
        const name = root?.name ?? firstQuestion.entry.session.title;
        return (
          <section aria-label={t('work.approval.title', { name })} className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-xl border border-state-waiting/70 bg-ink-900/95 p-3 shadow-2xl shadow-black/60 backdrop-blur">
            <span className="min-w-0 flex-1 text-sm text-ink-100">
              <strong className="mr-1">{name}:</strong>
              <span className="text-ink-300">{t('work.question.pending')}</span>
            </span>
            {root && !firstQuestion.entry.session.employee && (
              <button type="button" className="rounded-lg border border-ink-600 px-2.5 py-1.5 text-xs text-ink-200 hover:bg-ink-700" onClick={() => openChat(root.key)}>
                {t('work.approval.openChat')}
              </button>
            )}
            {remaining > 0 && <span className="text-[11px] text-ink-400">{t('work.approval.more', { count: remaining })}</span>}
          </section>
        );
      })()}

      {fullAccess.map((entry) => {
        const root = rootOf(entry.session.id);
        return (
          <div key={entry.session.id} role="status" className="pointer-events-auto flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-state-waiting/60 bg-ink-900/95 px-3 py-2 text-xs shadow-xl shadow-black/50 backdrop-blur">
            <strong className="text-state-waiting">{t('work.fullAccess')}</strong>
            <span className="min-w-0 flex-1 truncate text-ink-300">{root?.name ?? entry.session.title}</span>
            {root && (
              <button type="button" className="text-ink-200 underline" onClick={() => openChat(root.key)}>
                {t('work.approval.openChat')}
              </button>
            )}
            <button type="button" disabled={!!busy || !token} className="text-state-waiting underline disabled:opacity-40" onClick={() => access(entry, false)}>
              {t('work.fullAccess.revoke')}
            </button>
          </div>
        );
      })}

      {error && (
        <p role="alert" className="pointer-events-auto rounded-lg border border-state-error/50 bg-ink-900/95 px-3 py-2 text-xs text-state-error">
          {error === 'network' ? t('chat.error.network') : error === 'request_failed' ? t('chat.error.failed') : error}
        </p>
      )}
    </div>
  );
}
