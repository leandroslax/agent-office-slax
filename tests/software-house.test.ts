import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SoftwareHouse } from '../server/software-house.ts';
import { OfficeEngine } from '../shared/engine.ts';
import { LOUNGE_VISIT_WINDOW_MS, SH_AGENTS, SH_DEPARTMENTS, SH_HOME_AGENT_IDS, SH_MANAGEMENT_IDS, SH_OFFICE_AGENT_IDS, SH_OFFICE_DESK_BY_AGENT, loungeVisitorsAt, shReports } from '../shared/software-house.ts';
import type { Workbench } from '../server/workbench.ts';
import type { WorkSession } from '../shared/workbench.ts';
import { rawRequest } from './helpers/http.ts';

const CHAT = 'chat-token-for-tests-1234567890';
const MCP = 'mcp-token-for-tests-1234567890';

let root: string, house: string, port: number, server: http.Server, service: SoftwareHouse;
let engine: OfficeEngine;
const sessions = new Map<string, WorkSession>();
const statuses = new Map<string, string>();
let prompts: { sessionId: string; text: string }[] = [];
let next = 0;

const fakeWorkbench = {
  houseDirectory: () => house,
  findEmployeeSession: (agentId: string) => sessions.get(agentId),
  ensureEmployeeSession: async (agentId: string) => {
    let session = sessions.get(agentId);
    if (!session) {
      session = { id: `ses_${++next}`, project: 'software-house', title: agentId, createdAt: Date.now(), agent: agentId, employee: true, hidden: agentId !== 'alex' };
      sessions.set(agentId, session);
      engine.ingest({ provider: 'opencode', kind: 'session.start', sessionId: session.id, ts: Date.now(), projectName: 'software-house' });
    }
    return session;
  },
  promptEmployee: async (sessionId: string, text: string) => {
    const entry = [...sessions.values()].find((session) => session.id === sessionId);
    if (!entry?.agent) throw new Error('missing session');
    if ((statuses.get(entry.agent) || 'idle') !== 'idle') throw new Error('busy');
    prompts.push({ sessionId, text });
    statuses.set(entry.agent, 'busy');
  },
  employeeStatus: async (sessionId: string) => {
    const entry = [...sessions.values()].find((session) => session.id === sessionId);
    return (entry?.agent && statuses.get(entry.agent)) || 'idle';
  },
  employeeUsage: async () => ({ tokens: 0, cost: 0 }),
  abortEmployee: async (sessionId: string) => {
    const entry = [...sessions.values()].find((session) => session.id === sessionId);
    if (entry?.agent) statuses.set(entry.agent, 'idle');
  },
} as unknown as Workbench;

const mcp = async (tool: string, args: Record<string, unknown>) => {
  const response = await rawRequest(port, {
    path: '/api/software-house/mcp', method: 'POST',
    headers: { 'content-type': 'application/json', 'x-agent-office-software-house': MCP },
    body: JSON.stringify({ tool, args }),
  });
  return { status: response.status, body: response.json<{ result?: Record<string, unknown>; error?: string }>(), result: response.json<{ result?: Record<string, unknown> }>().result };
};
const owner = async (route: string, body: Record<string, unknown>, token = CHAT) => rawRequest(port, {
  path: `/api/software-house/${route}`, method: 'POST',
  headers: { 'content-type': 'application/json', 'x-agent-office-chat': token },
  body: JSON.stringify(body),
});
type TaskLike = {
  reviewNudges?: number;
  waitingReason?: string;
  currentTask?: string;
  waitingFor?: { taskId: string; title: string; assigneeId?: string; assigneeName?: string; relation?: string }[];
  blocking?: { taskId: string; title: string; waitingAgentId?: string; waitingAgentName?: string; relation?: string; parentTaskId?: string }[];
  reviewNudgeAt?: number;
  lastError?: string;
  checkpoint?: string;
  retryAt?: number;
  attempt?: number;
  maxAttempts?: number;
  progress?: number;
  phase?: string;
  requiresApproval?: boolean;
  assigneeId?: string;
  reviewerId?: string; id: string; status: string; parentId?: string; approvalId?: string; title: string };
const makeProject = async () => (await mcp('create_project', { agent: 'alex', name: 'demo-web', title: 'Demo Web', brief: 'Projeto de validação.' })).result as { id: string; name: string };
const makeTask = async (actor: string, assigneeId: string, projectId: string, extra: Record<string, unknown> = {}) =>
  (await mcp('create_task', { agent: actor, projectId, title: 'Tarefa de teste', description: 'Descrição', phase: 'build', assigneeId, acceptance: ['Critério verificável'], ...extra })).result as TaskLike;
const idle = (agentId: string) => statuses.set(agentId, 'idle');

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'office-software-house-'));
  house = path.join(root, 'house');
  fs.mkdirSync(house, { recursive: true });
  sessions.clear(); statuses.clear(); prompts = []; next = 0;
  engine = new OfficeEngine();
  service = new SoftwareHouse({ workbench: fakeWorkbench, engine, token: CHAT, mcpToken: MCP, file: path.join(root, 'state.json'), tickMs: 0, loungeVisits: false });
  server = http.createServer((req, res) => { void service.handle(req, res, new URL(req.url || '/', 'http://local').pathname); });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as { port: number }).port;
  await owner('settings', { autoDeploy: false });
});
afterEach(async () => {
  service.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  fs.rmSync(root, { recursive: true, force: true });
});

describe('AI Software House catalog', () => {
  it('has 23 unique named agents, five departments plus executive, and a complete direct hierarchy', () => {
    expect(SH_AGENTS).toHaveLength(23);
    expect(new Set(SH_AGENTS.map((agent) => agent.id)).size).toBe(23);
    expect(SH_DEPARTMENTS).toHaveLength(6);
    expect(SH_AGENTS.find((agent) => agent.id === 'alex')?.managerId).toBeNull();
    expect(shReports('alex').map((agent) => agent.id)).toEqual(['marina']);
    expect(shReports('marina').map((agent) => agent.id).sort()).toEqual(['bruno', 'rafael', 'sofia']);
    expect(shReports('rafael')).toHaveLength(7);
    expect(shReports('sofia')).toHaveLength(5);
    expect(shReports('bruno')).toHaveLength(6);
    for (const agent of SH_AGENTS) {
      if (agent.id === 'alex') continue;
      expect(SH_AGENTS.some((manager) => manager.id === agent.managerId)).toBe(true);
      expect(agent.instructions.length).toBeGreaterThan(40);
      expect(agent.limits.length).toBeGreaterThan(0);
    }
  });

  it('starts all agents in home office; presence is dynamic (no permanent minimum team)', () => {
    expect(SH_MANAGEMENT_IDS).toEqual(['alex', 'marina', 'rafael', 'sofia', 'bruno']);
    expect(SH_AGENTS.every((agent) => agent.workplace === 'home')).toBe(true);
    expect(SH_OFFICE_AGENT_IDS).toEqual([]);
    expect(SH_OFFICE_DESK_BY_AGENT).toEqual({});
    expect(SH_HOME_AGENT_IDS).toHaveLength(23);
  });

  it('rotates at most two idle lounge visitors only during the short visit window', () => {
    expect(loungeVisitorsAt(['a', 'b', 'c'], 0)).toEqual(['a', 'b']);
    expect(loungeVisitorsAt(['a', 'b', 'c'], LOUNGE_VISIT_WINDOW_MS)).toEqual([]);
  });

  it('generated OpenCode config has all 23 agents, blocks native task delegation, allows MCP, and keeps existing builders', () => {
    const config = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'deploy/host-runner/opencode.json'), 'utf8')) as {
      agent: Record<string, { mode: string; hidden?: boolean; permission?: Record<string, unknown>; prompt: string }>;
      permission?: Record<string, unknown>;
      mcp?: Record<string, { command?: string[] }>;
    };
    expect(SH_AGENTS.every((agent) => Boolean(config.agent[agent.id]))).toBe(true);
    expect(config.agent.alex.prompt).toContain('quem está atuando vai para o escritório 3D');
    expect(config.agent.victor.prompt).toContain('home office');
    expect(config.agent.victor.prompt).toContain('softwarehouse_set_workplace');
    expect(config.agent.alex.mode).toBe('primary');
    expect(config.agent.marina.hidden).toBe(true);
    expect(config.agent.marina.permission?.task).toBe('deny');
    expect(config.agent.marina.permission?.['softwarehouse_*']).toBe('allow');
    expect(config.agent.alex.permission?.edit).toBe('deny');
    expect(config.agent.lucas.permission?.edit).toBe('allow');
    expect(config.agent.gustavo.permission?.edit).toBe('deny');
    expect(config.agent.build).toBeTruthy();
    expect(config.agent.plan).toBeTruthy();
    expect(config.permission?.['softwarehouse_*']).toBe('deny');
    expect(config.agent.alex.permission?.['softwarehouse_*']).toBe('allow');
    expect(config.agent.build.permission?.['softwarehouse_*']).toBeUndefined();
    expect(config.mcp?.softwarehouse?.command?.some((part) => part.endsWith('software-house-mcp.mjs'))).toBe(true);
  });
});

