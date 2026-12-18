import { useEffect, useMemo, useState } from 'react';
import type { AgentSnapshot } from '../../shared/protocol.ts';
import { useT } from '../i18n/index.ts';
import { sortAgentsByWorking } from './format.ts';
import { matchesLocation, matchesStatus, useOfficeStore } from '../state/store.ts';
import { Avatar, cx, StateBadge } from './ui.tsx';
import { useMediaQuery } from './hooks.ts';

/**
 * Clear, always-visible roster of the agents currently working from home. They are not
 * placed on the office floor; this panel keeps them visible with their real state/task.
 */
export function HomeOfficePanel() {
  const t = useT();
  const agents = useOfficeStore((s) => s.agents);
  const selectedKey = useOfficeStore((s) => s.selectedKey);
  const select = useOfficeStore((s) => s.select);
  const filters = useOfficeStore((s) => s.filters);
  const [open, setOpen] = useState(true);
  const isMobile = useMediaQuery('(max-width: 639px)');
  useEffect(() => { if (isMobile) setOpen(false); }, [isMobile]);
  const home = useMemo(
    () => sortAgentsByWorking(Object.values(agents).filter((a) => a.workplace === 'home' && matchesLocation(a, filters.location) && matchesStatus(a, filters.status))),
    [agents, filters],
  );
  if (!home.length) return null;
  return (
    <section
      aria-label={t('app.homeOffice')}
      className="pointer-events-auto absolute bottom-16 left-3 z-20 w-72 overflow-hidden rounded-2xl border border-ink-700 bg-ink-900/95 shadow-xl shadow-ink-300/30 backdrop-blur sm:w-80 max-sm:bottom-3 max-sm:left-3 max-sm:w-[min(18rem,calc(100vw-1.5rem))]"
    >
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 border-b border-ink-700 px-3 py-2 text-left"
      >
        <span className="font-mono text-[10px] font-semibold tracking-widest text-brand-300 uppercase">{t('app.homeOffice')}</span>
        <span className="rounded bg-ink-800 px-1.5 py-0.5 font-mono text-[10px] text-ink-200">{home.length}</span>
        <span className="min-w-0 flex-1 truncate text-[10px] text-ink-500">
          {t('app.homeOfficeCount', { count: home.length })}
        </span>
        <span className="text-ink-400" aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <ul className="max-h-[34vh] overflow-y-auto p-1.5">
          {home.map((agent) => (
            <HomeRow key={agent.key} agent={agent} selected={selectedKey === agent.key} onSelect={() => select(agent.key)} />
          ))}
        </ul>
      )}
    </section>
  );
}

function HomeRow({ agent, selected, onSelect }: { agent: AgentSnapshot; selected: boolean; onSelect: () => void }) {
  const t = useT();
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? 'true' : undefined}
        className={cx(
          'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors',
          selected ? 'bg-brand/10 ring-1 ring-brand/40' : 'hover:bg-ink-800',
        )}
      >
        <Avatar name={agent.name} color={agent.color} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-xs font-medium text-ink-100">{agent.name}</span>
            <StateBadge state={agent.state} compact />
          </span>
          <span className="block truncate text-[10px] text-ink-400">
            {(agent.state === 'waiting' || agent.state === 'blocked') && agent.stateReason ? agent.stateReason : (agent.currentTask ?? agent.role ?? t('app.homeOffice'))}
          </span>
          {(agent.state === 'waiting' || agent.state === 'blocked') && agent.currentTask && (
            <span className="block truncate text-[10px] text-ink-500" title={agent.currentTask}>{t('app.agents.taskLine', { task: agent.currentTask })}</span>
          )}
        </span>
      </button>
    </li>
  );
}
