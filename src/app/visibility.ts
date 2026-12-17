import type { AgentSnapshot } from '../../shared/protocol.ts';
import { matchesIdentityFilters, type Filters } from '../state/store.ts';
import { isActive } from './format.ts';

/**
 * Physical 3D visibility. The company's minimum/permanent office team is always present,
 * independent of status/location/project filters and selection. Legacy Claude Code agents
 * keep their original rule: only the active ones of the current project are in the office.
 */
export function isVisibleInOffice(agent: AgentSnapshot, filters: Filters): boolean {
  if (agent.managed) return agent.workplace === 'office';
  return agent.workplace !== 'home' && matchesIdentityFilters(agent, filters) && isActive(agent.state);
}
