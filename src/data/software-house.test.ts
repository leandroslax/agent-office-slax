import { expect, it } from 'vitest';
import type { SoftwareHouseInfo } from './software-house.ts';
import { alexStateContext } from './software-house.ts';

it('injects the current operational snapshot, including recent decisions and open work', () => {
  const info = {
    enabled: true,
    agentStatuses: [{ agentId: 'felipe', state: 'working', workplace: 'home' }, { agentId: 'alex', state: 'available', workplace: 'office' }],
    state: {
      projects: [{ name: 'servicedesk-slax', status: 'active' }],
      tasks: [
        { id: 'tsk_front_done', title: 'Implementação do Frontend', status: 'done', assigneeId: 'lucas', reviewerId: 'marina', updatedAt: 2, completedAt: 2 },
        { id: 'tsk_deploy', title: 'Deploy', status: 'waiting', assigneeId: 'bruno', reviewerId: 'marina', updatedAt: 3 },
      ],
      approvals: [
        { id: 'apr_deploy', action: 'Publicação em ambiente autorizado', status: 'approved', decidedBy: 'owner' },
        { id: 'apr_other', action: 'Outra ação', status: 'pending' },
      ],
      events: [{ type: 'task.approved', message: 'Marina validou o frontend.' }],
    },
  } as unknown as SoftwareHouseInfo;
  const text = alexStateContext(info, Date.parse('2026-12-17T01:20:00Z'));
  expect(text).toContain('SNAPSHOT OPERACIONAL — 2026-12-17T01:20:00.000Z');
  expect(text).toContain('tsk_front_done');
  expect(text).toContain('tsk_deploy');
  expect(text).toContain('apr_deploy — Publicação em ambiente autorizado: approved por owner');
  expect(text).toContain('Felipe (working, home office)');
  expect(text).toContain('Marina validou o frontend.');
  expect(text).toContain('NÃO reutilize');
});
