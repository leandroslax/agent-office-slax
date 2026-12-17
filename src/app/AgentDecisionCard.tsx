import { useCallback, useEffect, useState } from 'react';
import type { AgentSnapshot } from '../../shared/protocol.ts';
import type { WorkApprovalSession } from '../../shared/workbench.ts';
import { decideSoftwareHouseApproval, type SoftwareHouseInfo } from '../data/software-house.ts';
import { getWorkbenchApprovals, getWorkbenchInfo, setFullAccess, workbenchRequest } from '../data/workbench.ts';
import { useT } from '../i18n/index.ts';
import { agentOwnerApprovals, agentPendingPermission, agentWorkEntry } from './agentDecisions.ts';
import { WorkQuestionCard } from './WorkQuestionCard.tsx';

interface Props {
  agent: AgentSnapshot;
  shAgentId?: string;
  house?: SoftwareHouseInfo;
}

/** Owner decisions surfaced in the agent's side panel, where the 3D click lands. */
export function AgentDecisionCard({ agent, shAgentId, house }: Props) {
  const t = useT();
  const [sessions, setSessions] = useState<WorkApprovalSession[]>([]);
  const [token, setToken] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    const [info, approvals] = await Promise.all([getWorkbenchInfo(), getWorkbenchApprovals()]);
    setToken(info.enabled ? info.token : undefined);
    setSessions(approvals.sessions);
  }, []);

  useEffect(() => {
    let active = true;
    let polling = false;
    const poll = async () => {
      if (polling) return; polling = true;
      try {
        const [info, approvals] = await Promise.all([getWorkbenchInfo(), getWorkbenchApprovals()]);
        if (!active) return;
        setToken(info.enabled ? info.token : undefined);
        setSessions(approvals.sessions);
        setError('');
      } catch { /* keep the last decision while the service restarts */ }
      finally { polling = false; }
    };
    void poll();
    const timer = setInterval(() => { void poll(); }, 2000);
    return () => { active = false; clearInterval(timer); };
  }, [agent.sessionId]);

  const act = async (id: string, task: () => Promise<void>) => {
    if (busy || !token) return;
    setBusy(id); setError('');
    try { await task(); } catch (caught) { setError((caught as Error).message || 'request_failed'); }
    finally { setBusy(''); try { await reload(); } catch { /* the poll retries */ } }
  };

  const entry = agentWorkEntry(sessions, agent.sessionId);
  const permission = agentPendingPermission(entry);
  const approvals = agentOwnerApprovals(house?.state?.approvals, shAgentId);
  if (!entry && !approvals.length) return null;

  const reply = (value: 'once' | 'reject', grant?: 'project' | 'software-house') => {
    if (!entry || !permission) return;
    void act(`perm:${permission.id}:${value}:${grant || ''}`, async () => {
      await workbenchRequest(`/sessions/${encodeURIComponent(entry.session.id)}/permissions/${encodeURIComponent(permission.id)}`, {
        token, body: { reply: value, ...(grant ? { grant } : {}) },
      });
    });
  };

  const access = () => {
    if (!entry) return;
    void act(`access:${entry.session.id}`, async () => {
      if (!token) return;
      await setFullAccess(entry.session.id, token, true);
    });
  };

  const answer = (questionId: string, answers: string[][]) => {
    if (!entry) return;
    void act(`question:${questionId}`, async () => {
      await workbenchRequest(`/sessions/${encodeURIComponent(entry.session.id)}/questions/${encodeURIComponent(questionId)}`, { token, body: { answers } });
    });
  };

  const rejectQuestion = (questionId: string) => {
    if (!entry) return;
    void act(`question-reject:${questionId}`, async () => {
      await workbenchRequest(`/sessions/${encodeURIComponent(entry.session.id)}/questions/${encodeURIComponent(questionId)}`, { token, body: { reject: true } });
    });
  };

  const decide = (approvalId: string, decision: 'approved' | 'rejected') => {
    void act(`owner:${approvalId}:${decision}`, async () => {
      await decideSoftwareHouseApproval(approvalId, decision);
    });
  };

  return (
    <section aria-label={t('app.decision.title')} className="mb-4 rounded-xl border border-state-waiting/50 bg-ink-950/60 p-3">
      <div className="mb-2 flex items-center gap-2">
        <span className="inline-flex size-2 rounded-full bg-state-waiting" aria-hidden="true" />
        <h3 className="font-mono text-[10px] font-semibold tracking-wide text-state-waiting uppercase">{t('app.decision.title')}</h3>
      </div>

      {permission && entry && (
        <div className="mb-3 rounded-lg border border-ink-700 p-2">
          <p className="font-mono text-[10px] tracking-wide text-ink-400 uppercase">{t('app.decision.permission')}</p>
          <p className="mt-1 text-sm font-medium text-ink-100">{permission.permission}</p>
          <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap break-all text-[11px] text-ink-300">{permission.patterns.join('\n') || '—'}</pre>
          {permission.sensitivity && <p className="mt-1 text-[11px] text-state-waiting">{t('work.permission.sensitive', { reason: permission.sensitivity })}</p>}
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button type="button" disabled={!token || !!busy} className="rounded-lg border border-ink-600 px-2.5 py-1.5 text-xs text-ink-100 hover:bg-ink-700 disabled:opacity-40" onClick={() => reply('once')}>{t('work.permission.once')}</button>
            <button type="button" disabled={!token || !!busy || !!permission.sensitivity} className="rounded-lg border border-ink-600 px-2.5 py-1.5 text-xs text-ink-100 hover:bg-ink-700 disabled:opacity-40" onClick={() => reply('once', 'project')}>{t('work.permission.project')}</button>
            <button type="button" disabled={!token || !!busy || !!permission.sensitivity} className="rounded-lg border border-ink-600 px-2.5 py-1.5 text-xs text-ink-100 hover:bg-ink-700 disabled:opacity-40" onClick={() => reply('once', 'software-house')}>{t('work.permission.softwareHouse')}</button>
            {!entry.session.fullAccess && <button type="button" disabled={!token || !!busy} className="rounded-lg border border-ink-600 px-2.5 py-1.5 text-xs text-ink-100 hover:bg-ink-700 disabled:opacity-40" onClick={access}>{t('work.permission.all')}</button>}
            <button type="button" disabled={!token || !!busy} className="rounded-lg border border-ink-600 px-2.5 py-1.5 text-xs text-ink-100 hover:bg-ink-700 disabled:opacity-40" onClick={() => reply('reject')}>{t('work.permission.deny')}</button>
          </div>
        </div>
      )}

      {entry?.questions.map((question) => (
        <div key={question.id} className="mb-3">
          <WorkQuestionCard question={question} disabled={!token || !!busy} answer={(answers) => answer(question.id, answers)} reject={() => rejectQuestion(question.id)} />
        </div>
      ))}

      {approvals.map((approval) => (
        <div key={approval.id} className="mb-2 rounded-lg border border-state-waiting/40 p-2">
          <p className="font-mono text-[10px] tracking-wide text-ink-400 uppercase">{t('app.decision.owner')}</p>
          <p className="mt-1 text-sm font-medium text-ink-100">{approval.action}</p>
          <p className="mt-1 text-[11px] leading-snug text-ink-300">{approval.reason}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button type="button" disabled={!!busy} className="rounded-lg border border-state-done/60 px-2.5 py-1.5 text-xs text-state-done hover:bg-ink-700 disabled:opacity-40" onClick={() => decide(approval.id, 'approved')}>{t('app.decision.approve')}</button>
            <button type="button" disabled={!!busy} className="rounded-lg border border-ink-600 px-2.5 py-1.5 text-xs text-ink-100 hover:bg-ink-700 disabled:opacity-40" onClick={() => decide(approval.id, 'rejected')}>{t('app.decision.reject')}</button>
          </div>
        </div>
      ))}

      {error && <p role="alert" className="mt-2 text-[11px] text-state-error">{error}</p>}
    </section>
  );
}
