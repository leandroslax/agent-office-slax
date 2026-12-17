import type { AgentSnapshot } from '../../shared/protocol.ts';
import type { WorkApprovalSession } from '../../shared/workbench.ts';
import type { SHApproval } from '../../shared/software-house.ts';
import { shAgent } from '../../shared/software-house.ts';
import type { OwnerAlert } from '../state/store.ts';

/**
 * Owner input that must be visible in the Avisos and spoken by the agent in 3D:
 * OpenCode permissions, OpenCode questions and Software House approvals.
 */
export function computeOwnerAlerts(
  agents: Record<string, AgentSnapshot>,
  sessions: WorkApprovalSession[],
  approvals: SHApproval[],
): Record<string, OwnerAlert> {
  const alerts: Record<string, OwnerAlert> = {};
  const rootOf = (sessionID: string) => Object.values(agents).find((agent) => agent.provider === 'opencode' && agent.kind === 'main' && agent.sessionId === sessionID);
  for (const entry of sessions) {
    const agent = rootOf(entry.session.id);
    if (!agent) continue;
    const permission = entry.permissions[0];
    const question = entry.questions[0]?.questions[0];
    if (permission) alerts[agent.key] = { kind: 'permission', text: `Preciso da sua permissão: ${permission.permission}` };
    else if (question) alerts[agent.key] = { kind: 'question', text: `Preciso da sua resposta: ${question.question}` };
  }
  for (const approval of approvals) {
    const seed = shAgent(approval.requestedBy);
    const agent = Object.values(agents).find((candidate) => candidate.managed && (candidate.agentId === approval.requestedBy || (seed && candidate.name === seed.name)));
    if (agent) alerts[agent.key] = { kind: 'decision', text: `Preciso da sua decisão: ${approval.action}` };
  }
  return alerts;
}
