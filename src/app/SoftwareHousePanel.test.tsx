// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SH_AGENTS, SH_DEFAULT_SETTINGS, type SHState } from '../../shared/software-house.ts';
import type { SoftwareHouseInfo } from '../data/software-house.ts';
import { SoftwareHousePanel } from './SoftwareHousePanel.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
const state: SHState = {
  version: 1, createdAt: 1,
  projects: [{ id: 'prj_1', name: 'demo-web', title: 'Demo Web', brief: 'Site de validação.', status: 'active', priority: 'normal', path: '/workspace/software-house/projects/demo-web', createdAt: 1, updatedAt: 1 }],
  tasks: [{ id: 'tsk_1', projectId: 'prj_1', title: 'Criar landing page', description: 'Implementar a página inicial.', phase: 'build', assigneeId: 'lucas', createdBy: 'rafael', status: 'in_progress', priority: 'high', acceptance: ['Página responsiva'], dependencies: [], attempt: 1, maxAttempts: 2, createdAt: 1, updatedAt: 1 }],
  decisions: [], approvals: [{ id: 'apr_1', projectId: 'prj_1', action: 'Publicação em ambiente autorizado', reason: 'Publicar site final', requestedBy: 'felipe', status: 'pending', at: 1 }],
  events: [{ id: 'evt_1', at: 1, type: 'project.created', message: 'Projeto Demo Web criado.', agentId: 'alex', projectId: 'prj_1' }],
  sessions: [], settings: { ...SH_DEFAULT_SETTINGS }, usage: { tokens: 1234, cost: 0, updatedAt: 1 }, usageByAgent: {},
};
const info: SoftwareHouseInfo = { enabled: true, state, agentStatuses: [{ agentId: 'lucas', state: 'working', currentTaskId: 'tsk_1', currentTask: 'Criar landing page' }] };
const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json' } });

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const path = new URL(String(input), 'http://localhost').pathname;
    if (path === '/api/software-house') return json(info);
    return json({ error: 'not found' });
  }));
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function render() {
  await act(async () => { root.render(<SoftwareHousePanel onClose={() => {}} onOpenChat={() => {}} />); });
}

it('shows the real organization, projects, tasks, pending approvals and all 23 agents', async () => {
  await render();
  await vi.waitFor(() => expect(container.textContent).toContain('Organograma'));
  expect(container.textContent).toContain('Demo Web');
  expect(container.textContent).toContain('Criar landing page');
  expect(container.textContent).toContain('Organograma');
  expect(container.textContent).toContain('Alex');
  expect(container.textContent).toContain('Rafael');
  expect(container.textContent).toContain('1.234');

  const agentsTab = Array.from(container.querySelectorAll('button[role="tab"]')).find((button) => button.textContent?.includes('Agentes')) as HTMLButtonElement;
  await act(async () => { agentsTab.click(); });
  await vi.waitFor(() => expect(container.querySelectorAll('article')).toHaveLength(SH_AGENTS.length));
  expect(container.textContent).toContain('Renata');
  expect(container.textContent).toContain('Gustavo');

  const tasksTab = Array.from(container.querySelectorAll('button[role="tab"]')).find((button) => button.textContent?.includes('Tarefas')) as HTMLButtonElement;
  await act(async () => { tasksTab.click(); });
  await vi.waitFor(() => expect(container.textContent).toContain('Criar landing page'));
  const card = Array.from(container.querySelectorAll('button')).find((button) => button.textContent?.includes('Criar landing page')) as HTMLButtonElement;
  await act(async () => { card.click(); });
  await vi.waitFor(() => expect(container.textContent).toContain('Critérios de aceite'));
  expect(container.textContent).toContain('Página responsiva');
  expect(container.textContent).toContain('Lucas');
});

it('makes the pending approval and the Alex channel available to the owner', async () => {
  await render();
  await vi.waitFor(() => expect(container.textContent).toContain('Chat com Alex'));
  const approvalsTab = Array.from(container.querySelectorAll('button[role="tab"]')).find((button) => button.textContent?.includes('Aprovações')) as HTMLButtonElement;
  await act(async () => { approvalsTab.click(); });
  await vi.waitFor(() => expect(container.textContent).toContain('Aprovar'));
  expect(container.textContent).toContain('Rejeitar');
  expect(container.textContent).toContain('Publicar site final');
});