async function hierarchyFixture() {
  const project = await makeProject();
  const plan = await makeTask('alex', 'marina', project.id, { title: 'Planejar entrega', phase: 'backlog' });
  const eng = await makeTask('marina', 'rafael', project.id, { title: 'Engenharia', parentId: plan.id });
  const leaf = await makeTask('rafael', 'lucas', project.id, { title: 'Implementar front-end', parentId: eng.id });
  return { project, plan, eng, leaf };
}

describe('Software House operations', () => {
  it('enforces direct-report delegation, independent evidence, manager validation, and project completion', async () => {
    const project = await makeProject();
    expect((await mcp('create_task', { agent: 'alex', projectId: project.id, title: 'Pular gestor', phase: 'build', assigneeId: 'rafael' })).status).toBe(403);
    const plan = await makeTask('alex', 'marina', project.id, { title: 'Planejar', phase: 'backlog' });
    expect(plan.status).toBe('ready');
    const eng = await makeTask('marina', 'rafael', project.id, { title: 'Engenharia', parentId: plan.id });
    const leaf = await makeTask('rafael', 'lucas', project.id, { title: 'Front-end', parentId: eng.id });
    expect((await mcp('create_task', { agent: 'lucas', projectId: project.id, title: 'Escalar', phase: 'build', assigneeId: 'gabriel' })).status).toBe(403);

    await mcp('update_task', { agent: 'lucas', taskId: leaf.id, status: 'in_progress' });
    expect((await mcp('complete_task', { agent: 'lucas', taskId: leaf.id, summary: 'Implementado.' })).status).toBe(400);
    expect((await mcp('complete_task', { agent: 'lucas', taskId: leaf.id, summary: 'Implementado.', evidence: { files: ['src/app.tsx'], commands: ['npm test'], tests: [{ command: 'npm test', result: 'passed', summary: '2 testes' }] } })).status).toBe(200);
    expect((await mcp('approve_task', { agent: 'lucas', taskId: leaf.id, decision: 'approve' })).status).toBe(403);
    expect((await mcp('approve_task', { agent: 'rafael', taskId: leaf.id, decision: 'approve', note: 'Evidências conferidas.' })).status).toBe(200);

    await mcp('update_task', { agent: 'rafael', taskId: eng.id, status: 'in_progress' });
    expect((await mcp('complete_task', { agent: 'rafael', taskId: eng.id, summary: 'Engenharia concluída.', evidence: { files: ['src/app.tsx'], notes: 'Filho validado.' } })).status).toBe(200);
    expect((await mcp('approve_task', { agent: 'marina', taskId: eng.id, decision: 'approve' })).status).toBe(200);

    await mcp('update_task', { agent: 'marina', taskId: plan.id, status: 'in_progress' });
    expect((await mcp('complete_task', { agent: 'marina', taskId: plan.id, summary: 'Plano concluído e filho validado.' })).status).toBe(200);
    expect((await mcp('approve_task', { agent: 'alex', taskId: plan.id, decision: 'approve' })).status).toBe(200);

    expect((await mcp('update_project', { agent: 'alex', projectId: project.id, status: 'completed' })).status).toBe(200);
    const persisted = JSON.parse(fs.readFileSync(path.join(root, 'state.json'), 'utf8')) as { tasks: { status: string }[]; projects: { status: string }[] };
    expect(persisted.tasks.every((task) => task.status === 'done')).toBe(true);
    expect(persisted.projects[0].status).toBe('completed');
  });

  it('requires evidence and tests before review and refuses completion while children are open', async () => {
    const { project, plan } = await hierarchyFixture();
    await mcp('update_task', { agent: 'marina', taskId: plan.id, status: 'in_progress' });
    expect((await mcp('complete_task', { agent: 'marina', taskId: plan.id, summary: 'Feito.' })).status).toBe(409);
    expect((await mcp('update_project', { agent: 'alex', projectId: project.id, status: 'completed' })).status).toBe(409);
  });

  it('gates deploy tasks behind an owner approval and dispatches only after the decision', async () => {
    const project = await makeProject();
    const deploy = await makeTask('bruno', 'felipe', project.id, { title: 'Publicar aplicação', phase: 'deploy', requiresApproval: true });
    expect(deploy.status).toBe('waiting');
    expect(typeof deploy.approvalId).toBe('string');
    await service.tick();
    expect(prompts.some((prompt) => prompt.text.includes(deploy.id))).toBe(false);
    const approvalId = String(deploy.approvalId);
    expect((await owner(`approvals/${approvalId}`, { decision: 'approved' })).status).toBe(200);
    await service.tick();
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: { id: string; status: string }[] } }>();
    expect(state.state.tasks.find((task) => task.id === deploy.id)?.status).toBe('in_progress');
    expect(prompts.some((prompt) => prompt.text.includes(deploy.id))).toBe(true);
    expect((await owner(`approvals/${approvalId}`, { decision: 'rejected' }, 'wrong-token')).status).toBe(403);
  });

  it('auto-approves publication under the standing owner deploy authorization', async () => {
    await owner('settings', { autoDeploy: true });
    const project = await makeProject();
    const deploy = await makeTask('bruno', 'felipe', project.id, { title: 'Publicar aplicação', phase: 'deploy' });
    expect(deploy.status).toBe('waiting');
    expect(typeof deploy.approvalId).toBe('string');
    const approvalId = String(deploy.approvalId);
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { approvals: { id: string; status: string; note?: string; decidedBy?: string }[]; tasks: { id: string; approvalId?: string }[] } }>();
    const approval = state.state.approvals.find((item) => item.id === approvalId);
    expect(approval?.status).toBe('approved');
    expect(approval?.decidedBy).toBe('owner');
    expect(approval?.note).toContain('deploy automático');
    await service.tick();
    expect(prompts.some((prompt) => prompt.text.includes(deploy.id))).toBe(true);
  });

  it('exposes the real reason for blocked and waiting agents', async () => {
    const project = await makeProject();
    const lucasTask = await makeTask('rafael', 'lucas', project.id, { title: 'Revisar imagens', phase: 'design' });
    expect((await mcp('update_task', { agent: 'lucas', taskId: lucasTask.id, status: 'blocked', blockedReason: 'Sem acesso ao diretório externo indicado.' })).status).toBe(200);
    const parent = await makeTask('marina', 'sofia', project.id, { title: 'Validar imagens', phase: 'test' });
    await makeTask('sofia', 'julia', project.id, { title: 'Criar SVG', phase: 'design', parentId: parent.id });
    const response = (await rawRequest(port, { path: '/api/software-house' })).json<{ agentStatuses: { agentId: string; state: string; waitingReason?: string }[] }>();
    const lucas = response.agentStatuses.find((item) => item.agentId === 'lucas');
    expect(lucas?.state).toBe('blocked');
    expect(lucas?.waitingReason).toContain('Sem acesso ao diretório externo');
    const sofia = response.agentStatuses.find((item) => item.agentId === 'sofia');
    expect(sofia?.state).toBe('waiting');
    expect(sofia?.waitingReason).toBeTruthy();
    expect(sofia?.waitingReason).not.toBe('software-house.permission');
  });

  it('creates a persistent session for every one of the 23 employees on the tick', async () => {
    await service.tick();
    expect(sessions.size).toBe(SH_AGENTS.length);
    expect([...sessions.keys()].sort()).toEqual(SH_AGENTS.map((agent) => agent.id).sort());
    expect(sessions.get('alex')?.hidden).toBe(false);
    expect(sessions.get('marina')?.hidden).toBe(true);
  });

  it('preserves a pending permission waiting state when mirroring the task board', async () => {
    await service.tick();
    const lucas = sessions.get('lucas')!;
    engine.ingest({ provider: 'opencode', kind: 'session.start', sessionId: lucas.id, ts: 1 });
    engine.patchManaged(lucas.id, { managed: true, state: 'waiting', stateReason: 'notification.permission_prompt' });
    await service.tick();
    expect(engine.getAgent(`opencode:${lucas.id}`)?.state).toBe('waiting');
  });

  it('mirrors an agent working in the OpenCode session even when it has no Software House task', async () => {
    await service.tick();
    const alex = sessions.get('alex')!;
    engine.ingest({ provider: 'opencode', kind: 'session.start', sessionId: alex.id, ts: 1 });
    engine.patchManaged(alex.id, { managed: true, state: 'working', stateReason: 'tool.start' });
    const before = (await rawRequest(port, { path: '/api/software-house' })).json<{ agentStatuses: { agentId: string; state: string; workplace?: string }[] }>().agentStatuses;
    expect(before.find((item) => item.agentId === 'alex')?.state).toBe('working');
    expect(before.find((item) => item.agentId === 'alex')?.workplace).toBe('office');
    for (const id of ['marina', 'rafael', 'sofia', 'bruno']) expect(before.find((item) => item.agentId === id)?.workplace, id).toBe('home');
    await service.tick();
    expect(engine.getAgent(`opencode:${alex.id}`)?.state).toBe('working');
  });

  it('hands off a manager turn with open children and frees the queue', async () => {
    const project = await makeProject();
    const managerTask = await makeTask('alex', 'marina', project.id, { title: 'Coordenar entrega', phase: 'scope' });
    await mcp('update_task', { agent: 'marina', taskId: managerTask.id, status: 'in_progress' });
    const child = await makeTask('marina', 'rafael', project.id, { title: 'Implementar site', parentId: managerTask.id });
    sessions.set('marina', { id: 'ses_manager', project: 'software-house', title: 'Marina — Gerente de Projetos', createdAt: 1, agent: 'marina', employee: true, hidden: true });
    statuses.set('marina', 'busy');
    (service as unknown as { options: { managerHandoffMs?: number } }).options.managerHandoffMs = 1;
    await new Promise((resolve) => setTimeout(resolve, 10));
    await service.tick();
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: { id: string; status: string }[]; events: { type: string; taskId?: string }[] } }>().state;
    expect(state.tasks.find((task) => task.id === managerTask.id)?.status).toBe('waiting');
    expect(state.events.some((event) => event.type === 'task.handoff' && event.taskId === managerTask.id)).toBe(true);
    expect(state.tasks.find((task) => task.id === child.id)?.status).toBe('in_progress');
    expect(prompts.some((prompt) => prompt.text.includes(String(child.id)))).toBe(true);
  });

  it('inherits the parent publication approval and promotes the child deploy task', async () => {
    const project = await makeProject();
    const parent = await makeTask('marina', 'bruno', project.id, { phase: 'deploy', title: 'Deploy do serviço' });
    const parentState = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: TaskLike[] } }>().state;
    const parentApproval = parentState.tasks.find((item) => item.id === parent.id)?.approvalId || '';
    expect(parentApproval).toBeTruthy();
    expect((await owner('approvals/' + parentApproval, { decision: 'approved' })).status).toBe(200);
    const child = await makeTask('bruno', 'felipe', project.id, { phase: 'deploy', title: 'Dockerfiles', parentId: parent.id });
    const before = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: TaskLike[] } }>().state;
    const childTask = before.tasks.find((item) => item.id === child.id)!;
    expect(childTask.approvalId).toBe(parentApproval);
    expect(childTask.status).toBe('waiting');
    await service.tick();
    const after = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: TaskLike[] } }>().state;
    expect(['ready', 'in_progress']).toContain(after.tasks.find((item) => item.id === child.id)?.status);
  });

  it('routes a lead deploy task to the DevOps child and cancels a duplicate attempt', async () => {
    const project = await makeProject();
    const internal = (service as unknown as { state: { projects: (Record<string, unknown> & { id: string })[] } }).state;
    internal.projects.find((item) => item.id === project.id)!.url = 'https://test.slax.test';
    const root = await makeTask('alex', 'marina', project.id, { phase: 'backlog', title: 'Coordenação do jogo' });
    const first = await makeTask('marina', 'bruno', project.id, { phase: 'deploy', title: 'Deploy: Publicar jogo', parentId: root.id });
    const second = await makeTask('marina', 'bruno', project.id, { phase: 'deploy', title: 'Deploy: Publicar jogo (nova tentativa)', parentId: root.id });
    await service.tick();
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: (TaskLike & { parentId?: string; phase?: string; assigneeId?: string; approvalId?: string })[] } }>().state;
    expect(state.tasks.find((item) => item.id === first.id)?.status).toBe('cancelled');
    const parent = state.tasks.find((item) => item.id === second.id)!;
    expect(parent.status).toBe('waiting');
    const child = state.tasks.find((item) => item.parentId === parent.id && item.assigneeId === 'felipe');
    expect(child?.phase).toBe('deploy');
    expect(child?.approvalId).toBe(parent.approvalId);
  });

  it('infers the project URL from the brief and routes deploy even without the url field', async () => {
    const project = await makeProject();
    const deploy = await makeTask('marina', 'bruno', project.id, { phase: 'deploy', title: 'Deploy: Publicar em https://test.slax.test' });
    await service.tick();
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { projects: { id: string; url?: string }[]; tasks: (TaskLike & { parentId?: string; assigneeId?: string })[] } }>().state;
    expect(state.projects.find((item) => item.id === project.id)?.url).toBe('https://test.slax.test');
    expect(state.tasks.some((item) => item.parentId === deploy.id && item.assigneeId === 'felipe')).toBe(true);
  });

  it('lets the QA lead own the test task and create specialist children', async () => {
    const project = await makeProject();
    const internal = (service as unknown as { state: { projects: (Record<string, unknown> & { id: string })[]; tasks: (TaskLike & { id: string; parentId?: string; assigneeId?: string })[] } }).state;
    internal.projects.find((item) => item.id === project.id)!.url = 'https://test.slax.test';
    const task = await makeTask('marina', 'bruno', project.id, { phase: 'test', title: 'QA do jogo' });
    await service.tick();
    const parent = internal.tasks.find((item) => item.id === task.id)!;
    expect(['ready', 'in_progress']).toContain(parent.status);
    expect(internal.tasks.some((item) => item.parentId === parent.id && item.assigneeId === 'thiago')).toBe(false);
    expect((await mcp('create_task', { agent: 'bruno', projectId: project.id, title: 'QA filho', phase: 'test', assigneeId: 'thiago', parentId: parent.id })).status).toBe(200);
    await service.tick();
    expect(internal.tasks.some((item) => item.parentId === parent.id && item.assigneeId === 'thiago')).toBe(true);
    expect(['in_progress', 'waiting']).toContain(internal.tasks.find((item) => item.id === parent.id)?.status);
  });

  it('does not recreate the postdeploy child after it is completed', async () => {
    const project = await makeProject();
    const internal = (service as unknown as { state: { projects: (Record<string, unknown> & { id: string })[]; tasks: (TaskLike & { id: string; parentId?: string; assigneeId?: string; status: string; phase?: string; projectId?: string; acceptance?: unknown[]; dependencies?: string[]; createdAt?: number; updatedAt?: number })[] } }).state;
    internal.projects.find((item) => item.id === project.id)!.url = 'https://test.slax.test';
    internal.tasks.push({ ...(internal.tasks[0] || {}), id: 'tsk_deploy_done', projectId: project.id, title: 'Deploy concluído', phase: 'deploy', assigneeId: 'felipe', status: 'done', acceptance: [], dependencies: [], createdAt: 1, updatedAt: 1 });
    const task = await makeTask('marina', 'bruno', project.id, { phase: 'postdeploy', title: 'Pós-deploy do jogo' });
    await service.tick();
    const first = internal.tasks.find((item) => item.parentId === task.id && item.assigneeId === 'renata');
    expect(first).toBeTruthy();
    first!.status = 'done';
    await service.tick();
    expect(internal.tasks.filter((item) => item.parentId === task.id && item.assigneeId === 'renata')).toHaveLength(1);
  });

  it('lets a lead create a deploy child after the parent approval was auto-approved', async () => {
    await owner('settings', { autoDeploy: true });
    const project = await makeProject();
    const parent = await makeTask('marina', 'bruno', project.id, { phase: 'deploy', title: 'Deploy automático' });
    const child = await mcp('create_task', { agent: 'bruno', projectId: project.id, title: 'Deploy filho', phase: 'deploy', assigneeId: 'felipe', parentId: parent.id });
    expect(child.status).toBe(200);
  });

  it('escalates a DNS/vhost blocker as an owner decision in Avisos', async () => {
    const project = await makeProject();
    const task = await makeTask('bruno', 'felipe', project.id, { phase: 'deploy', title: 'Publicar com DNS' });
    await mcp('update_task', { agent: 'felipe', taskId: task.id, status: 'blocked', blockedReason: 'DNS test.slax.test não resolve; vhost/SSL ausente' });
    await service.tick();
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { approvals: { status: string; action: string; requestedBy: string }[] } }>().state;
    const approval = state.approvals.find((item) => item.status === 'pending' && item.action.startsWith('Ação do proprietário:'));
    expect(approval).toBeTruthy();
    expect(approval?.requestedBy).toBe('alex');
  });

  it('does not run post-deploy validation before the deploy and routes the deploy to Felipe', async () => {
    const project = await makeProject();
    const internal = (service as unknown as { state: { projects: (Record<string, unknown> & { id: string })[] } }).state;
    internal.projects.find((item) => item.id === project.id)!.url = 'https://test.slax.test';
    const post = await makeTask('marina', 'bruno', project.id, { phase: 'postdeploy', title: 'Publicar e validar' });
    const early = await makeTask('bruno', 'renata', project.id, { phase: 'postdeploy', title: 'Validar pós-deploy', parentId: post.id });
    await service.tick();
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: (TaskLike & { id: string; parentId?: string; phase?: string; assigneeId?: string })[] } }>().state;
    expect(state.tasks.find((item) => item.id === early.id)?.status).toBe('cancelled');
    expect(state.tasks.some((item) => item.parentId === post.id && item.phase === 'deploy' && item.assigneeId === 'felipe')).toBe(true);
  });

  it('lets only Alex record the owner decision and audits it as owner', async () => {
    const project = await makeProject();
    const task = await makeTask('marina', 'bruno', project.id, { title: 'Publicar serviço' });
    const approval = (await mcp('request_approval', { agent: 'marina', action: 'Publicar', reason: 'Publicação autorizada', projectId: project.id, taskId: task.id })).result as { id: string };
    expect((await mcp('decide_approval', { agent: 'marina', approvalId: approval.id, decision: 'approved', ownerConfirmation: 'aprovado' })).status).toBe(403);
    expect((await mcp('decide_approval', { agent: 'alex', approvalId: approval.id, decision: 'approved', ownerConfirmation: 'aprovado no chat' })).status).toBe(200);
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { approvals: { id: string; status: string; decidedBy?: string }[] } }>().state;
    const decided = state.approvals.find((item) => item.id === approval.id);
    expect(decided?.status).toBe('approved');
    expect(decided?.decidedBy).toBe('owner');
  });

  it('escalates a review to the reviewer manager after three failed nudges', async () => {
    const project = await makeProject();
    const task = await makeTask('rafael', 'lucas', project.id, { phase: 'test', title: 'Front-end para revisão' });
    expect((await mcp('update_task', { agent: 'lucas', taskId: task.id, status: 'in_progress' })).status).toBe(200);
    expect((await mcp('complete_task', { agent: 'lucas', taskId: task.id, summary: 'Pronto.', evidence: { files: ['index.html'] } })).status).toBe(200);
    const internal = (service as unknown as { state: { tasks: TaskLike[] } }).state.tasks.find((item) => item.id === task.id)!;
    internal.reviewNudges = 3; internal.lastError = 'Aguardando validação do gestor após três avisos.';
    await service.tick();
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: TaskLike[]; events: { type: string }[] } }>().state;
    expect(state.tasks.find((item) => item.id === task.id)?.reviewerId).toBe('marina');
    expect(state.events.some((event) => event.type === 'task.review_escalated')).toBe(true);
  });

  it('interrupts a stuck reviewer turn and re-sends the validation prompt', async () => {
    const project = await makeProject();
    const task = await makeTask('marina', 'bruno', project.id, { phase: 'test', title: 'Teste para revisão' });
    expect((await mcp('update_task', { agent: 'bruno', taskId: task.id, status: 'in_progress' })).status).toBe(200);
    expect((await mcp('complete_task', { agent: 'bruno', taskId: task.id, summary: 'Teste feito.', evidence: { tests: [{ command: 'test', result: 'passed', summary: 'ok' }] } })).status).toBe(200);
    statuses.set('marina', 'busy');
    (service as unknown as { options: { managerHandoffMs?: number } }).options.managerHandoffMs = 1;
    await new Promise((resolve) => setTimeout(resolve, 10));
    await service.tick();
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { events: { type: string }[] } }>().state;
    expect(state.events.some((event) => event.type === 'task.review_handoff')).toBe(true);
    expect(statuses.get('marina')).toBe('idle');
  });

  it('does not abort a reviewer that is actively finishing a review turn', async () => {
    const project = await makeProject();
    const task = await makeTask('marina', 'bruno', project.id, { phase: 'test', title: 'Teste para revisão ativa' });
    await mcp('update_task', { agent: 'bruno', taskId: task.id, status: 'in_progress' });
    await mcp('complete_task', { agent: 'bruno', taskId: task.id, summary: 'Teste feito.', evidence: { tests: [{ command: 'test', result: 'passed', summary: 'ok' }] } });
    statuses.set('marina', 'busy');
    (service as unknown as { reviewPromptAt: Map<string, number> }).reviewPromptAt.set('marina', Date.now());
    (service as unknown as { options: { managerHandoffMs?: number } }).options.managerHandoffMs = 1;
    await new Promise((resolve) => setTimeout(resolve, 10));
    await service.tick();
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { events: { type: string }[] } }>().state;
    expect(state.events.some((event) => event.type === 'task.review_handoff')).toBe(false);
    expect(statuses.get('marina')).toBe('busy');
  });

  it('stops nudging the top reviewer and opens an owner decision after three nudges', async () => {
    const project = await makeProject();
    const task = await makeTask('alex', 'marina', project.id, { phase: 'test', title: 'Revisão no topo' });
    await mcp('update_task', { agent: 'marina', taskId: task.id, status: 'in_progress' });
    await mcp('complete_task', { agent: 'marina', taskId: task.id, summary: 'Pronto.', evidence: { files: ['index.html'] } });
    const internal = (service as unknown as { state: { tasks: (TaskLike & { ownerReviewApprovalId?: string })[] } }).state.tasks.find((item) => item.id === task.id)!;
    internal.reviewNudges = 3; internal.reviewNudgeAt = Date.now() - 10_000; internal.lastError = 'Aguardando validação do gestor após três avisos.';
    (service as unknown as { options: { reviewTurnMs?: number } }).options.reviewTurnMs = 1;
    await service.tick();
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { events: { type: string }[]; approvals: { taskId?: string; status: string; requestedBy: string; action: string }[] } }>().state;
    expect(state.events.some((event) => event.type === 'task.owner_review_needed')).toBe(true);
    expect(state.events.some((event) => event.type === 'task.review_nudge')).toBe(false);
    expect(internal.ownerReviewApprovalId).toBeTruthy();
    expect(state.approvals.some((approval) => approval.taskId === task.id && approval.status === 'pending' && approval.requestedBy === 'alex')).toBe(true);
  });

  it('aborts a stale busy employee session so a ready task can be dispatched', async () => {
    const project = await makeProject();
    const task = await makeTask('marina', 'bruno', project.id, { phase: 'test', title: 'QA com sessão presa' });
    const workbench = fakeWorkbench as unknown as { ensureEmployeeSession: (agentId: string) => Promise<WorkSession> };
    await workbench.ensureEmployeeSession('bruno');
    statuses.set('bruno', 'busy');
    (service as unknown as { options: { staleBusyMs?: number } }).options.staleBusyMs = 0;
    prompts = [];
    await service.tick();
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: { id: string; status: string }[]; events: { type: string }[] } }>().state;
    expect(state.events.some((event) => event.type === 'task.stale_session_aborted')).toBe(true);
    expect(state.tasks.find((item) => item.id === task.id)?.status).toBe('in_progress');
    expect(prompts.some((prompt) => prompt.text.includes('QA com sessão presa'))).toBe(true);
  });

  it('applies the owner approval to the review task instead of leaving it parked', async () => {
    const project = await makeProject();
    const task = await makeTask('alex', 'marina', project.id, { phase: 'test', title: 'Revisão que o proprietário aprova' });
    await mcp('update_task', { agent: 'marina', taskId: task.id, status: 'in_progress' });
    await mcp('complete_task', { agent: 'marina', taskId: task.id, summary: 'Pronto.', evidence: { files: ['index.html'] } });
    const internal = (service as unknown as { state: { tasks: (TaskLike & { ownerReviewApprovalId?: string })[]; approvals: { id: string }[] } }).state;
    const current = internal.tasks.find((item) => item.id === task.id)!;
    const approval = { id: 'apr_owner', taskId: task.id, action: 'Validar entrega revisada', reason: 'Decisão do proprietário.', requestedBy: 'alex', status: 'pending', at: Date.now() };
    internal.approvals.push(approval as never);
    current.ownerReviewApprovalId = approval.id;
    current.reviewNudges = 3;
    expect((await owner('approvals/apr_owner', { decision: 'approved', note: 'Validado' })).status).toBe(200);
    await service.tick();
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: { id: string; status: string; ownerReviewApprovalId?: string }[]; events: { type: string }[] } }>().state;
    const after = state.tasks.find((item) => item.id === task.id)!;
    expect(after.status).toBe('done');
    expect(after.ownerReviewApprovalId).toBeUndefined();
    expect(state.events.some((event) => event.type === 'task.approved')).toBe(true);
  });

  it('does not abort the reviewer after the review moved to the owner', async () => {
    const project = await makeProject();
    const task = await makeTask('alex', 'marina', project.id, { phase: 'test', title: 'Revisão que vai ao proprietário' });
    await mcp('update_task', { agent: 'marina', taskId: task.id, status: 'in_progress' });
    await mcp('complete_task', { agent: 'marina', taskId: task.id, summary: 'Pronto.', evidence: { files: ['index.html'] } });
    const internal = (service as unknown as { state: { tasks: (TaskLike & { ownerReviewApprovalId?: string })[] } }).state.tasks.find((item) => item.id === task.id)!;
    internal.ownerReviewApprovalId = 'apr_owner';
    internal.reviewNudges = 3; internal.reviewNudgeAt = Date.now() - 600_000; internal.lastError = 'Revisão do topo não concluída; decisão do proprietário pendente.';
    statuses.set('alex', 'busy');
    (service as unknown as { options: { reviewTurnMs?: number; managerHandoffMs?: number } }).options.reviewTurnMs = 1;
    (service as unknown as { options: { reviewTurnMs?: number; managerHandoffMs?: number } }).options.managerHandoffMs = 1;
    await service.tick();
    expect(statuses.get('alex')).toBe('busy');
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { events: { type: string }[] } }>().state;
    expect(state.events.some((event) => event.type === 'task.review_handoff')).toBe(false);
  });

  it('records the progress reported by the agent and completes the task at 100', async () => {
    const project = await makeProject();
    const task = await makeTask('marina', 'bruno', project.id, { phase: 'test', title: 'QA com progresso informado' });
    expect((await mcp('update_task', { agent: 'bruno', taskId: task.id, progress: 60, checkpoint: 'Build validado; testes em andamento.' })).status).toBe(200);
    let state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: TaskLike[] } }>().state;
    expect(state.tasks.find((item) => item.id === task.id)?.progress).toBe(60);
    await service.tick();
    await mcp('update_task', { agent: 'bruno', taskId: task.id, status: 'in_progress' });
    await mcp('complete_task', { agent: 'bruno', taskId: task.id, summary: 'QA concluído.', evidence: { tests: [{ result: 'passed', summary: 'Suíte passou' }] } });
    state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: TaskLike[] } }>().state;
    expect(state.tasks.find((item) => item.id === task.id)?.progress).toBe(100);
  });

  it('lets the owner conclude the project, cancelling open tasks and recording the pending QA', async () => {
    const project = await makeProject();
    const qa = await makeTask('marina', 'bruno', project.id, { phase: 'test', title: 'QA amplo do proprietário' });
    const response = await owner(`projects/${project.id}/deliver`, {});
    expect(response.status).toBe(200);
    const body = response.json<{ status: string; delivery?: { deployStatus: string; pending: string[] } }>();
    expect(body.status).toBe('completed');
    expect(body.delivery?.pending.some((item) => item.includes('QA amplo do proprietário'))).toBe(true);
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: TaskLike[]; events: { type: string }[] } }>().state;
    expect(state.tasks.find((item) => item.id === qa.id)?.status).toBe('cancelled');
    expect(state.events.some((event) => event.type === 'project.delivery')).toBe(true);
  });

  it('does not mark a project published when the URL serves an older build', async () => {
    const project = await makeProject();
    const internal = (service as unknown as { state: { projects: (Record<string, unknown> & { id: string; path: string; url?: string })[] } }).state.projects.find((item) => item.id === project.id)!;
    fs.mkdirSync(path.join(internal.path, 'dist'), { recursive: true });
    fs.writeFileSync(path.join(internal.path, 'dist', 'index.html'), '<script src="/assets/new-build-only.js"></script>', 'utf8');
    internal.url = `http://127.0.0.1:${port}/api/software-house`;
    const response = await owner(`projects/${project.id}/deliver`, {});
    const body = response.json<{ delivery?: { deployStatus: string } }>();
    expect(body.delivery?.deployStatus).not.toBe('published');
  });

  it('auto-creates the deploy task and finalizes a web project when the published build matches', async () => {
    const project = await makeProject();
    const internal = (service as unknown as { state: { projects: (Record<string, unknown> & { id: string; path: string; url?: string })[]; tasks: (TaskLike & { phase?: string; requiresApproval?: boolean })[] } }).state;
    const projectState = internal.projects.find((item) => item.id === project.id)!;
    projectState.url = 'https://coffee.test/';
    fs.mkdirSync(path.join(projectState.path, 'dist'), { recursive: true });
    const index = '<!doctype html><script src="/assets/new-build.js"></script>';
    fs.writeFileSync(path.join(projectState.path, 'dist', 'index.html'), index, 'utf8');
    await owner('settings', { autoDeploy: true });
    const task = await makeTask('alex', 'marina', project.id, { phase: 'build', title: 'Site web do projeto' });
    await mcp('update_task', { agent: 'marina', taskId: task.id, status: 'in_progress' });
    await mcp('complete_task', { agent: 'marina', taskId: task.id, summary: 'Site concluído.', evidence: { files: ['dist/index.html'] } });
    await mcp('approve_task', { agent: 'alex', taskId: task.id, decision: 'approve', note: 'Site aprovado.' });
    const realFetch = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL, init?: RequestInit) => String(input).startsWith('https://coffee.test') ? new Response(index, { status: 200, headers: { 'content-type': 'text/html' } }) : realFetch(String(input), init)));
    try {
      await service.tick();
      const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: (TaskLike & { id: string; title: string; phase?: string; status: string; assigneeId?: string })[] } }>().state;
      const deploy = state.tasks.find((item) => item.phase === 'deploy' && item.title.startsWith('Publicar:'));
      expect(deploy?.assigneeId).toBe('felipe');
      await mcp('update_task', { agent: 'felipe', taskId: deploy!.id, status: 'in_progress' });
      await mcp('complete_task', { agent: 'felipe', taskId: deploy!.id, summary: 'Build novo publicado.', evidence: { urls: ['https://coffee.test/'] } });
      await mcp('approve_task', { agent: 'bruno', taskId: deploy!.id, decision: 'approve', note: 'Build verificado.' });
      await service.tick();
      const afterState = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { projects: { id: string; status: string; delivery?: { deployStatus: string } }[] } }>().state;
      const after = afterState.projects.find((item) => item.id === project.id)!;
      expect(after.status).toBe('completed');
      expect(after.delivery?.deployStatus).toBe('published');
    } finally { vi.unstubAllGlobals(); }
  });

  it('auto-closes a web project when an earlier deploy was cancelled but a later deploy is done', async () => {
    const project = await makeProject();
    const internal = (service as unknown as { state: { projects: (Record<string, unknown> & { id: string; url?: string })[]; tasks: (TaskLike & { id: string; projectId?: string; phase?: string; status: string; title?: string })[] } }).state;
    const projectState = internal.projects.find((item) => item.id === project.id)!;
    projectState.url = 'https://coffee.test/';
    for (const task of internal.tasks.filter((item) => item.projectId === project.id)) task.status = 'cancelled';
    internal.tasks.push({ ...internal.tasks[0], id: 'tsk_cancelled_deploy', projectId: project.id, phase: 'deploy', status: 'cancelled', title: 'Publicar (tentativa cancelada)' });
    internal.tasks.push({ ...internal.tasks[0], id: 'tsk_done_deploy', projectId: project.id, phase: 'deploy', status: 'done', title: 'Publicar (concluída)' });
    const original = (service as unknown as { buildDelivery: (project: unknown) => Promise<{ deployStatus: string }> }).buildDelivery;
    (service as unknown as { buildDelivery: (project: unknown) => Promise<{ deployStatus: string }> }).buildDelivery = async () => ({ deployStatus: 'published' });
    try {
      await (service as unknown as { ensureWebPipeline: () => Promise<void> }).ensureWebPipeline();
      expect(internal.projects.find((item) => item.id === project.id)?.status).toBe('completed');
    } finally {
      (service as unknown as { buildDelivery: (project: unknown) => Promise<{ deployStatus: string }> }).buildDelivery = original;
    }
  });

  it('lets the owner retry a blocked task with one extra attempt and clears the block', async () => {
    const project = await makeProject();
    const task = await makeTask('marina', 'bruno', project.id, { phase: 'test', title: 'QA bloqueado para retomar' });
    const internal = (service as unknown as { state: { tasks: (TaskLike & { blockedReason?: string; lastError?: string })[] } }).state.tasks.find((item) => item.id === task.id)!;
    internal.status = 'blocked'; internal.attempt = 2; internal.maxAttempts = 2; internal.blockedReason = 'Tempo limite da tarefa excedido.'; internal.lastError = 'Tempo limite da tarefa excedido.';
    expect((await owner(`tasks/${task.id}/retry`, {})).status).toBe(200);
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: (TaskLike & { blockedReason?: string })[]; events: { type: string }[] } }>().state;
    const after = state.tasks.find((item) => item.id === task.id)!;
    expect(after.status).toBe('ready');
    expect(after.maxAttempts).toBe(3);
    expect(after.blockedReason).toBeUndefined();
    expect(state.events.some((event) => event.type === 'task.owner_retry')).toBe(true);
  });

  it('retries a blocked task using the owner configured attempt limit when it is higher', async () => {
    const project = await makeProject();
    const task = await makeTask('marina', 'bruno', project.id, { phase: 'test', title: 'QA com limite ampliado' });
    const internal = (service as unknown as { state: { tasks: (TaskLike & { blockedReason?: string })[] } }).state.tasks.find((item) => item.id === task.id)!;
    internal.status = 'blocked'; internal.attempt = 2; internal.maxAttempts = 2; internal.blockedReason = 'Tempo limite da tarefa excedido.';
    expect((await owner('settings', { maxAttempts: 5 })).status).toBe(200);
    expect((await owner(`tasks/${task.id}/retry`, {})).status).toBe(200);
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: TaskLike[] } }>().state;
    expect(state.tasks.find((item) => item.id === task.id)?.maxAttempts).toBe(5);
  });

  it('lets the owner archive a completed project while preserving its delivery', async () => {
    const project = await makeProject();
    expect((await owner(`projects/${project.id}/archive`, {})).status).toBe(409);
    expect((await owner(`projects/${project.id}/deliver`, {})).status).toBe(200);
    const archived = await owner(`projects/${project.id}/archive`, {});
    expect(archived.status).toBe(200);
    const body = archived.json<{ status: string; delivery?: unknown }>();
    expect(body.status).toBe('archived');
    expect(body.delivery).toBeTruthy();
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { projects: { id: string; status: string }[]; events: { type: string }[] } }>().state;
    expect(state.events.some((event) => event.type === 'project.archived')).toBe(true);
  });

  it('does not let an unrelated waiting task block a ready task for the same specialist', async () => {
    const project = await makeProject();
    const deploy = await makeTask('marina', 'bruno', project.id, { phase: 'deploy', title: 'Deploy aguardando aprovação' });
    const ready = await makeTask('marina', 'bruno', project.id, { phase: 'test', title: 'Teste independente' });
    const before = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: { id: string; status: string }[] } }>().state.tasks;
    expect(before.find((task) => task.id === deploy.id)?.status).toBe('waiting');
    await service.tick();
    expect(prompts.some((prompt) => prompt.text.includes(String(ready.id)))).toBe(true);
    expect(prompts.some((prompt) => prompt.text.includes(String(deploy.id)))).toBe(false);
  });

  it('keeps idle agents at home and moves a working agent into the office', async () => {
    await service.tick();
    let state = (await rawRequest(port, { path: '/api/software-house' })).json<{ agentStatuses: { agentId: string; workplace?: string }[] }>();
    expect(state.agentStatuses.filter((item) => item.workplace === 'office')).toHaveLength(0);
    const lucasSession = sessions.get('lucas')!;
    engine.patchManaged(lucasSession.id, { managed: true, state: 'working' });
    await service.tick();
    state = (await rawRequest(port, { path: '/api/software-house' })).json<{ agentStatuses: { agentId: string; workplace?: string }[] }>();
    expect(state.agentStatuses.find((item) => item.agentId === 'lucas')?.workplace).toBe('office');
    for (const id of ['alex', 'marina', 'rafael', 'sofia', 'bruno']) expect(state.agentStatuses.find((item) => item.agentId === id)?.workplace, id).toBe('home');
  });

  it('caps desks at 10 and sends working overflow agents home', async () => {
    const project = await makeProject();
    const internal = (service as unknown as { state: { tasks: (TaskLike & { phase?: string; assigneeId?: string; projectId?: string; description?: string; acceptance?: unknown[]; dependencies?: string[]; createdAt?: number; updatedAt?: number })[] } }).state;
    const ids = SH_AGENTS.slice(0, 11).map((agent) => agent.id);
    for (const [index, id] of ids.entries()) internal.tasks.push({ ...(internal.tasks[0] || {}), id: `tsk_working_${index}`, projectId: project.id, title: 'Trabalho ativo', description: '', phase: 'build', assigneeId: id, status: 'in_progress', acceptance: [], dependencies: [], createdAt: 1, updatedAt: 1 });
    await service.tick();
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ agentStatuses: { agentId: string; workplace?: string }[] }>();
    const working = state.agentStatuses.filter((item) => ids.includes(item.agentId));
    expect(working.filter((item) => item.workplace === 'office')).toHaveLength(10);
    expect(working.filter((item) => item.workplace === 'home')).toHaveLength(1);
  });

  it('allows at most two idle lounge visitors and protects working agents from going home', async () => {
    await service.tick();
    expect((await mcp('set_workplace', { agent: 'lucas', workplace: 'office' })).status).toBe(200);
    expect((await mcp('set_workplace', { agent: 'beatriz', workplace: 'office' })).status).toBe(200);
    expect((await mcp('set_workplace', { agent: 'clara', workplace: 'office' })).status).toBe(409);
    let state = (await rawRequest(port, { path: '/api/software-house' })).json<{ agentStatuses: { agentId: string; workplace?: string }[] }>();
    expect(state.agentStatuses.find((item) => item.agentId === 'lucas')?.workplace).toBe('office');
    expect(state.agentStatuses.find((item) => item.agentId === 'beatriz')?.workplace).toBe('office');
    expect(state.agentStatuses.find((item) => item.agentId === 'clara')?.workplace).toBe('home');
    expect((await mcp('set_workplace', { agent: 'alex', workplace: 'office' })).status).toBe(409);
    const lucasSession = sessions.get('lucas')!;
    engine.patchManaged(lucasSession.id, { managed: true, state: 'working' });
    await service.tick();
    expect((await mcp('set_workplace', { agent: 'lucas', workplace: 'home' })).status).toBe(409);
    state = (await rawRequest(port, { path: '/api/software-house' })).json<{ agentStatuses: { agentId: string; workplace?: string }[] }>();
    expect(state.agentStatuses.find((item) => item.agentId === 'lucas')?.workplace).toBe('office');
  });

  it('prevents duplicate open tasks with the same project, parent, assignee, phase and title', async () => {
    const project = await makeProject();
    const first = await makeTask('alex', 'marina', project.id, { title: 'Entrega única', phase: 'scope' });
    const second = await makeTask('alex', 'marina', project.id, { title: 'Entrega única', phase: 'scope' });
    expect(second.id).toBe(first.id);
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: TaskLike[] } }>().state;
    expect(state.tasks.filter((task) => task.title === 'Entrega única')).toHaveLength(1);
  });

  it('retries with exponential backoff, keeps a checkpoint and resumes from it after restart', async () => {
    await owner('settings', { maxAttempts: 3 });
    const project = await makeProject();
    const task = await makeTask('alex', 'marina', project.id, { title: 'Execução longa', phase: 'build' });
    await service.tick();
    expect((await mcp('update_task', { agent: 'marina', taskId: task.id, checkpoint: 'Etapa 1 concluída; etapa 2 pendente.' })).status).toBe(200);
    idle('marina');
    await service.tick();
    let state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: TaskLike[] } }>().state;
    let current = state.tasks.find((item) => item.id === task.id)!;
    expect(current.status).toBe('ready');
    expect(current.checkpoint).toContain('Etapa 1');
    expect((current.retryAt || 0) - Date.now()).toBeGreaterThan(25_000);
    const firstDelay = (current.retryAt || 0) - Date.now();
    expect(firstDelay).toBeLessThan(35_000);

    const reloaded = new SoftwareHouse({ workbench: fakeWorkbench, engine, token: CHAT, mcpToken: MCP, file: path.join(root, 'state.json'), tickMs: 0, loungeVisits: false });
    try {
      await reloaded.tick();
      current = (reloaded as unknown as { state: { tasks: TaskLike[] } }).state.tasks.find((item) => item.id === task.id)!;
      expect(current.status).toBe('ready');
      expect(current.checkpoint).toContain('Etapa 1');
    } finally { reloaded.close(); }

    (service as unknown as { state: { tasks: TaskLike[] } }).state.tasks.find((item) => item.id === task.id)!.retryAt = 0;
    idle('marina');
    await service.tick();
    expect(prompts.some((prompt) => prompt.text.includes('Etapa 1 concluída'))).toBe(true);
    idle('marina');
    await service.tick();
    state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: TaskLike[] } }>().state;
    current = state.tasks.find((item) => item.id === task.id)!;
    expect(current.status).toBe('ready');
    expect((current.retryAt || 0) - Date.now()).toBeGreaterThan(50_000);
  });

  it('redistributes a ready task when its assignee is unavailable', async () => {
    await service.tick();
    const project = await makeProject();
    const task = await makeTask('rafael', 'lucas', project.id, { title: 'Trabalho reatribuível', phase: 'build' });
    engine.patchManaged(sessions.get('lucas')!.id, { state: 'error' });
    await service.tick();
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: TaskLike[]; events: { type: string }[] } }>().state;
    expect(state.tasks.find((item) => item.id === task.id)?.assigneeId).toBe('victor');
    expect(state.events.some((event) => event.type === 'task.reassigned')).toBe(true);
  });

  it('dispatches urgent work first and reduces concurrency while the provider is unstable', async () => {
    const project = await makeProject();
    const normal = await makeTask('alex', 'marina', project.id, { title: 'Normal', phase: 'scope', priority: 'normal' });
    const urgent = await makeTask('marina', 'rafael', project.id, { title: 'Urgente', phase: 'build', priority: 'urgent' });
    await service.tick();
    expect(prompts[0]?.text).toContain(urgent.id);
    expect(prompts[0]?.text).not.toContain(normal.id);

    idle('marina'); idle('rafael');
    const failedA = await makeTask('rafael', 'lucas', project.id, { title: 'Falha A', phase: 'build' });
    const failedB = await makeTask('rafael', 'gabriel', project.id, { title: 'Falha B', phase: 'build' });
    const internal = (service as unknown as { state: { tasks: TaskLike[] } }).state.tasks;
    for (const failed of [failedA, failedB]) {
      const task = internal.find((item) => item.id === failed.id)!;
      const extra = task as unknown as { status: string; lastError?: string; updatedAt: number };
      extra.status = 'done'; extra.lastError = 'Falha do provedor (provider_error).'; extra.updatedAt = Date.now();
    }
    const pending = [await makeTask('marina', 'sofia', project.id, { title: 'A', phase: 'build' }), await makeTask('marina', 'bruno', project.id, { title: 'B', phase: 'build' }), await makeTask('sofia', 'camila', project.id, { title: 'C', phase: 'build' })];
    prompts = [];
    await service.tick();
    expect(prompts).toHaveLength(1);
    expect(internal.filter((task) => task.status === 'in_progress').length).toBe(1);
    expect(pending.every((task) => internal.some((item) => item.id === task.id))).toBe(true);
  });

  it('publishes a real delivery summary when the project is completed', async () => {
    const project = await makeProject();
    const task = await makeTask('alex', 'marina', project.id, { title: 'Entregar', phase: 'scope' });
    await service.tick();
    await mcp('complete_task', { agent: 'marina', taskId: task.id, summary: 'Entrega pronta e testada.', evidence: { tests: [{ summary: 'npm test', result: 'passed' }] } });
    idle('alex');
    await service.tick();
    await mcp('approve_task', { agent: 'alex', taskId: task.id, decision: 'approve' });
    expect((await mcp('update_project', { agent: 'alex', projectId: project.id, status: 'completed' })).status).toBe(200);
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { projects: { id: string; delivery?: { summary: string; agents: string[]; path: string; deployStatus: string; tests: unknown[] } }[] }; metrics: { running: number; inferenceQueue: number; retries: number; tokens: number } }>();
    const delivered = state.state.projects.find((item) => item.id === project.id)?.delivery;
    expect(delivered).toBeTruthy();
    expect(delivered?.summary).toContain('Entrega pronta');
    expect(delivered?.agents).toContain('Marina');
    expect(delivered?.path).toBeTruthy();
    expect(delivered?.deployStatus).toBe('not_deployed');
    expect(Array.isArray(delivered?.tests)).toBe(true);
    expect(state.metrics).toMatchObject({ running: 0, inferenceQueue: 0, retries: 0 });
  });

  it('shows which other-agent task an agent is waiting for, in both directions', async () => {
    const project = await makeProject();
    const parent = await makeTask('alex', 'marina', project.id, { title: 'Coordenar SVGs', phase: 'scope' });
    const design = await makeTask('marina', 'sofia', project.id, { title: 'Design dos SVGs', phase: 'design', parentId: parent.id });
    const child = await makeTask('sofia', 'beatriz', project.id, { title: 'Criar 27 SVGs', phase: 'design', parentId: design.id });
    await service.tick();
    const internal = (service as unknown as { state: { tasks: (TaskLike & { status: string; blockedReason?: string })[] } }).state.tasks;
    const stale = internal.find((task) => task.id === parent.id)!;
    stale.blockedReason = 'Gestor aguardando as tarefas-filhas.';
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ agentStatuses: ({ agentId: string } & TaskLike)[] }>();
    const marina = state.agentStatuses.find((agent) => agent.agentId === 'marina')!;
    const sofia = state.agentStatuses.find((agent) => agent.agentId === 'sofia')!;
    const beatriz = state.agentStatuses.find((agent) => agent.agentId === 'beatriz')!;
    expect(marina.waitingReason).toContain('Sofia');
    expect(marina.waitingReason).toContain('Design dos SVGs');
    expect(marina.waitingFor).toEqual(expect.arrayContaining([expect.objectContaining({ taskId: design.id, assigneeId: 'sofia', relation: 'child' })]));
    expect(sofia.waitingReason).toContain('Beatriz');
    expect(sofia.waitingFor).toEqual(expect.arrayContaining([expect.objectContaining({ taskId: child.id, assigneeId: 'beatriz', relation: 'child' })]));
    expect(beatriz.currentTask).toContain('Criar 27 SVGs');
    expect(beatriz.blocking).toEqual(expect.arrayContaining([expect.objectContaining({ taskId: child.id, waitingAgentId: 'sofia', parentTaskId: design.id })]));
    const agents = engine.snapshot().agents;
    const mariaEngine = agents.find((agent) => agent.waitingFor?.some((item) => item.assigneeName === 'Sofia'));
    const beatrizEngine = agents.find((agent) => agent.blocking?.some((item) => item.waitingAgentName === 'Sofia'));
    expect(mariaEngine?.waitingFor?.[0]?.assigneeName).toBe('Sofia');
    expect(mariaEngine?.stateReason).toContain('Design dos SVGs');
    expect(beatrizEngine?.currentTask).toContain('Criar 27 SVGs');
    expect(beatrizEngine?.blocking?.[0]?.waitingAgentName).toBe('Sofia');
  });

  it('cancels a blocked task superseded by an approved retry and lets the parent advance', async () => {
    const project = await makeProject();
    const parent = await makeTask('alex', 'marina', project.id, { title: 'Coordenar SVGs', phase: 'scope' });
    const design = await makeTask('marina', 'sofia', project.id, { title: 'Design dos SVGs', phase: 'design', parentId: parent.id });
    const child = await makeTask('sofia', 'beatriz', project.id, { title: 'Criar 27 SVGs', phase: 'design', parentId: design.id });
    await service.tick();
    const internal = (service as unknown as { state: { tasks: (TaskLike & { status: string; lastError?: string; attempt?: number; maxAttempts?: number; title: string })[] } }).state.tasks;
    const blocked = internal.find((task) => task.id === child.id)!;
    blocked.status = 'blocked'; blocked.lastError = 'Tempo limite da tarefa excedido.'; blocked.attempt = 2; blocked.maxAttempts = 2;
    const retry = await makeTask('sofia', 'beatriz', project.id, { title: 'Retry: Criar 27 SVGs', phase: 'design', parentId: design.id });
    const retryTask = internal.find((task) => task.id === retry.id)!;
    retryTask.status = 'done';
    idle('beatriz'); idle('sofia'); idle('marina');
    await service.tick();
    expect(blocked.status).toBe('cancelled');
    const parentNow = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: { id: string; status: string; blockedReason?: string }[] } }>().state.tasks.find((task) => task.id === parent.id);
    expect(parentNow?.status).not.toBe('blocked');
    expect((blocked as { blockedReason?: string }).blockedReason).toContain('Substituída');
  });

  it('accepts a cancellation reason and keeps it on the cancelled task', async () => {
    const project = await makeProject();
    const task = await makeTask('alex', 'marina', project.id, { title: 'Cancelar com motivo', phase: 'scope' });
    expect((await mcp('update_task', { agent: 'alex', taskId: task.id, status: 'cancelled', blockedReason: 'Tarefa cancelada: substituída por tarefas menores.' })).status).toBe(200);
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: { id: string; status: string; blockedReason?: string }[] } }>().state;
    const cancelled = state.tasks.find((item) => item.id === task.id);
    expect(cancelled?.status).toBe('cancelled');
    expect(cancelled?.blockedReason).toContain('substituída por tarefas menores');
  });

  it('cancels a blocked split task and withdraws its stale owner blocker', async () => {
    const project = await makeProject();
    const parent = await makeTask('alex', 'marina', project.id, { title: 'Coordenação da entrega', phase: 'scope' });
    const oldTask = await makeTask('marina', 'rafael', project.id, { title: 'Infra vhost antiga', parentId: parent.id });
    const replacement = await makeTask('marina', 'rafael', project.id, { title: 'Infra vhost granular', parentId: parent.id, phase: 'build' });
    const internal = (service as unknown as { state: { tasks: (TaskLike & { status: string; blockedReason?: string })[]; approvals: { id: string; projectId?: string; taskId?: string; action: string; reason: string; requestedBy: string; status: string; at: number }[] } }).state;
    const oldRow = internal.tasks.find((item) => item.id === oldTask.id)!;
    oldRow.status = 'blocked';
    oldRow.blockedReason = 'Tarefa cancelada por exceder tentativas (2/2). Substituída por tarefas granulares.';
    internal.approvals.push({ id: 'apr_stale', projectId: project.id, taskId: oldTask.id, action: 'Ação do proprietário: DNS/vhost/SSL de https://test.slax.test', reason: 'Bloqueio externo', requestedBy: 'alex', status: 'pending', at: 1 });
    await service.tick();
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: { id: string; status: string }[]; approvals: { id: string; status: string }[]; events: { type: string }[] } }>().state;
    expect(state.tasks.find((item) => item.id === oldTask.id)?.status).toBe('cancelled');
    expect(state.tasks.find((item) => item.id === replacement.id)?.status).not.toBe('cancelled');
    expect(state.approvals.find((item) => item.id === 'apr_stale')?.status).toBe('withdrawn');
    expect(state.events.some((event) => event.type === 'task.superseded')).toBe(true);
    expect(state.events.some((event) => event.type === 'approval.withdrawn')).toBe(true);
  });

  it('releases a dependent task when its dependency was cancelled instead of parking the chain', async () => {
    const project = await makeProject();
    const plan = await makeTask('alex', 'marina', project.id, { title: 'Planejar stack', phase: 'backlog' });
    const eng = await makeTask('marina', 'rafael', project.id, { title: 'Engenharia', parentId: plan.id });
    const prep = await makeTask('rafael', 'lucas', project.id, { title: 'Preparar stack', parentId: eng.id });
    const dependent = await makeTask('rafael', 'gabriel', project.id, { title: 'Publicar stack', parentId: eng.id, dependencies: [prep.id] });
    expect(dependent.status).toBe('waiting');
    // The manager cancels a blocked predecessor after splitting the work into smaller
    // children, but the next task still lists it as a dependency.
    expect((await mcp('update_task', { agent: 'rafael', taskId: prep.id, status: 'cancelled' })).status).toBe(200);
    for (const agentId of ['alex', 'marina', 'rafael', 'lucas', 'gabriel']) idle(agentId);
    prompts = [];
    await service.tick();
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: { id: string; status: string }[]; events: { type: string; taskId?: string }[] } }>().state;
    expect(['ready', 'in_progress']).toContain(state.tasks.find((task) => task.id === dependent.id)?.status);
    expect(state.events.some((event) => event.type === 'task.dependency_released' && event.taskId === dependent.id)).toBe(true);
    expect(prompts.some((prompt) => prompt.text.includes(String(dependent.id)) && prompt.text.includes('cancelada; não bloqueia'))).toBe(true);
  });

  it('shows the authoritative project URL and aligned task domain in the task prompt', async () => {
    const project = await makeProject();
    expect((await mcp('update_project', { agent: 'alex', projectId: project.id, url: 'https://media.slax.com.br', title: 'Media.Slax — https://media.islax.com.br' })).status).toBe(200);
    const task = await makeTask('alex', 'marina', project.id, { title: 'Configurar vhost de https://media.islax.com.br', phase: 'scope' });
    for (const agentId of ['alex', 'marina']) idle(agentId);
    prompts = [];
    await service.tick();
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: { id: string; title: string }[]; projects: { id: string; title: string }[]; events: { type: string }[] } }>().state;
    expect(state.projects.find((item) => item.id === project.id)?.title).toContain('media.slax.com.br');
    expect(state.tasks.find((item) => item.id === task.id)?.title).toContain('media.slax.com.br');
    expect(state.events.some((event) => event.type === 'project.url_aligned')).toBe(true);
    expect(state.events.some((event) => event.type === 'task.url_corrected')).toBe(true);
    const sent = prompts.find((prompt) => prompt.text.includes(String(task.id)));
    expect(sent?.text).toContain('URL oficial do projeto: https://media.slax.com.br');
    expect(sent?.text).toContain('prevalece');
  });

  it('requeues a running task once when its task domain is aligned to the official URL', async () => {
    const project = await makeProject();
    const task = await makeTask('alex', 'marina', project.id, {
      title: 'Configurar vhost https://media.islax.com.br', phase: 'scope',
      description: 'Repo https://github.com/gitroomhq/postiz-app; não tocar https://social.slax.com.br; publicar em https://media.islax.com.br',
    });
    for (const agentId of ['alex', 'marina']) idle(agentId);
    prompts = [];
    await service.tick();
    expect(prompts.some((prompt) => prompt.text.includes(String(task.id)))).toBe(true);
    expect((await mcp('update_project', { agent: 'alex', projectId: project.id, url: 'https://media.slax.com.br', title: 'Media.Slax — https://media.islax.com.br' })).status).toBe(200);
    prompts = [];
    await service.tick();
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: { id: string; title: string; description: string; status: string }[]; events: { type: string; taskId?: string }[] } }>().state;
    const corrected = state.tasks.find((item) => item.id === task.id);
    expect(corrected?.title).toContain('media.slax.com.br');
    expect(corrected?.title).not.toContain('media.islax.com.br');
    expect(corrected?.description).toContain('https://github.com/gitroomhq/postiz-app');
    expect(corrected?.description).toContain('https://social.slax.com.br');
    expect(corrected?.description).not.toContain('media.islax.com.br');
    expect(['ready', 'in_progress']).toContain(corrected?.status);
    expect(state.events.some((event) => event.type === 'task.url_corrected' && event.taskId === task.id)).toBe(true);
    const resent = prompts.find((prompt) => prompt.text.includes(String(task.id)));
    expect(resent?.text).toContain('URL oficial do projeto: https://media.slax.com.br');
    expect(resent?.text).toContain('Correção automática de URL');
  });

  it('stops the manager review loop and escalates a blocked manager to the next manager', async () => {
    const project = await makeProject();
    const root = await makeTask('alex', 'marina', project.id, { title: 'Planejamento da entrega', phase: 'scope' });
    const child = await makeTask('marina', 'sofia', project.id, { title: 'Design da entrega', phase: 'design', parentId: root.id });
    await service.tick();
    const internal = (service as unknown as { state: { tasks: (TaskLike & { status: string; lastError?: string; blockedReason?: string; result?: string; reviewNudges?: number; reviewerId?: string })[] } }).state.tasks;
    const rootTask = internal.find((task) => task.id === root.id)!;
    const childTask = internal.find((task) => task.id === child.id)!;
    childTask.status = 'done';
    rootTask.status = 'blocked';
    rootTask.blockedReason = 'Tempo limite da tarefa excedido.';
    rootTask.lastError = 'Tempo limite da tarefa excedido.';
    rootTask.attempt = 53;
    rootTask.reviewNudges = 3;
    idle('marina');
    await service.tick();
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: { id: string; status: string; result?: string; reviewerId?: string }[]; events: { type: string }[] } }>().state;
    const after = state.tasks.find((task) => task.id === root.id)!;
    expect(after.status).toBe('review');
    expect(after.reviewerId).toBe('alex');
    expect(after.result).toContain('tarefas-filhas concluídas');
    expect(state.events.some((event) => event.type === 'task.review_escalated')).toBe(true);
  });

  it('escalates a blocked child to the direct manager instead of leaving the chain parked', async () => {
    const project = await makeProject();
    const parent = await makeTask('alex', 'marina', project.id, { title: 'Coordenar SVGs', phase: 'scope' });
    const design = await makeTask('marina', 'sofia', project.id, { title: 'Design dos SVGs', phase: 'design', parentId: parent.id });
    const child = await makeTask('sofia', 'beatriz', project.id, { title: 'Criar 27 SVGs', phase: 'design', parentId: design.id });
    await service.tick();
    const internal = (service as unknown as { state: { tasks: (TaskLike & { status: string; lastError?: string; attempt?: number; maxAttempts?: number })[] } }).state.tasks;
    const blocked = internal.find((task) => task.id === child.id)!;
    blocked.status = 'blocked'; blocked.lastError = 'Tempo limite da tarefa excedido.'; blocked.attempt = 2; blocked.maxAttempts = 2;
    idle('sofia');
    prompts = [];
    await service.tick();
    const escalation = prompts.find((prompt) => prompt.sessionId === sessions.get('sofia')!.id && prompt.text.includes('Ação do gestor'));
    expect(escalation).toBeTruthy();
    expect(escalation?.text).toContain('Criar 27 SVGs');
    expect(escalation?.text).toContain('Tempo limite da tarefa excedido.');
    const state = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { events: { type: string; message: string }[] } }>().state;
    expect(state.events.some((event) => event.type === 'task.blocked_escalated')).toBe(true);
  });

  it('dispatches a manager task, nudges the reviewer when it enters review, and persists the result', async () => {
    const project = await makeProject();
    const task = await makeTask('alex', 'marina', project.id, { title: 'Coordenar entrega', phase: 'scope' });
    await service.tick();
    expect(prompts.some((prompt) => prompt.text.includes(String(task.id)))).toBe(true);
    const dispatched = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: { id: string; status: string; attempt: number; sessionId?: string }[] } }>().state.tasks.find((item) => item.id === task.id);
    expect(dispatched?.status).toBe('in_progress'); expect(dispatched?.attempt).toBe(1); expect(dispatched?.sessionId).toBeTruthy();
    expect((await mcp('complete_task', { agent: 'marina', taskId: task.id, summary: 'Escopo definido e validado.', evidence: { notes: 'Escopo e riscos registrados no projeto.' } })).status).toBe(200);
    idle('alex');
    await service.tick();
    expect(prompts.some((prompt) => prompt.text.includes('Revisão pendente para Alex'))).toBe(true);
    expect((await mcp('approve_task', { agent: 'alex', taskId: task.id, decision: 'approve' })).status).toBe(200);
    const reloaded = new SoftwareHouse({ workbench: fakeWorkbench, engine, token: CHAT, mcpToken: MCP, file: path.join(root, 'state.json'), tickMs: 0, loungeVisits: false });
    try {
      const persisted = (await rawRequest(port, { path: '/api/software-house' })).json<{ state: { tasks: { id: string; status: string }[] } }>().state.tasks.find((item) => item.id === task.id);
      expect(persisted?.status).toBe('done');
      expect(reloaded).toBeTruthy();
    } finally { reloaded.close(); }
  });
});
