import { describe, expect, it } from 'vitest';
import type { WorkApprovalSession } from '../../shared/workbench.ts';
import type { SHApproval } from '../../shared/software-house.ts';
import { agentOwnerApprovals, agentPendingPermission, agentWorkEntry } from './agentDecisions.ts';

const session = { id: 'ses_1', project: 'software-house', title: 'Felipe — Engenheiro DevOps', createdAt: 1, agent: 'felipe', employee: true, hidden: false };
const entry = (fullAccess: boolean, sensitive = false): WorkApprovalSession => ({
  session: { ...session, fullAccess }, permissions: [{ id: 'per_1', sessionID: 'ses_1', permission: 'bash', patterns: ['/etc/nginx/sites-available/'], ...(sensitive ? { sensitivity: 'host' } : {}) }], questions: [],
});
const approval = (requestedBy: string, status: SHApproval['status']): SHApproval => ({ id: 'apr_1', action: 'Ação do proprietário: DNS', reason: 'DNS ausente', requestedBy, status, at: 1 });

describe('agent decisions', () => {
  it('finds the agent workbench entry and surfaces permissions that still need the owner', () => {
    const full = entry(true);
    expect(agentWorkEntry([full], 'ses_1')).toBe(full);
    expect(agentPendingPermission(full)).toBeUndefined();
    expect(agentPendingPermission(entry(true, true))?.sensitivity).toBe('host');
    expect(agentPendingPermission(entry(false))?.permission).toBe('bash');
  });

  it('lists only pending Software House approvals requested by the agent', () => {
    expect(agentOwnerApprovals([approval('felipe', 'pending'), approval('alex', 'pending'), approval('felipe', 'approved')], 'felipe')).toHaveLength(1);
    expect(agentOwnerApprovals([approval('alex', 'pending')], 'felipe')).toHaveLength(0);
  });
});
