import type { AgentSnapshot } from '../../shared/protocol.ts';
import { matchesFilters, matchesLocation, matchesStatus, type Filters } from '../state/store.ts';
import { isActive, isWorkingState } from './format.ts';

export const INDICATOR_KEYS = ['total', 'working', 'idle', 'waiting', 'blocked', 'available', 'office', 'home'] as const;
export type IndicatorKey = (typeof INDICATOR_KEYS)[number];

/** Pure per-agent predicate for an indicator. All counts use live store data and the active filters. */
export function matchesIndicator(agent: AgentSnapshot, key: IndicatorKey): boolean {
  switch (key) {
    case 'total': return true;
    case 'working': return isWorkingState(agent.state);
    case 'idle': return matchesStatus(agent, 'idle');
    case 'waiting': return agent.state === 'waiting';
    case 'blocked': return agent.state === 'blocked';
    case 'available': return agent.state === 'available';
    case 'office': return matchesLocation(agent, 'office') && (agent.managed || isActive(agent.state));
    case 'home': return matchesLocation(agent, 'home');
  }
}

export function indicatorAgents(agents: AgentSnapshot[], filters: Filters, key: IndicatorKey): AgentSnapshot[] {
  return agents
    .filter((agent) => matchesFilters(agent, filters) && matchesIndicator(agent, key))
    .sort((a, b) => Number(isWorkingState(b.state)) - Number(isWorkingState(a.state)));
}

export function indicatorCounts(agents: AgentSnapshot[], filters: Filters): Record<IndicatorKey, number> {
  const counts = Object.fromEntries(INDICATOR_KEYS.map((key) => [key, 0])) as Record<IndicatorKey, number>;
  for (const agent of agents) {
    if (!matchesFilters(agent, filters)) continue;
    counts.total += 1;
    for (const key of INDICATOR_KEYS) {
      if (key !== 'total' && matchesIndicator(agent, key)) counts[key] += 1;
    }
  }
  return counts;
}
