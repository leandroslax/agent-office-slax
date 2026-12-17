import { useCallback, useEffect, useRef, useState } from 'react';
import type { WorkApprovalSession } from '../../shared/workbench.ts';
import { getWorkbenchApprovals, getWorkbenchInfo, setFullAccess } from '../data/workbench.ts';
import { useT } from '../i18n/index.ts';
import { useOfficeStore, type DataMode } from '../state/store.ts';
import { useOutsideClick } from './hooks.ts';

/**
 * Full-access notices live in the top bar behind a count instead of stacking over
 * the 3D office. The pending permission cards remain in OfficeApprovals because
 * those need an immediate decision.
 */
export function OfficeWarnings({ mode }: { mode: DataMode }) {
  const t = useT();
  const agents = useOfficeStore((s) => s.agents);
  const project = useOfficeStore((s) => s.filters.project);
  const archived = useOfficeStore((s) => s.archivedProjects);
  const openChat = useOfficeStore((s) => s.openChat);
  const [sessions, setSessions] = useState<WorkApprovalSession[]>([]);
  const [token, setToken] = useState<string | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const buttonRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  useOutsideClick([buttonRef, panelRef], open, () => setOpen(false));

  const reload = useCallback(async () => {
    const [info, approvals] = await Promise.all([getWorkbenchInfo(), getWorkbenchApprovals()]);
    setToken(info.enabled ? info.token : undefined);
    setSessions(approvals.sessions);
  }, []);

  useEffect(() => {
    if (mode !== 'live') { setSessions([]); setToken(undefined); return; }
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
      } catch { /* keep the last list while the service restarts */ }
      finally { polling = false; }
    };
    void poll();
    const timer = setInterval(() => { void poll(); }, 2000);
    return () => { active = false; clearInterval(timer); };
  }, [mode]);

  const fullAccess = sessions.filter((entry) => entry.session.fullAccess && !archived.includes(entry.session.project) && (!project || entry.session.project === project));
  if (!fullAccess.length) return null;

  const rootOf = (sessionID: string) => Object.values(agents).find((agent) => agent.provider === 'opencode' && agent.kind === 'main' && agent.sessionId === sessionID);

  const revoke = async (entry: WorkApprovalSession) => {
    if (busy || !token) return;
    setBusy(entry.session.id);
    try {
      await setFullAccess(entry.session.id, token, false);
      await reload();
    } catch { /* the poll retries and keeps the warning visible */ }
    finally { setBusy(null); }
  };

  return (
    <div ref={buttonRef} className="relative">
      <button
        type="button"
        aria-label={t('work.warnings', { count: fullAccess.length })}
        aria-expanded={open}
        aria-controls="office-warnings"
        title={t('work.warnings', { count: fullAccess.length })}
        onClick={() => setOpen((value) => !value)}
        className="relative inline-flex h-9 items-center gap-1 rounded-lg border border-state-waiting/60 bg-state-waiting/5 px-2 text-xs font-semibold text-state-waiting hover:bg-state-waiting/10"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
          <path d="M12 9v4" /><path d="M12 17h.01" />
        </svg>
        <span className="hidden sm:inline">{t('work.warningsLabel')}</span>
        <span className="rounded bg-state-waiting px-1 font-mono text-[10px] text-ink-950">{fullAccess.length}</span>
      </button>
      {open && (
        <div
          id="office-warnings"
          ref={panelRef}
          role="dialog"
          aria-label={t('work.fullAccess')}
          className="absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-1rem))] rounded-lg border border-state-waiting/50 bg-ink-900 p-3 shadow-2xl shadow-black/60"
        >
          <p className="mb-2 font-mono text-[10px] font-semibold tracking-wide text-state-waiting uppercase">{t('work.fullAccess')}</p>
          <ul className="max-h-64 space-y-2 overflow-y-auto">
            {fullAccess.map((entry) => {
              const root = rootOf(entry.session.id);
              return (
                <li key={entry.session.id} className="flex items-center gap-2 rounded border border-ink-700 bg-ink-950/40 px-2 py-1.5 text-xs">
                  <span className="min-w-0 flex-1 truncate text-ink-200">{root?.name ?? entry.session.title}</span>
                  {root && !entry.session.employee && (
                    <button type="button" className="text-ink-300 underline" onClick={() => { openChat(root.key); setOpen(false); }}>
                      {t('work.approval.openChat')}
                    </button>
                  )}
                  <button type="button" disabled={!!busy || !token} className="text-state-waiting underline disabled:opacity-40" onClick={() => { void revoke(entry); }}>
                    {t('work.fullAccess.revoke')}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
