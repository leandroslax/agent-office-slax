import type { WorkApprovalSession, WorkPermission } from '../../shared/workbench.ts';
import type { SHApproval } from '../../shared/software-house.ts';

/** The workbench entry for the agent's root session (same session the Avisos uses). */
export function agentWorkEntry(sessions: WorkApprovalSession[], sessionId: string): WorkApprovalSession | undefined {
  return sessions.find((entry) => entry.session.id === sessionId);
}

/** A permission that still needs the owner (full-access sessions auto-approve ordinary ones). */
export function agentPendingPermission(entry: WorkApprovalSession | undefined): WorkPermission | undefined {
  return entry?.permissions.find((permission) => !entry.session.fullAccess || !!permission.sensitivity);
}

/** Software House approvals requested by this agent and still open. */
export function agentOwnerApprovals(approvals: SHApproval[] | undefined, shAgentId: string | undefined): SHApproval[] {
  if (!shAgentId) return [];
  return (approvals || []).filter((approval) => approval.status === 'pending' && approval.requestedBy === shAgentId);
}
