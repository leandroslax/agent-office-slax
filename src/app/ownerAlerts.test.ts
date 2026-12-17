import { describe, expect, it } from 'vitest';
import type { AgentSnapshot } from '../../shared/protocol.ts';
import type { WorkApprovalSession } from '../../shared/workbench.ts';
import type { SHApproval } from '../../shared/software-house.ts';
import { computeOwnerAlerts } from './ownerAlerts.ts';

const agent = (overrides: Partial<AgentSnapshot> = {}): AgentSnapshot => ({
  key: 'opencode:ses_1', provider: 'opencode', kind: 'main', sessionId: 'ses_1', agentId: 'alex', shortId: 'op-1', name: 'Alex', role: 'Diretor Executivo',
  color: '#f6c177', deskIndex: -1, state: 'waiting', stateSince: 1, managed: true, workplace: 'home', createdAt: 1, lastEventAt: 1, toolCount: 0, errorCount: 0, recent: [], simulated: false, ...overrides,
});
const agents = { 'opencode:ses_1': agent() };
const approval: SHApproval = { id: 'apr_1', projectId: 'prj_1', action: 'Publicar em produção', reason: 'Deploy do site', requestedBy: 'alex', status: 'pending', at: 1 };

describe('owner owner alerts', () => {
  it('speaks for a pending permission', () => {
    const sessions: WorkApprovalSession[] = [{ session: { id: 'ses_1', project: 'software-house', title: 'Alex', createdAt: 1, agent: 'alex', employee: true, hidden: false }, permissions: [{ id: 'per_1', sessionID: 'ses_1', permission: 'bash', patterns: ['npm test'] }], questions: [] }];
    expect(computeOwnerAlerts(agents, sessions, [] )['opencode:ses_1']).toEqual({ kind: 'permission', text: 'Preciso da sua permissão: bash' });
  });

  it('speaks for a pending question and a pending owner decision', () => {
    const session = { id: 'ses_1', project: 'software-house', title: 'Alex', createdAt: 1, agent: 'alex', employee: true, hidden: false };
    const sessions: WorkApprovalSession[] = [{ session, permissions: [], questions: [{ id: 'q_1', sessionID: 'ses_1', questions: [{ question: 'Publicar em produção?' }] }] }];
    expect(computeOwnerAlerts(agents, sessions, [] )['opencode:ses_1']?.kind).toBe('question');
    expect(computeOwnerAlerts(agents, [], [approval])['opencode:ses_1']).toEqual({ kind: 'decision', text: 'Preciso da sua decisão: Publicar em produção' });
  });
});
