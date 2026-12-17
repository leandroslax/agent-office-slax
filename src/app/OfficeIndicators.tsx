import { useMemo, useState } from 'react';
import type { AgentSnapshot } from '../../shared/protocol.ts';
import { useT } from '../i18n/index.ts';
import { useOfficeStore } from '../state/store.ts';
import { INDICATOR_KEYS, indicatorAgents, indicatorCounts, type IndicatorKey } from './indicators.ts';
import { formatAgo, reasonLabel } from './format.ts';
import { useNow } from './hooks.ts';
import { lookupMessage } from './messages.ts';
import { Avatar, StateBadge, cx } from './ui.tsx';

/**
 * Real-time left-panel indicators. Each count is clickable and expands a list of the
 * agents currently matching that indicator AND the active project/session/status/location
 * filters. Counts are computed from the same WebSocket-fed store as the office.
 */
export function OfficeIndicators({ onPicked }: { onPicked?: () => void }) {
  const t = useT();
  const agentsMap = useOfficeStore((s) => s.agents);
  const archived = useOfficeStore((s) => s.archivedProjects);
  const filters = useOfficeStore((s) => s.filters);
  const select = useOfficeStore((s) => s.select);
  const now = useNow(1000);
  const [open, setOpen] = useState<IndicatorKey | null>(null);
  const agents = useMemo(
    () => Object.values(agentsMap).filter((agent) => !archived.includes(agent.projectName || '')),
    [agentsMap, archived],
  );
  const counts = useMemo(() => indicatorCounts(agents, filters), [agents, filters]);
  const rows = useMemo(() => open ? indicatorAgents(agents, filters, open) : [], [agents, filters, open]);

  const label = (key: IndicatorKey) => t(`app.indicators.${key}`);
  const hint = (key: IndicatorKey) => key === 'available' ? t('app.indicators.availableHint') : key === 'idle' ? t('app.indicators.idleHint') : key === 'working' ? t('app.indicators.workingHint') : label(key);
  const location = (agent: AgentSnapshot) => agent.workplace === 'home' ? t('app.filters.home') : t('app.filters.office');
  const openRelated = (id?: string, name?: string) => {
    const target = Object.values(agentsMap).find((candidate) => (id && candidate.agentId === id) || (name && candidate.name === name));
    if (target) { select(target.key); onPicked?.(); }
  };

  return (
    <section aria-label={t('app.indicators.title')} className="border-b border-ink-700 px-3 py-2.5">
      <h2 className="mb-1.5 font-mono text-[10px] tracking-wide text-ink-400 uppercase">{t('app.indicators.title')}</h2>
      <div className="grid grid-cols-2 gap-1">
        {INDICATOR_KEYS.map((key) => (
          <button
            key={key}
            type="button"
            data-indicator={key}
            aria-expanded={open === key}
            aria-controls="office-indicator-list"
            title={hint(key)}
            onClick={() => setOpen(open === key ? null : key)}
            className={cx(
              'flex min-w-0 items-center justify-between gap-1.5 rounded-md border px-2 py-1.5 text-left transition-colors',
              open === key ? 'border-brand/60 bg-brand/10 text-ink-100' : 'border-ink-700 bg-ink-850 text-ink-300 hover:border-ink-500 hover:text-ink-100',
            )}
          >
            <span className="min-w-0 truncate text-[11px]">{label(key)}</span>
            <span className="shrink-0 font-mono text-xs font-semibold">{counts[key]}</span>
          </button>
        ))}
      </div>
      {open && (
        <div id="office-indicator-list" className="mt-2 rounded-lg border border-ink-700 bg-ink-950/60">
          {rows.length === 0 ? (
            <p className="px-2.5 py-2 text-[11px] text-ink-400">{t('app.indicators.empty')}</p>
          ) : (
            <ul className="max-h-72 overflow-y-auto">
              {rows.map((agent) => {
                const reason = reasonLabel(t, lookupMessage, agent.stateReason);
                return (
                  <li key={agent.key} className="border-b border-ink-800 p-2 last:border-b-0">
                    <div className="flex items-start gap-2">
                      <Avatar name={agent.name} color={agent.color} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            title={t('app.indicators.open')}
                            onClick={() => { select(agent.key); onPicked?.(); }}
                            className="truncate text-xs font-medium text-brand-200 hover:underline"
                          >
                            {agent.name}
                          </button>
                          <StateBadge state={agent.state} compact />
                        </div>
                        <p className="mt-0.5 truncate text-[10px] text-ink-400">
                          {agent.role || '—'} · {agent.department || '—'} · {location(agent)}
                        </p>
                        <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-1.5 gap-y-0.5 text-[10px] leading-snug">
                          <dt className="text-ink-500">{t('app.indicators.project')}</dt>
                          <dd className="truncate text-ink-300">{agent.projectName || '—'}</dd>
                          <dt className="text-ink-500">{t('app.indicators.task')}</dt>
                          <dd className="truncate text-ink-300">{agent.currentTask || '—'}</dd>
                          <dt className="text-ink-500">{t('app.indicators.since')}</dt>
                          <dd className="text-ink-300">{formatAgo(t, agent.stateSince, now)}</dd>
                          {reason && (
                            <>
                              <dt className="text-ink-500">{t('app.indicators.reason')}</dt>
                              <dd className="truncate text-ink-300" title={reason}>{reason}</dd>
                            </>
                          )}
                        </dl>
                        {(agent.waitingFor?.length || agent.blocking?.length) && (
                          <div className="mt-1 space-y-0.5 text-[10px] leading-snug">
                            {agent.waitingFor?.map((item, index) => (
                              <div key={`w-${item.taskId}-${index}`}>
                                <span className="text-state-waiting">{t('app.indicators.waitingFor')}</span>{' '}
                                {item.assigneeName && <button type="button" onClick={() => openRelated(item.assigneeId, item.assigneeName)} className="text-brand-300 underline">{item.assigneeName}</button>}{' '}
                                <span className="text-ink-400">— {item.title}</span>
                              </div>
                            ))}
                            {agent.blocking?.map((item, index) => (
                              <div key={`b-${item.taskId}-${index}`}>
                                <span className="text-state-waiting">{t('app.indicators.blocking')}</span>{' '}
                                {item.waitingAgentName && <button type="button" onClick={() => openRelated(item.waitingAgentId, item.waitingAgentName)} className="text-brand-300 underline">{item.waitingAgentName}</button>}{' '}
                                <span className="text-ink-400">— {item.parentTitle || item.title}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
