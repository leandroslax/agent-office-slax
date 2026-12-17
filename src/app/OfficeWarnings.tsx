import { useCallback, useEffect, useRef, useState } from 'react';
import type { WorkApprovalSession, WorkPermission } from '../../shared/workbench.ts';
import { getWorkbenchApprovals, getWorkbenchInfo, setFullAccess, workbenchRequest } from '../data/workbench.ts';
import { fetchSoftwareHouse, type SoftwareHouseInfo } from '../data/software-house.ts';
import { useT } from '../i18n/index.ts';
import { useOfficeStore, type DataMode } from '../state/store.ts';
import { useOutsideClick } from './hooks.ts';
import { computeOwnerAlerts } from './ownerAlerts.ts';

/**
 * Top-bar Avisos: every pending permission request (from any session) plus the
 * full-access notices. Pending permissions are also shown as cards by OfficeApprovals;
 * the Avisos menu offers the quick "allow once"/"deny" decision and points to the full
 * scoped options on the card.
 */
export function OfficeWarnings({ mode }: { mode: DataMode }) {
  const t = useT();
  const agents = useOfficeStore((s) => s.agents);
  const project = useOfficeStore((s) => s.filters.project);
  const archived = useOfficeStore((s) => s.archivedProjects);
  const openChat = useOfficeStore((s) => s.openChat);
  const [sessions, setSessions] = useState<WorkApprovalSession[]>([]);
  const [token, setToken] = useState<string | undefined>(undefined);
  const [house, setHouse] = useState<SoftwareHouseInfo | undefined>(undefined);
  const setOwnerAlerts = useOfficeStore((s) => s.setOwnerAlerts);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const buttonRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  useOutsideClick([buttonRef, panelRef], open, () => setOpen(false));

  const reload = useCallback(async () => {
    const [info, approvals] = await Promise.all([getWorkbenchInfo(), getWorkbenchApprovals()]);
    setToken(info.enabled ? info.token : undefined);
    setSessions(approvals.sessions);
    try {
      const nextHouse = await fetchSoftwareHouse();
      setHouse(nextHouse);
      setOwnerAlerts(computeOwnerAlerts(useOfficeStore.getState().agents, approvals.sessions, (nextHouse.state?.approvals || []).filter((approval) => approval.status === 'pending')));
    } catch { /* owner decisions keep their last value */ }
  }, [setOwnerAlerts]);

  useEffect(() => {
    if (mode !== 'live') { setSessions([]); setToken(undefined); setHouse(undefined); setOwnerAlerts({}); return; }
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
        try {
          const nextHouse = await fetchSoftwareHouse();
          if (active) {
            setHouse(nextHouse);
            setOwnerAlerts(computeOwnerAlerts(useOfficeStore.getState().agents, approvals.sessions, (nextHouse.state?.approvals || []).filter((approval) => approval.status === 'pending')));
          }
        } catch { /* the Software House may still be starting */ }
      } catch { /* keep the last list while the service restarts */ }
      finally { polling = false; }
    };
    void poll();
    const timer = setInterval(() => { void poll(); }, 2000);
    return () => { active = false; clearInterval(timer); };
  }, [mode, setOwnerAlerts]);

  const fullAccess = sessions.filter((entry) => entry.session.fullAccess && !archived.includes(entry.session.project) && (!project || entry.session.project === project));
  const pending = sessions.flatMap((entry) => entry.permissions.map((permission) => ({ entry, permission })));
  const pendingQuestions = sessions.flatMap((entry) => entry.questions.flatMap((question) => question.questions.map((item) => ({ entry, item }))));
  const housePending = (house?.state?.approvals || []).filter((approval) => approval.status === 'pending');
  const warningCount = fullAccess.length + pending.length + pendingQuestions.length + housePending.length;
  if (!warningCount) return null;

  const rootOf = (sessionID: string) => Object.values(agents).find((agent) => agent.provider === 'opencode' && agent.kind === 'main' && agent.sessionId === sessionID);

  const reply = async (entry: WorkApprovalSession, permission: WorkPermission, value: 'once' | 'reject') => {
    if (busy || !token) return;
    setBusy(`${permission.id}:${value}`);
    try {
      await workbenchRequest(`/sessions/${encodeURIComponent(entry.session.id)}/permissions/${encodeURIComponent(permission.id)}`, { token, body: { reply: value } });
      await reload();
    } catch { /* the poll retries and keeps the request visible */ }
    finally { setBusy(null); }
  };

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
        aria-label={t('work.warnings', { count: warningCount })}
        aria-expanded={open}
        aria-controls="office-warnings"
        title={t('work.warnings', { count: warningCount })}
        onClick={() => setOpen((value) => !value)}
        className="relative inline-flex h-9 items-center gap-1 rounded-lg border border-state-waiting/60 bg-state-waiting/5 px-2 text-xs font-semibold text-state-waiting hover:bg-state-waiting/10"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
          <path d="M12 9v4" /><path d="M12 17h.01" />
        </svg>
        <span className="hidden sm:inline">{t('work.warningsLabel')}</span>
        <span className="rounded bg-state-waiting px-1 font-mono text-[10px] text-ink-950">{warningCount}</span>
      </button>
      {open && (
        <div
          id="office-warnings"
          ref={panelRef}
          role="dialog"
          aria-label={t('work.warningsLabel')}
          className="absolute right-0 top-full z-50 mt-2 w-[min(24rem,calc(100vw-1rem))] rounded-lg border border-state-waiting/50 bg-ink-900 p-3 shadow-2xl shadow-black/60"
        >
          {housePending.length > 0 && (
            <section className="mb-3">
              <p className="mb-2 font-mono text-[10px] font-semibold tracking-wide text-state-waiting uppercase">{t('work.houseDecisions')}</p>
              <ul className="max-h-48 space-y-2 overflow-y-auto">
                {housePending.map((approval) => (
                  <li key={approval.id} className="rounded border border-state-waiting/35 bg-state-waiting/5 px-2 py-1.5 text-xs">
                    <p className="font-medium text-ink-100">{approval.action}</p>
                    <p className="mt-0.5 text-[11px] text-ink-300">{approval.reason}</p>
                    <p className="mt-1 text-[10px] text-ink-500">{t('work.houseDecisionHint')}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {pendingQuestions.length > 0 && (
            <section className="mb-3">
              <p className="mb-2 font-mono text-[10px] font-semibold tracking-wide text-state-waiting uppercase">{t('work.questions.pending')}</p>
              <ul className="max-h-48 space-y-2 overflow-y-auto">
                {pendingQuestions.map(({ entry, item }, index) => {
                  const root = rootOf(entry.session.id);
                  return (
                    <li key={`${entry.session.id}:${item.question}:${index}`} className="rounded border border-state-waiting/35 bg-state-waiting/5 px-2 py-1.5 text-xs">
                      <div className="font-medium text-ink-100">{root?.name ?? entry.session.title}</div>
                      <div className="mt-0.5 text-[11px] text-ink-300">{item.question}</div>
                      <p className="mt-1 text-[10px] text-ink-500">{t('work.questions.hint')}</p>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {pending.length > 0 && (
            <section className="mb-3">
              <p className="mb-2 font-mono text-[10px] font-semibold tracking-wide text-state-waiting uppercase">{t('work.permission.pending')}</p>
              <ul className="max-h-72 space-y-2 overflow-y-auto">
                {pending.map(({ entry, permission }) => {
                  const root = rootOf(entry.session.id);
                  return (
                    <li key={`${entry.session.id}:${permission.id}`} className="rounded border border-state-waiting/35 bg-state-waiting/5 px-2 py-1.5 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate font-medium text-ink-100">{root?.name ?? entry.session.title}</span>
                        <span className="font-mono text-[10px] text-ink-400">{permission.permission}</span>
                      </div>
                      {permission.patterns?.length > 0 && <pre className="mt-1 max-h-16 overflow-auto whitespace-pre-wrap break-all font-mono text-[10px] text-ink-400">{permission.patterns.join('\n').slice(0, 400)}</pre>}
                      {permission.sensitivity && <p className="mt-1 text-[10px] text-state-waiting">{t('work.permission.sensitive', { reason: permission.sensitivity })}</p>}
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        <button type="button" disabled={!!busy || !token} className="rounded border border-ink-600 px-2 py-1 text-[11px] text-ink-100 hover:bg-ink-700 disabled:opacity-40" onClick={() => { void reply(entry, permission, 'once'); }}>{t('work.permission.once')}</button>
                        <button type="button" disabled={!!busy || !token} className="rounded border border-ink-600 px-2 py-1 text-[11px] text-ink-100 hover:bg-ink-700 disabled:opacity-40" onClick={() => { void reply(entry, permission, 'reject'); }}>{t('work.permission.deny')}</button>
                      </div>
                      <p className="mt-1 text-[10px] text-ink-500">{t('work.permission.fullOptionsHint')}</p>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {fullAccess.length > 0 && <p className="mb-2 font-mono text-[10px] font-semibold tracking-wide text-state-waiting uppercase">{t('work.fullAccess')}</p>}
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
