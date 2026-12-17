import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AgentSnapshot } from '../../shared/protocol.ts';
import { SH_AGENTS, SH_PHASE_LABEL, SH_STATUS_LABEL, type SHTaskStatus } from '../../shared/software-house.ts';
import { fetchSoftwareHouse, type SoftwareHouseInfo } from '../data/software-house.ts';
import { useT } from '../i18n/index.ts';
import { useOfficeStore } from '../state/store.ts';
import { activityText, formatAgo, formatClock, formatElapsed, labelFor, reasonLabel, shortSession } from './format.ts';
import { useNow, useRestoreFocus, useStaleLive } from './hooks.ts';
import { lookupMessage } from './messages.ts';
import { IconClose, IconFocus, IconFollow } from './icons.tsx';
import { Avatar, CopyButton, cx, StaleHint, StateBadge, StateDot, Tag } from './ui.tsx';
import { AgentProfileForm } from './AgentProfileForm.tsx';
import { AgentDecisionCard } from './AgentDecisionCard.tsx';
import { currentWork, softwareHouseAgentId, type CurrentWork } from './workContext.ts';

export function DetailPanel({ onClose }: { onClose: () => void }) {
  const t = useT();
  const selectedKey = useOfficeStore((s) => s.selectedKey);
  const agents = useOfficeStore((s) => s.agents);
  const followKey = useOfficeStore((s) => s.followKey);
  const follow = useOfficeStore((s) => s.follow);
  const select = useOfficeStore((s) => s.select);
  const focusCamera = useOfficeStore((s) => s.focus);
  const openRelated = (id?: string, name?: string) => {
    const target = Object.values(agents).find((candidate) => (id && candidate.agentId === id) || (name && candidate.name === name));
    if (target) select(target.key);
  };
  const stale = useStaleLive();
  const now = useNow(1000);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [house, setHouse] = useState<SoftwareHouseInfo | undefined>(undefined);

  const agent = selectedKey ? agents[selectedKey] : undefined;
  const shAgentId = agent ? softwareHouseAgentId(agent) : undefined;
  useEffect(() => {
    if (!shAgentId) { setHouse(undefined); return; }
    let active = true;
    const load = async () => {
      try { const next = await fetchSoftwareHouse(); if (active) setHouse(next); } catch { /* keep the last context while the service restarts */ }
    };
    void load();
    const timer = setInterval(() => { void load(); }, 2000);
    return () => { active = false; clearInterval(timer); };
  }, [shAgentId]);
  const parent = agent?.parentKey ? agents[agent.parentKey] : undefined;
  const children = useMemo(
    () => (agent && agent.kind === 'main' ? Object.values(agents).filter((a) => a.parentKey === agent.key).sort((a, b) => a.createdAt - b.createdAt) : []),
    [agent, agents],
  );

  // Closing the panel (Esc / X) gives focus back to the row or control that opened it.
  useRestoreFocus(true);
  useEffect(() => {
    if (selectedKey) headingRef.current?.focus({ preventScroll: true });
  }, [selectedKey]);

  if (!agent) return null;
  const following = followKey === agent.key;

  /**
   * "Focus" = frame the agent once with the camera (store camera command 'focus').
   * It never enables follow mode. If the camera is tracking a *different* agent we release
   * that follow first, otherwise the follow would immediately pull the camera back.
   */
  const focus = () => {
    if (followKey && followKey !== agent.key) follow(null);
    focusCamera(agent.key);
  };
  const toggleFollow = () => follow(following ? null : agent.key);

  const reason = reasonLabel(t, lookupMessage, agent.stateReason);
  const lastErrorText = agent.lastError
    ? [agent.lastError.tool, labelFor(t, lookupMessage, 'errorKind', agent.lastError.kind)].filter(Boolean).join(' · ')
    : '';

  return (
    <aside
      aria-labelledby="agent-detail-title"
      className={cx(
        'z-40 flex min-h-0 flex-col border-ink-700 bg-ink-900',
        // phones: bottom sheet
        'max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[62dvh] max-sm:rounded-t-xl max-sm:border-t max-sm:shadow-2xl max-sm:shadow-black/70',
        // tablets / small laptops: overlay on the right of the office
        'sm:absolute sm:inset-y-0 sm:right-0 sm:w-[340px] sm:border-l sm:shadow-2xl sm:shadow-black/60',
        // wide desktop: docked column
        'xl:static xl:w-[360px] xl:shrink-0 xl:shadow-none',
      )}
    >
      <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-ink-600 sm:hidden" aria-hidden="true" />
      <header className="flex items-start gap-3 border-b border-ink-700 p-4">
        <Avatar name={agent.name} color={agent.color} size="lg" dim={agent.state === 'disconnected'} />
        <div className="min-w-0 flex-1">
          <h2 id="agent-detail-title" ref={headingRef} tabIndex={-1} className="truncate text-base font-semibold text-ink-100 outline-none">
            {agent.name}
          </h2>
          <p className="truncate text-xs text-ink-300">
            {agent.role ?? (agent.kind === 'subagent' ? t('app.detail.subagent') : t('app.detail.mainAgent'))}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <StateBadge state={agent.state} />
            <Tag>{agent.kind === 'subagent' ? t('app.detail.subagent') : t('app.detail.mainAgent')}</Tag>
            {agent.workplace === 'home' && <Tag>{t('app.homeOffice')}</Tag>}
            {agent.simulated && <Tag tone="demo">{t('app.activity.simulated')}</Tag>}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('app.detail.close')}
          title={`${t('app.detail.close')} (Esc)`}
          className="-mt-1 -mr-1 rounded p-1.5 text-ink-300 hover:text-ink-100"
        >
          <IconClose size={16} />
        </button>
      </header>

      {stale && <StaleHint className="border-b border-ink-700 px-4 py-2" />}

      <div className="flex gap-2 border-b border-ink-700 px-4 py-3">
        <button
          type="button"
          onClick={toggleFollow}
          aria-pressed={following}
          className={cx(
            'inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border px-2.5 py-1.5 text-sm transition-colors',
            following ? 'border-brand bg-brand text-ink-950' : 'border-brand/50 text-brand hover:bg-brand/10',
          )}
        >
          <IconFollow size={15} />
          {following ? t('app.detail.following') : t('app.detail.follow')}
        </button>
        <button
          type="button"
          onClick={focus}
          title={t('app.detail.focusHint')}
          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-ink-700 px-2.5 py-1.5 text-sm text-ink-200 hover:border-ink-500 hover:text-ink-100"
        >
          <IconFocus size={15} />
          {t('app.detail.focus')}
        </button>
        <button
          type="button"
          onClick={() => useOfficeStore.getState().openChat(agent.key)}
          title={t('chat.open.title')}
          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-ink-700 px-2.5 py-1.5 text-sm text-ink-200 hover:border-ink-500 hover:text-ink-100"
        >
          {t('chat.open')}
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
        <AgentDecisionCard agent={agent} shAgentId={shAgentId} house={house} />
        <AgentProfileForm key={agent.key} agent={agent} />
        {currentWork(agent, house)?.task && <CurrentWorkCard work={currentWork(agent, house)!} />}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 text-sm">
          <Field label={t('app.detail.state')}>
            <span className="flex flex-wrap items-center gap-x-2">
              <span className="text-ink-100">{t(`state.${agent.state}`)}</span>
              {reason && <span className="text-ink-400">· {reason}</span>}
            </span>
            <span className="block font-mono text-[11px] text-ink-400" title={agent.stateSince ? formatClock(agent.stateSince) : undefined}>
              {agent.stateSince ? t('app.detail.since', { time: formatElapsed(now - agent.stateSince) }) : '—'}
            </span>
          </Field>

          {agent.department && (
            <Field label={t('app.detail.department')}>
              <span className="text-ink-100">{agent.department}</span>
            </Field>
          )}

          <Field label={t('app.detail.id')}>
            <span className="flex items-center gap-2">
              <code className="font-mono text-xs text-ink-100">{agent.shortId}</code>
              <CopyButton text={agent.key} label={t('app.detail.copyKey')} />
            </span>
            <code className="block truncate font-mono text-[11px] text-ink-400" title={agent.key}>
              {agent.key}
            </code>
          </Field>

          <Field label={t('app.detail.color')}>
            <span className="flex items-center gap-2">
              <span className="size-3.5 rounded-sm border border-ink-600" style={{ backgroundColor: agent.color }} aria-hidden="true" />
              <code className="font-mono text-xs text-ink-200">{agent.color.toUpperCase()}</code>
            </span>
          </Field>

          <Field label={t('app.detail.task')}>
            <span className={agent.currentTask ? 'text-ink-100' : 'text-ink-400'}>{agent.currentTask ?? t('app.detail.none')}</span>
          </Field>

          {!!agent.waitingFor?.length && (
            <Field label={t('app.detail.waitingFor')}>
              <ul className="space-y-1.5">
                {agent.waitingFor.map((item, index) => (
                  <li key={`wait-${item.taskId}-${index}`} className="rounded border border-state-waiting/25 bg-state-waiting/5 px-2 py-1 text-xs">
                    <div className="text-ink-100">{item.title}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-ink-400">
                      {item.assigneeName && <button type="button" onClick={() => openRelated(item.assigneeId, item.assigneeName)} className="text-brand-300 underline">{item.assigneeName}</button>}
                      <span>{SH_STATUS_LABEL[item.status as SHTaskStatus] || item.status}</span>
                      <span className="font-mono text-ink-500">{item.taskId}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </Field>
          )}

          {!!agent.blocking?.length && (
            <Field label={t('app.detail.blocking')}>
              <ul className="space-y-1.5">
                {agent.blocking.map((item, index) => (
                  <li key={`block-${item.taskId}-${index}`} className="rounded border border-brand/25 bg-brand/5 px-2 py-1 text-xs">
                    <div className="text-ink-100">{item.parentTitle || item.title}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-ink-400">
                      <button type="button" onClick={() => openRelated(item.waitingAgentId, item.waitingAgentName)} className="text-brand-300 underline">{item.waitingAgentName}</button>
                      <span>{SH_STATUS_LABEL[item.status as SHTaskStatus] || item.status}</span>
                      <span>{item.title}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </Field>
          )}

          <Field label={t('app.detail.tool')}>
            {agent.currentTool ? (
              <code className="font-mono text-xs text-state-working">{agent.currentTool}</code>
            ) : (
              <span className="text-ink-400">{t('app.detail.none')}</span>
            )}
          </Field>

          <Field label={t('app.detail.project')}>
            <span className="block truncate text-ink-100" title={agent.projectName}>
              {agent.projectName ?? t('app.agents.unknownProject')}
            </span>
          </Field>

          <Field label={t('app.detail.session')}>
            <span className="flex items-center gap-2">
              <code className="font-mono text-xs text-ink-100" title={agent.sessionId}>
                {shortSession(agent.sessionId)}
              </code>
              <CopyButton text={agent.sessionId} label={t('app.detail.copySession')} />
            </span>
          </Field>

          <Field label={t('app.detail.desk')}>
            <span className="font-mono text-xs text-ink-100">
              {agent.workplace === 'home' ? t('app.detail.homeOffice') : agent.deskIndex >= 0 ? `#${String(agent.deskIndex + 1).padStart(2, '0')}` : t('app.detail.lounge')}
            </span>
          </Field>

          <Field label={t('app.detail.tools')}>
            <span className="font-mono text-xs text-ink-100">{agent.toolCount}</span>
          </Field>

          <Field label={t('app.detail.errors')}>
            <span className={cx('font-mono text-xs', agent.errorCount > 0 ? 'text-state-error' : 'text-ink-100')}>{agent.errorCount}</span>
            {agent.lastError && (
              <span className="block text-[11px] text-ink-400">
                {t('app.detail.lastError')}: {lastErrorText ? `${lastErrorText} · ` : ''}
                <span className="font-mono" title={formatClock(agent.lastError.ts)}>
                  {formatClock(agent.lastError.ts)} ({formatAgo(t, agent.lastError.ts, now)})
                </span>
              </span>
            )}
          </Field>

          {agent.model && (
            <Field label={t('app.detail.model')}>
              <code className="font-mono text-xs text-ink-200">{agent.model}</code>
            </Field>
          )}

          <Field label={t('app.detail.lastEvent')}>
            <span className="font-mono text-xs text-ink-200" title={formatClock(agent.lastEventAt)}>
              {formatAgo(t, agent.lastEventAt, now)}
            </span>
          </Field>

          {agent.kind === 'subagent' && (
            <Field label={t('app.detail.parent')}>
              {parent ? (
                <AgentLink agent={parent} onClick={() => select(parent.key)} />
              ) : (
                <span className="text-ink-400">{t('app.detail.parentGone')}</span>
              )}
            </Field>
          )}
        </dl>

        {agent.kind === 'main' && (
          <section className="mt-5">
            <h3 className="mb-2 font-mono text-[10px] tracking-wide text-ink-400 uppercase">
              {t('app.detail.subagents')} ({children.length})
            </h3>
            {children.length === 0 ? (
              <p className="text-xs text-ink-400">{t('app.detail.noSubagents')}</p>
            ) : (
              <ul className="space-y-1">
                {children.map((c) => (
                  <li key={c.key}>
                    <AgentLink agent={c} onClick={() => select(c.key)} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <section className="mt-5 pb-2">
          <h3 className="mb-2 font-mono text-[10px] tracking-wide text-ink-400 uppercase">{t('app.detail.recent')}</h3>
          {agent.recent.length === 0 ? (
            <p className="text-xs text-ink-400">{t('app.activity.empty')}</p>
          ) : (
            <ol className="space-y-1.5">
              {agent.recent.slice(0, 12).map((e) => (
                <li key={e.id} className="flex gap-2 text-xs">
                  <time className="shrink-0 font-mono text-[11px] text-ink-400" dateTime={new Date(e.ts).toISOString()}>
                    {formatClock(e.ts)}
                  </time>
                  <span
                    className={cx(
                      'min-w-0 break-words',
                      e.level === 'error' ? 'text-state-error' : e.level === 'warning' ? 'text-state-waiting' : e.level === 'success' ? 'text-state-done' : 'text-ink-200',
                    )}
                  >
                    {activityText(t, lookupMessage, e)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </aside>
  );
}

function CurrentWorkCard({ work }: { work: CurrentWork }) {
  const t = useT();
  const task = work.task!;
  const project = work.project;
  const assignee = SH_AGENTS.find((agent) => agent.id === task.assigneeId)?.name ?? task.assigneeId;
  const reviewer = task.reviewerId ? SH_AGENTS.find((agent) => agent.id === task.reviewerId)?.name ?? task.reviewerId : undefined;
  return (
    <section className="mb-4 rounded-xl border border-ink-700 bg-ink-950/40 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-mono text-[10px] font-semibold tracking-wide text-ink-300 uppercase">{work.reviewing ? t('app.detail.reviewing') : t('app.detail.currentWork')}</h3>
        <code className="font-mono text-[10px] text-ink-500">{task.phase} · {task.id}</code>
      </div>
      {work.reviewing && <p className="mt-1 text-[11px] text-brand-300">{t('app.detail.reviewingFor', { name: assignee })}</p>}
      <p className="mt-1 text-sm font-medium text-ink-100">{task.title}</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
        <dt className="text-ink-500">{t('app.detail.projectSH')}</dt>
        <dd className="min-w-0 text-ink-200">{project?.title ?? task.projectId}</dd>
        {project?.path && (
          <>
            <dt className="text-ink-500">{t('app.detail.path')}</dt>
            <dd className="min-w-0"><code className="break-all font-mono text-[11px] text-ink-300">{project.path}</code></dd>
          </>
        )}
        <dt className="text-ink-500">{t('app.detail.assignee')}</dt>
        <dd className="text-ink-200">{assignee}</dd>
        {reviewer && (
          <>
            <dt className="text-ink-500">{t('app.detail.reviewer')}</dt>
            <dd className="text-ink-200">{reviewer}</dd>
          </>
        )}
        <dt className="text-ink-500">{t('app.detail.phase')}</dt>
        <dd className="text-ink-200">{SH_PHASE_LABEL[task.phase]}</dd>
        <dt className="text-ink-500">{t('app.detail.state')}</dt>
        <dd className="text-ink-200">{SH_STATUS_LABEL[task.status]}</dd>
        {task.focus && (
          <>
            <dt className="text-ink-500">{t('app.detail.taskFocus')}</dt>
            <dd className="whitespace-pre-wrap text-ink-300">{task.focus}</dd>
          </>
        )}
        {task.checkpoint && (
          <>
            <dt className="text-ink-500">{t('app.detail.checkpoint')}</dt>
            <dd className="whitespace-pre-wrap text-ink-300">{task.checkpoint}</dd>
          </>
        )}
      </dl>
      {work.children.length > 0 && (
        <div className="mt-2">
          <p className="mb-1 text-[11px] text-ink-500">{t('app.detail.children')} ({work.children.length})</p>
          <ul className="space-y-1">
            {work.children.slice(0, 6).map((child) => (
              <li key={child.id} className="flex items-start justify-between gap-2 text-[11px]">
                <span className="min-w-0 text-ink-200">{child.title}</span>
                <span className="shrink-0 text-ink-400">{SH_STATUS_LABEL[child.status]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {work.evidenceFiles.length > 0 && (
        <div className="mt-2">
          <p className="mb-1 text-[11px] text-ink-500">{t('app.detail.evidence')}</p>
          <ul className="space-y-0.5">
            {work.evidenceFiles.map((file) => (
              <li key={file}><code className="break-all font-mono text-[10px] text-ink-300">{file}</code></li>
            ))}
          </ul>
        </div>
      )}
      {work.reviewing && task.result && (
        <div className="mt-2">
          <p className="mb-1 text-[11px] text-ink-500">{t('app.detail.summary')}</p>
          <p className="max-h-24 overflow-y-auto whitespace-pre-wrap text-[11px] text-ink-300">{task.result}</p>
        </div>
      )}
      {task.ownerReviewApprovalId && <p className="mt-2 text-[11px] text-state-waiting">{t('app.detail.ownerDecisionPending')}</p>}
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="pt-0.5 font-mono text-[10px] tracking-wide whitespace-nowrap text-ink-400 uppercase">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  );
}

function AgentLink({ agent, onClick }: { agent: AgentSnapshot; onClick: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full min-w-0 items-center gap-2 rounded border border-ink-700 px-2 py-1 text-left hover:border-ink-500"
    >
      <Avatar name={agent.name} color={agent.color} size="sm" dim={agent.state === 'disconnected'} />
      <span className="min-w-0 flex-1 truncate text-xs text-ink-100">
        {agent.name} <span className="font-mono text-ink-400">{agent.shortId}</span>
      </span>
      <StateDot state={agent.state} />
      <span className="sr-only">{t(`state.${agent.state}`)}</span>
    </button>
  );
}
