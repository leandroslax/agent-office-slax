import { describe, expect, it } from 'vitest';
import type { AgentSnapshot } from '../../shared/protocol.ts';
import type { SoftwareHouseInfo } from '../data/software-house.ts';
import { currentWork, softwareHouseAgentId } from './workContext.ts';

const agent = (overrides: Partial<AgentSnapshot> = {}): AgentSnapshot => ({
  key: 'opencode:ses_1', provider: 'opencode', kind: 'main', sessionId: 'ses_1', agentId: 'alex', shortId: 'op-1', name: 'Alex', role: 'Diretor Executivo',
  color: '#f6c177', deskIndex: -1, state: 'reviewing', stateSince: 1, managed: true, workplace: 'home', createdAt: 1, lastEventAt: 1, toolCount: 0, errorCount: 0, recent: [], simulated: false, ...overrides,
});

const task = (id: string, extra: Record<string, unknown> = {}) => ({ id, projectId: 'prj_1', title: id, description: '', phase: 'build', assigneeId: 'marina', createdBy: 'alex', status: 'review', priority: 'normal', acceptance: [], dependencies: [], attempt: 1, maxAttempts: 2, createdAt: 1, updatedAt: 1, ...extra });
const info = (overrides: Record<string, unknown> = {}): SoftwareHouseInfo => ({
  enabled: true,
  agentStatuses: [{ agentId: 'alex', state: 'reviewing', currentTaskId: 'root' }],
  state: {
    tasks: [
      task('root', { status: 'review', reviewerId: 'alex', ownerReviewApprovalId: 'apr_1' }),
      task('child', { parentId: 'root', status: 'done', evidence: { files: ['src/App.tsx', 'public/a.svg'] } }),
    ],
    projects: [{ id: 'prj_1', name: 'aurora', title: 'Aurora Coffee', path: '/workspace/software-house/projects/aurora-coffee-svg' }],
  },
  ...overrides,
} as unknown as SoftwareHouseInfo);

describe('currentWork', () => {
  it('shows the exact delivery under review with project path, children and evidence', () => {
    const work = currentWork(agent(), info())!;
    expect(work.reviewing).toBe(true);
    expect(work.task?.id).toBe('root');
    expect(work.project?.path).toBe('/workspace/software-house/projects/aurora-coffee-svg');
    expect(work.children.map((child) => child.id)).toEqual(['child']);
    expect(work.evidenceFiles).toEqual(['src/App.tsx', 'public/a.svg']);
  });

  it('shows what an executing or planning employee is working on', () => {
    const infoExecuting = info({ agentStatuses: [{ agentId: 'alex', state: 'working', currentTaskId: 'root' }], state: { projects: [{ id: 'prj_1', name: 'aurora', title: 'Aurora Coffee', path: '/workspace/aurora' }], tasks: [task('root', { status: 'in_progress', assigneeId: 'alex', checkpoint: 'SVGs importados' })] } });
    const work = currentWork(agent({ state: 'working' }), infoExecuting)!;
    expect(work.reviewing).toBe(false);
    expect(work.task?.checkpoint).toBe('SVGs importados');
    expect(work.project?.path).toBe('/workspace/aurora');
  });

  it('ignores legacy agents and agents without an active task', () => {
    expect(softwareHouseAgentId(agent({ managed: false }))).toBeUndefined();
    expect(currentWork(agent({ managed: false }), info())).toBeUndefined();
    expect(currentWork(agent(), info({ agentStatuses: [], state: { tasks: [], projects: [] } }))).toBeUndefined();
  });
});
