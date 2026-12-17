import type { AgentSnapshot } from '../../shared/protocol.ts';
import { SH_AGENTS, type SHAgentStatus, type SHProject, type SHTask } from '../../shared/software-house.ts';
import type { SoftwareHouseInfo } from '../data/software-house.ts';

export interface CurrentWork {
  agentId: string;
  status?: SHAgentStatus;
  task?: SHTask;
  project?: SHProject;
  children: SHTask[];
  evidenceFiles: string[];
  reviewing: boolean;
}

/** Match the 23 persistent employees to their Software House catalog id. */
export function softwareHouseAgentId(agent: AgentSnapshot): string | undefined {
  if (!agent.managed) return undefined;
  return SH_AGENTS.find((candidate) => candidate.id === agent.agentId || candidate.name === agent.name)?.id;
}

/**
 * The real work behind an employee's headline state: the task they are executing or the
 * delivery they are reviewing (with project, path, child tasks and evidence files).
 */
export function currentWork(agent: AgentSnapshot, info?: SoftwareHouseInfo): CurrentWork | undefined {
  const agentId = softwareHouseAgentId(agent);
  if (!agentId || !info?.state) return undefined;
  const status = info.agentStatuses?.find((item) => item.agentId === agentId);
  const tasks = info.state.tasks || [];
  let task = status?.currentTaskId ? tasks.find((item) => item.id === status.currentTaskId) : undefined;
  if (!task) {
    task = tasks.find((item) => (item.status === 'review' && item.reviewerId === agentId) || (item.status === 'in_progress' && item.assigneeId === agentId));
  }
  if (!task) return undefined;
  const project = info.state.projects?.find((item) => item.id === task.projectId);
  const children = tasks.filter((item) => item.parentId === task.id);
  const evidenceFiles = [...new Set([
    ...(task.evidence?.files || []),
    ...children.flatMap((child) => child.evidence?.files || []),
  ])].slice(0, 8);
  const reviewing = agent.state === 'reviewing' || (task.status === 'review' && task.reviewerId === agentId);
  return { agentId, status, task, project, children, evidenceFiles, reviewing };
}
