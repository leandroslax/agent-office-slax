import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { OfficeEngine } from '../shared/engine.ts';
import { DESK_COUNT } from '../shared/protocol.ts';
import type { WorkSession } from '../shared/workbench.ts';
import type { Workbench } from './workbench.ts';
import { readBody } from './core/body.ts';
import { headerValue, tokensEqual } from './core/security.ts';
import { CHAT_TOKEN_HEADER } from '../shared/chat.ts';
import {
  SH_AGENTS, SH_DEFAULT_SETTINGS, SH_MANAGEMENT_IDS, SH_MCP_TOKEN_HEADER, LOUNGE_VISITOR_LIMIT, loungeVisitorsAt, SH_PHASES, SH_PHASE_LABEL, SH_PRIORITY_LABEL, SH_QUEUE_TOOLS,
  SH_STATUS_LABEL, SH_TASK_STATUSES,
  shAgent, shCanCreateFor, shCanValidate, shDepartment,
  type SHAgentState, type SHAgentStatus, type SHApproval, type SHDecision, type SHEvidence, type SHMcpTool, type SHPhase,
  type SHProject, type SHState, type SHTask, type SHTaskStatus, type SHTestResult, type SoftwareHouseView, type SHMetrics, type SHProjectDelivery, type SHWaitingTask, type SHBlockingTask,
  type SHSeedAgent,
} from '../shared/software-house.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {};
const cleanText = (v: unknown, limit = 4000) => typeof v === 'string'
  ? v.replace(/nvapi-[A-Za-z0-9_-]+/g, '[chave protegida]').slice(0, limit) : '';
const str = (v: unknown, limit = 500) => cleanText(v, limit).trim();
const strList = (v: unknown, max = 50, limit = 1000) => Array.isArray(v)
  ? v.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).slice(0, max).map((item) => cleanText(item, limit).trim())
  : [];
const slug = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'projeto';
const phaseOf = (value: unknown): SHPhase | undefined => SH_PHASES.find((phase) => phase.id === value)?.id;
const priorityOf = (value: unknown): SHTask['priority'] => ['low', 'normal', 'high', 'urgent'].includes(String(value)) ? value as SHTask['priority'] : 'normal';
const statusOf = (value: unknown): SHTaskStatus | undefined => SH_TASK_STATUSES.includes(value as SHTaskStatus) ? value as SHTaskStatus : undefined;
const PRIORITY_RANK: Record<SHTask['priority'], number> = { urgent: 0, high: 1, normal: 2, low: 3 };
/** Legacy/auto waiting labels that must never shadow the real child/dependency/approval reason. */
const AUTO_WAITING_REASONS = new Set(['Aguardando tarefas-filhas.', 'Gestor aguardando as tarefas-filhas.', 'Aguardando aprovação humana.']);

const json = (res: ServerResponse, status: number, data: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
};
class SHError extends Error { constructor(readonly status: number, message: string) { super(message); } }

const EMPTY_EVIDENCE = (v: unknown): SHEvidence => {
  const input = obj(v);
  return {
    ...(strList(input.files, 100, 1000).length ? { files: strList(input.files, 100, 1000) } : {}),
    ...(strList(input.artifacts, 100, 1000).length ? { artifacts: strList(input.artifacts, 100, 1000) } : {}),
    ...(strList(input.urls, 30, 2000).length ? { urls: strList(input.urls, 30, 2000) } : {}),
    ...(strList(input.commands, 50, 2000).length ? { commands: strList(input.commands, 50, 2000) } : {}),
    ...(Array.isArray(input.tests) ? { tests: input.tests.filter((item) => item && typeof item === 'object').slice(0, 100).map((item) => {
      const test = obj(item);
      const result = ['passed', 'failed', 'partial'].includes(String(test.result)) ? test.result as SHTestResult['result'] : 'partial';
      return { ...(str(test.command, 1000) ? { command: str(test.command, 1000) } : {}), result, summary: str(test.summary, 2000) || 'Teste informado pelo agente', at: Date.now() };
    }) } : {}),
    ...(str(input.notes, 4000) ? { notes: str(input.notes, 4000) } : {}),
  };
};
const evidencePresent = (evidence: SHEvidence | undefined) => Boolean(evidence && (
  evidence.files?.length || evidence.artifacts?.length || evidence.urls?.length || evidence.commands?.length || evidence.tests?.length || evidence.notes
));

export interface SoftwareHouseOptions {
  workbench: Workbench;
  engine: OfficeEngine;
  token: string;
  mcpToken: string;
  file: string;
  now?: () => number;
  tickMs?: number;
  managerHandoffMs?: number;
  /** Cooldown between manager escalations for the same blocked child set. */
  blockedChildEscalationMs?: number;
  /** How long a recently prompted reviewer is allowed to finish the review turn. */
  reviewTurnMs?: number;
  /** A busy session with no in-progress task for this long is considered stale. */
  staleBusyMs?: number;
  /** Rotating idle lounge visits (default true; disable in focused tests). */
  loungeVisits?: boolean;
}

interface TickStatus { at: number; status: string }

/** Persistent operations + dispatch layer for the 23-agent AI Software House. */
export class SoftwareHouse {
  private state: SHState;
  private readonly now: () => number;
  private timer: ReturnType<typeof setInterval> | undefined;
  private queuedTick: ReturnType<typeof setTimeout> | undefined;
  private ticking = false;
  private closed = false;
  private statusCache = new Map<string, TickStatus>();
  private lastPromptAt = new Map<string, number>();
  private reviewPromptAt = new Map<string, number>();
  private lastUsageAt = 0;
  private readonly blockedChildEscalations = new Map<string, number>();
  private readonly staleBusySince = new Map<string, number>();

  constructor(private readonly options: SoftwareHouseOptions) {
    this.now = options.now || (() => Date.now());
    fs.mkdirSync(path.dirname(options.file), { recursive: true });
    this.state = this.load();
    this.save();
    if ((options.tickMs ?? 2500) !== 0) {
      this.timer = setInterval(() => { void this.tick(); }, options.tickMs ?? 2500);
      this.timer.unref?.();
      const initial = setTimeout(() => { void this.tick(); }, 1200);
      initial.unref?.();
    }
  }

  close() {
    this.closed = true;
    if (this.timer) { clearInterval(this.timer); this.timer = undefined; }
    if (this.queuedTick) { clearTimeout(this.queuedTick); this.queuedTick = undefined; }
  }

  private baseState(): SHState {
    return {
      version: 1, createdAt: this.now(), projects: [], tasks: [], decisions: [], approvals: [], events: [], sessions: [],
      settings: { ...SH_DEFAULT_SETTINGS }, usage: { tokens: 0, updatedAt: 0 }, usageByAgent: {}, workplaces: {},
    };
  }

  private load(): SHState {
    if (!fs.existsSync(this.options.file)) return this.baseState();
    let parsed: Partial<SHState>;
    try { parsed = JSON.parse(fs.readFileSync(this.options.file, 'utf8')) as Partial<SHState>; }
    catch { throw new Error('Invalid software-house state file'); }
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.projects) || !Array.isArray(parsed.tasks)
      || !Array.isArray(parsed.decisions) || !Array.isArray(parsed.approvals) || !Array.isArray(parsed.events) || !Array.isArray(parsed.sessions)) {
      throw new Error('Invalid software-house state shape');
    }
    const cleanTasks = (parsed.tasks as SHTask[]).map((task) => {
      if (task && task.status === 'waiting' && task.blockedReason && AUTO_WAITING_REASONS.has(task.blockedReason)) {
        return { ...task, blockedReason: undefined };
      }
      return task;
    });
    return {
      ...this.baseState(),
      ...parsed,
      tasks: cleanTasks,
      version: 1,
      settings: { ...SH_DEFAULT_SETTINGS, ...(parsed.settings || {}) },
      usage: { tokens: 0, updatedAt: 0, ...(parsed.usage || {}) },
      usageByAgent: obj(parsed.usageByAgent) as SHState['usageByAgent'],
      workplaces: obj(parsed.workplaces) as SHState['workplaces'],
    };
  }

  private save() {
    if (this.state.events.length > 4000) this.state.events = this.state.events.slice(-4000);
    const tmp = `${this.options.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.options.file);
  }

  private newId(prefix: string) {
    return `${prefix}_${this.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  }

  private event(type: string, message: string, extra: { agentId?: string; projectId?: string; taskId?: string; data?: Obj } = {}) {
    this.state.events.push({ id: this.newId('evt'), at: this.now(), type, message: cleanText(message, 1000), ...extra });
  }

  /** Current operational snapshot for the Alex owner channel (server-side injection). */
  alexSnapshot(): SoftwareHouseView { return this.view(); }

  private view(projectId?: string): SoftwareHouseView {
    const state = { ...this.state, events: this.state.events.slice(-300) };
    const agentStatuses = this.agentStatuses();
    const metrics = this.metrics(agentStatuses);
    if (projectId) {
      const tasks = state.tasks.filter((task) => task.projectId === projectId);
      const ids = new Set(tasks.map((task) => task.id));
      return {
        state: {
          ...state,
          projects: state.projects.filter((project) => project.id === projectId),
          tasks,
          decisions: state.decisions.filter((decision) => decision.projectId === projectId),
          approvals: state.approvals.filter((approval) => approval.projectId === projectId || (approval.taskId && ids.has(approval.taskId))),
        },
        agentStatuses,
        metrics,
      };
    }
    return { state, agentStatuses, metrics };
  }

  private metrics(statuses: SHAgentStatus[]): SHMetrics {
    const tasks = this.state.tasks;
    const done = tasks.filter((task) => task.status === 'done' && task.startedAt && task.completedAt);
    const waiting = tasks.filter((task) => task.status === 'waiting');
    const blocked = tasks.filter((task) => task.status === 'blocked');
    const reasons = new Map<string, number>();
    for (const task of [...blocked, ...waiting]) {
      const reason = task.blockedReason || task.lastError;
      if (reason) reasons.set(reason, (reasons.get(reason) || 0) + 1);
    }
    const usageByProject = new Map<string, number>();
    for (const [agentId, usage] of Object.entries(this.state.usageByAgent || {})) {
      const latest = [...tasks].filter((task) => task.assigneeId === agentId).sort((a, b) => b.updatedAt - a.updatedAt)[0];
      const project = latest ? this.state.projects.find((item) => item.id === latest.projectId) : undefined;
      if (project) usageByProject.set(project.id, (usageByProject.get(project.id) || 0) + usage.tokens);
    }
    const lastActivityAt = Math.max(0, ...tasks.map((task) => task.updatedAt), ...this.state.events.slice(-50).map((event) => event.at));
    return {
      running: tasks.filter((task) => task.status === 'in_progress').length,
      awaiting: tasks.filter((task) => task.status === 'ready').length + waiting.length,
      inferenceQueue: tasks.filter((task) => ['in_progress', 'ready'].includes(task.status)).length,
      avgTaskMs: done.length ? Math.round(done.reduce((sum, task) => sum + Math.max(0, (task.completedAt || 0) - (task.startedAt || 0)), 0) / done.length) : 0,
      retries: tasks.filter((task) => task.attempt > 1).length,
      providerFailures: statuses.filter((status) => /provedor|provider|rate limit|429/i.test(status.lastError || '')).length
        + tasks.filter((task) => /provedor|provider|rate limit|429/i.test(task.lastError || '')).length,
      interruptedSessions: tasks.filter((task) => /sessão|interromp/i.test(task.lastError || '')).length,
      blockedReasons: [...reasons].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count).slice(0, 8),
      lastActivityAt: lastActivityAt || undefined,
      tokens: this.state.usage.tokens,
      usageByAgent: this.state.usageByAgent,
      usageByProject: [...usageByProject].map(([projectId, tokens]) => ({ projectId, name: this.state.projects.find((project) => project.id === projectId)?.name || projectId, tokens })),
    };
  }

  /** Whether the provider reports a session as idle; undefined means "could not verify". */
  private async agentStatus(agentId: string): Promise<string | undefined> {
    const cached = this.statusCache.get(agentId);
    if (cached && this.now() - cached.at < 8000) return cached.status;
    const session = this.options.workbench.findEmployeeSession(agentId);
    if (!session) {
      const value = 'idle';
      this.statusCache.set(agentId, { at: this.now(), status: value });
      return value;
    }
    try {
      const status = await this.options.workbench.employeeStatus(session.id);
      this.statusCache.set(agentId, { at: this.now(), status });
      return status;
    } catch { return undefined; }
  }

  private agentStatuses(): SHAgentStatus[] {
    const office = new Map<string, { state: string; lastError?: string }>();
    for (const agent of this.options.engine.snapshot().agents) if (agent.provider === 'opencode') office.set(agent.sessionId, { state: agent.state, lastError: agent.lastError ? [agent.lastError.tool, agent.lastError.kind].filter(Boolean).join(' · ') : undefined });
    return SH_AGENTS.map((agent) => {
      const assigned = this.state.tasks.filter((task) => task.assigneeId === agent.id && ['in_progress', 'waiting', 'review', 'blocked'].includes(task.status));
      const pendingReviews = this.state.tasks.filter((task) => task.status === 'review' && this.reviewerOf(task) === agent.id);
      const current = assigned.find((task) => task.status === 'in_progress')
        || assigned.find((task) => task.status === 'blocked') || assigned.find((task) => task.status === 'waiting') || pendingReviews[0] || assigned[0];
      let state: SHAgentState = 'available';
      const inProgress = assigned.find((task) => task.status === 'in_progress');
      if (assigned.some((task) => task.status === 'blocked')) state = 'blocked';
      else if (inProgress) {
        state = ['intake', 'requirements', 'scope', 'backlog', 'architecture', 'design'].includes(inProgress.phase) ? 'planning'
          : inProgress.phase === 'review' ? 'reviewing'
            : ['test', 'postdeploy'].includes(inProgress.phase) ? 'testing' : 'working';
      } else if (assigned.some((task) => task.status === 'waiting')) state = 'waiting';
      else if (pendingReviews.length) state = 'reviewing';
      const blockedTask = assigned.find((task) => task.status === 'blocked');
      const waitingTask = assigned.find((task) => task.status === 'waiting');
      const reasonTask = blockedTask || waitingTask || pendingReviews[0] || current;
      const waitingReason = reasonTask && ['waiting', 'blocked', 'review'].includes(reasonTask.status) ? this.taskReason(reasonTask, agent.id) : undefined;
      const waitingFor = reasonTask ? this.waitingForTask(reasonTask, agent.id) : [];
      const blocking = this.blockingFor(agent.id);
      const session = this.options.workbench.findEmployeeSession(agent.id);
      const live = session ? office.get(session.id) : undefined;
      // The OpenCode session can be working on the owner's chat/planning before a Software
      // House task exists. Surface that live state instead of showing the agent available.
      const liveBusy = Boolean(live && state === 'available' && ['working', 'planning', 'meeting', 'reviewing', 'testing'].includes(live.state));
      const effectiveState = liveBusy ? live!.state as SHAgentState : state;
      return { agentId: agent.id, state: effectiveState, ...(current ? { currentTaskId: current.id, currentTask: current.title } : {}),
        ...(waitingReason ? { waitingReason } : {}), ...(waitingFor.length ? { waitingFor } : {}), ...(blocking.length ? { blocking } : {}),
        ...(current?.lastError ? { lastError: current.lastError } : live?.lastError ? { lastError: live.lastError } : {}),
        ...(session ? { officeState: live?.state } : {}), workplace: this.workplaceOf(agent.id) };
    });
  }

  /** Why a task is blocked/waiting, naming the others' tasks in the owner's language. */
  private taskReason(task: SHTask, forAgentId?: string): string {
    const children = this.childrenOf(task.id).filter((child) => !['done', 'cancelled'].includes(child.status) && child.assigneeId !== forAgentId);
    if (task.blockedReason && !AUTO_WAITING_REASONS.has(task.blockedReason)) return task.blockedReason.slice(0, 400);
    if (task.requiresApproval) {
      const approval = this.state.approvals.find((item) => item.id === task.approvalId) || this.inheritedApproval(task);
      if (approval?.status === 'pending') return `Aguardando aprovação: ${approval.action}.`;
      if (approval?.status === 'rejected') return `Aprovação rejeitada: ${approval.note || approval.action}.`;
    }
    if (children.length) return `Aguardando ${children.length} tarefa(s): ${children.slice(0, 3).map((child) => `${shAgent(child.assigneeId)?.name || child.assigneeId} — ${child.title}`).join('; ')}${children.length > 3 ? '; …' : ''}.`;
    const openDependencies = task.dependencies.map((id) => this.state.tasks.find((item) => item.id === id)).filter((item): item is SHTask => Boolean(item) && !['done', 'cancelled'].includes(item!.status) && item!.assigneeId !== forAgentId);
    if (openDependencies.length) return `Aguardando dependência(s): ${openDependencies.slice(0, 3).map((item) => `${shAgent(item.assigneeId)?.name || item.assigneeId} — ${item.title}`).join('; ')}${openDependencies.length > 3 ? '; …' : ''}.`;
    if (task.status === 'review') {
      const reviewer = this.reviewerOf(task);
      return `Aguardando revisão de ${shAgent(reviewer)?.name || reviewer || 'gestor'}${task.title ? ` — ${task.title}` : ''}.`;
    }
    if (task.status === 'waiting') return 'Aguardando aprovação ou liberação de dependência.';
    return 'Aguardando execução.';
  }

  private waitingForTask(task: SHTask, forAgentId?: string): SHWaitingTask[] {
    const out: SHWaitingTask[] = [];
    const add = (item: SHWaitingTask) => {
      if (!out.some((entry) => entry.taskId === item.taskId && entry.relation === item.relation && entry.assigneeId === item.assigneeId)) out.push(item);
    };
    for (const child of this.childrenOf(task.id).filter((item) => !['done', 'cancelled'].includes(item.status) && item.assigneeId !== forAgentId)) {
      add({ taskId: child.id, title: child.title, status: child.status, assigneeId: child.assigneeId, assigneeName: shAgent(child.assigneeId)?.name || child.assigneeId, relation: 'child' });
    }
    for (const id of task.dependencies) {
      const dependency = this.state.tasks.find((item) => item.id === id);
      if (dependency && !['done', 'cancelled'].includes(dependency.status) && dependency.assigneeId !== forAgentId) {
        add({ taskId: dependency.id, title: dependency.title, status: dependency.status, assigneeId: dependency.assigneeId, assigneeName: shAgent(dependency.assigneeId)?.name || dependency.assigneeId, relation: 'dependency' });
      }
    }
    if (task.requiresApproval) {
      const approval = this.state.approvals.find((item) => item.id === task.approvalId) || this.inheritedApproval(task);
      if (approval?.status === 'pending') add({ taskId: approval.taskId || task.id, title: approval.action, status: 'waiting', assigneeName: 'Proprietário', relation: 'approval' });
    }
    if (task.status === 'review') {
      const reviewer = this.reviewerOf(task);
      if (reviewer && reviewer !== task.assigneeId) add({ taskId: task.id, title: task.title, status: task.status, assigneeId: reviewer, assigneeName: shAgent(reviewer)?.name || reviewer, relation: 'review' });
    }
    return out;
  }

  /** Reverse view: who is waiting for this agent's tasks (parent delegation or dependency). */
  private blockingFor(agentId: string): SHBlockingTask[] {
    const out = new Map<string, SHBlockingTask>();
    for (const task of this.state.tasks.filter((item) => item.assigneeId === agentId && !['done', 'cancelled'].includes(item.status))) {
      if (task.parentId) {
        const parent = this.state.tasks.find((item) => item.id === task.parentId);
        if (parent && parent.assigneeId !== agentId && !['done', 'cancelled'].includes(parent.status)) {
          out.set(`parent:${task.id}:${parent.assigneeId}`, { taskId: task.id, title: task.title, status: task.status, waitingAgentId: parent.assigneeId, waitingAgentName: shAgent(parent.assigneeId)?.name || parent.assigneeId, relation: 'parent', parentTaskId: parent.id, parentTitle: parent.title });
        }
      }
      for (const dependent of this.state.tasks) {
        if (dependent.id === task.id || dependent.assigneeId === agentId || ['done', 'cancelled'].includes(dependent.status)) continue;
        if (!dependent.dependencies.includes(task.id) || this.dependenciesDone(dependent)) continue;
        out.set(`dependency:${task.id}:${dependent.assigneeId}`, { taskId: task.id, title: task.title, status: task.status, waitingAgentId: dependent.assigneeId, waitingAgentName: shAgent(dependent.assigneeId)?.name || dependent.assigneeId, relation: 'dependency', parentTaskId: dependent.id, parentTitle: dependent.title });
      }
    }
    return [...out.values()];
  }

  /**
   * If the manager already delivered the same work through an approved retry task, the old
   * blocked task is superseded: cancel it so the waiting parent can advance. Without this,
   * a successful retry leaves the original timeout blocking the whole chain forever.
   */
  private resolveSupersededBlockedChildren(): void {
    const baseTitle = (title: string) => title.replace(/^Retry:\s*/i, '').trim().toLowerCase();
    for (const blocked of this.state.tasks.filter((task) => task.status === 'blocked')) {
      const replacement = this.state.tasks.find((task) => task.id !== blocked.id && task.status === 'done'
        && task.projectId === blocked.projectId && task.assigneeId === blocked.assigneeId
        && baseTitle(task.title) === baseTitle(blocked.title));
      if (replacement) {
        blocked.status = 'cancelled';
        blocked.blockedReason = `Substituída pela tarefa concluída ${replacement.id} (${replacement.title}).`;
        blocked.updatedAt = this.now();
        this.event('task.superseded', `${blocked.id} foi cancelada porque a entrega foi concluída em ${replacement.id}.`, { agentId: blocked.assigneeId, projectId: blocked.projectId, taskId: blocked.id });
        this.save();
        continue;
      }
      // A manager that split the task often tried to cancel it with the reason in one call;
      // older validation rejected that and left the task blocked, so the staged replacement
      // could never release the parent. Honour the recorded split once newer siblings exist.
      if (!/(Tarefa cancelada|Substituída por|Cancelar e dividir)/i.test(blocked.blockedReason || '')) continue;
      if (this.childrenOf(blocked.id).some((child) => !['done', 'cancelled'].includes(child.status))) continue;
      const blockedIndex = this.state.tasks.indexOf(blocked);
      const split = this.state.tasks.filter((task, index) => index > blockedIndex && task.id !== blocked.id
        && task.projectId === blocked.projectId && task.parentId === blocked.parentId && task.createdBy === blocked.createdBy
        && task.createdAt >= blocked.createdAt && task.status !== 'cancelled' && baseTitle(task.title) !== baseTitle(blocked.title));
      if (!split.length) continue;
      blocked.status = 'cancelled';
      if (!/Tarefa cancelada/i.test(blocked.blockedReason || '')) blocked.blockedReason = `Tarefa cancelada: ${blocked.blockedReason || ''}`.trim();
      blocked.updatedAt = this.now();
      this.event('task.superseded', `${blocked.id} cancelada: o gestor a substituiu por ${split.length} tarefa(s) (${split.map((task) => task.id).join(', ')}).`, { agentId: blocked.assigneeId, projectId: blocked.projectId, taskId: blocked.id });
      this.save();
    }
  }

  /**
   * A blocked child must not leave the whole hierarchy silently waiting. Escalate to the
   * direct manager (parent's assignee) so they can reopen with a checkpoint, split the task,
   * cancel/recreate or redistribute. Rate-limited per child set to avoid prompt loops.
   */
  private async escalateBlockedChildren(): Promise<void> {
    const now = this.now();
    const cooldown = this.options.blockedChildEscalationMs ?? 10 * 60_000;
    for (const parent of this.state.tasks.filter((task) => ['waiting', 'in_progress'].includes(task.status))) {
      const blocked = this.childrenOf(parent.id).filter((child) => child.status === 'blocked');
      if (!blocked.length) continue;
      const manager = parent.assigneeId;
      if (!shAgent(manager) || blocked.every((child) => child.assigneeId === manager)) continue;
      const key = `${parent.id}:${blocked.map((child) => child.id).sort().join(',')}`;
      if (now - (this.blockedChildEscalations.get(key) || 0) < cooldown) continue;
      const status = await this.agentStatus(manager);
      if (status !== 'idle') continue;
      const session = this.options.workbench.findEmployeeSession(manager);
      if (!session) continue;
      const lines = blocked.slice(0, 5).map((child) => `- ${child.id} "${child.title}" — ${shAgent(child.assigneeId)?.name || child.assigneeId}; motivo: ${child.lastError || child.blockedReason || 'sem motivo registrado'} (${child.attempt}/${child.maxAttempts} tentativas).`);
      const prompt = [
        `# Ação do gestor: tarefa-filha bloqueada`,
        `A tarefa ${parent.id} "${parent.title}" está aguardando a conclusão das filhas, mas ${blocked.length === 1 ? 'uma delas está bloqueada' : 'algumas estão bloqueadas'}:`,
        ...lines,
        ``,
        `Como gestor direto, decida agora e aja em vez de permanecer aguardando. Opções: reabrir a tarefa com um checkpoint real (softwarehouse_update_task com status='ready' e checkpoint), dividir o trabalho em tarefas menores para o especialista, cancelar e recriar a tarefa, ou redistribuir quando permitido pela hierarquia. O tempo limite é ${Math.round(this.state.settings.taskTimeoutMs / 60000)} min e o máximo é ${this.state.settings.maxAttempts} tentativa(s) por tarefa. Se a entrega for grande, divida-a.`,
        `Use agent='${manager}' nas ferramentas softwarehouse_*. Depois de agir, registre o que decidiu e encerre o turno.`,
      ].join('\n').slice(0, 6000);
      try {
        await this.options.workbench.promptEmployee(session.id, prompt);
        this.lastPromptAt.set(manager, now);
        this.statusCache.set(manager, { at: now, status: 'busy' });
        this.blockedChildEscalations.set(key, now);
        this.event('task.blocked_escalated', `${shAgent(manager)?.name || manager} foi acionado para agir sobre a(s) tarefa(s)-filha(s) bloqueada(s) de ${parent.id}.`, { agentId: manager, projectId: parent.projectId, taskId: parent.id });
        this.save();
      } catch { /* manager session busy; retry on a later tick */ }
    }
  }

  /** Move a parent whose children are done to review with the manager's manager. */
  private submitManagerReview(task: SHTask, children: SHTask[], reviewer: string, reason: string): void {
    const summary = children
      .map((child) => `${child.id} ${child.title}: ${child.result || (child.status === 'done' ? 'concluída' : child.status)}`)
      .join('\n').slice(0, 3000);
    task.status = 'review';
    task.result = `${reason}: tarefas-filhas concluídas.\n${summary}`;
    task.reviewerId = reviewer;
    task.reviewedAt = undefined;
    task.reviewNudges = 0;
    delete task.reviewNudgeAt; delete task.blockedReason; delete task.lastError; delete task.retryAt;
    task.attempt = 0;
    task.updatedAt = this.now();
    this.event('task.review_escalated', `${task.id}: revisão das tarefas-filhas encaminhada para ${shAgent(reviewer)?.name || reviewer} (${reason}).`, { agentId: reviewer, projectId: task.projectId, taskId: task.id });
    this.save();
  }

  /** A blocked manager task whose children are already done is stuck in the review loop; recover it. */
  private recoverStuckManagerReviews(): void {
    for (const task of this.state.tasks.filter((item) => item.status === 'blocked')) {
      const children = this.childrenOf(task.id);
      if (!children.length || children.some((child) => !['done', 'cancelled'].includes(child.status))) continue;
      const manager = shAgent(task.assigneeId);
      if (!manager?.managerId) continue;
      this.submitManagerReview(task, children, manager.managerId, 'Recuperação de gestor bloqueado após revisão das filhas');
    }
  }

  private reviewerOf(task: SHTask): string | undefined {
    return task.reviewerId || shAgent(task.assigneeId)?.managerId || undefined;
  }

  private childrenOf(taskId: string) {
    return this.state.tasks.filter((task) => task.parentId === taskId);
  }

  /**
   * When the project's official URL is corrected (or the brief had a typo), task titles
   * and descriptions can still carry the old hostname. Agents follow their task text, so
   * the wrong hostname blocks DNS/SSL even though project.url is right. Align any task
   * hostname that is a close typo of the official one, mark the task once, and requeue a
   * running/blocked task so its next prompt carries the corrected instruction. External
   * or unrelated hosts (repo, sibling product, CDN) are left untouched.
   */
  private async reconcileProjectUrlDrift(): Promise<void> {
    const now = this.now();
    let changed = false;
    for (const project of this.state.projects.filter((item) => item.status === 'active' && item.url)) {
      let officialHost: string;
      try { officialHost = new URL(project.url!).hostname.toLowerCase().replace(/^www\./, ''); } catch { continue; }
      const staleHosts = (texts: string[]) => {
        const stale = new Set<string>();
        for (const text of texts) {
          for (const host of text.match(/\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b/gi) || []) {
            if (this.similarProjectHost(host, officialHost)) stale.add(host.toLowerCase());
          }
        }
        return stale;
      };
      const replaceHosts = (text: string, stale: Set<string>) => [...stale].reduce((out, host) =>
        out.replace(new RegExp(host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), officialHost), text);
      // The title/brief are project inputs too; agents read them in the prompt and in get_state.
      const projectStale = staleHosts([project.title, project.brief, project.notes || '']);
      if (projectStale.size) {
        project.title = replaceHosts(project.title, projectStale);
        project.brief = replaceHosts(project.brief, projectStale);
        if (project.notes) project.notes = replaceHosts(project.notes, projectStale);
        project.deliverables = (project.deliverables || []).map((item) => replaceHosts(item, projectStale));
        project.updatedAt = now;
        this.event('project.url_aligned', `Projeto ${project.title} alinhado à URL oficial ${project.url} (${[...projectStale].join(', ')} → ${officialHost}).`, { projectId: project.id });
        changed = true;
      }
      for (const task of this.state.tasks.filter((item) => item.projectId === project.id && !['done', 'cancelled'].includes(item.status) && !item.urlCorrectedAt)) {
        const stale = staleHosts([task.title, task.description, ...(task.acceptance || []), task.focus || '']);
        if (!stale.size) continue;
        const replace = (text: string) => replaceHosts(text, stale);
        task.title = replace(task.title);
        task.description = replace(task.description);
        task.acceptance = (task.acceptance || []).map(replace);
        if (task.focus) task.focus = replace(task.focus);
        task.focus = [task.focus, `Correção automática de URL: ${[...stale].join(', ')} → ${officialHost}. Publique e valide em ${project.url}; se houver vhost, certificado ou arquivo da tentativa anterior no domínio antigo, não o reutilize.`]
          .filter(Boolean).join('\n');
        task.urlCorrectedAt = now;
        const openChildren = this.childrenOf(task.id).some((child) => !['done', 'cancelled'].includes(child.status));
        const running = task.status === 'in_progress';
        const blocked = task.status === 'blocked';
        if ((running || blocked) && !openChildren) {
          if (running) {
            const session = this.options.workbench.findEmployeeSession(task.assigneeId);
            if (session) { try { await this.options.workbench.abortEmployee(session.id); } catch { /* already idle */ } }
            this.statusCache.delete(task.assigneeId);
          }
          task.status = 'ready'; task.attempt = 0;
          delete task.startedAt; delete task.sessionId; delete task.retryAt; delete task.blockedReason; delete task.lastError;
        }
        task.updatedAt = now;
        this.event('task.url_corrected', `${task.id} alinhada à URL oficial ${project.url} (${[...stale].join(', ')} → ${officialHost}); ${running && !openChildren ? 'turno interrompido e tarefa reenfileirada' : blocked && !openChildren ? 'tarefa reaberta' : 'tarefa atualizada'}.`, { agentId: task.assigneeId, projectId: project.id, taskId: task.id });
        changed = true;
      }
    }
    if (changed) { this.save(); this.requestTick(); }
  }

  private similarProjectHost(host: string, official: string): boolean {
    const norm = (value: string) => value.toLowerCase().replace(/^www\./, '');
    const a = norm(host), b = norm(official);
    if (!a || !b || a === b) return false;
    const left = a.split('.'), right = b.split('.');
    if (left.length !== right.length || left[0] !== right[0]) return false;
    if (left.slice(-2).join('.') !== right.slice(-2).join('.')) return false;
    if (Math.abs(a.length - b.length) > 2) return false;
    return this.editDistance(a, b) <= 2;
  }

  private editDistance(a: string, b: string): number {
    const row = Array.from({ length: b.length + 1 }, (_, index) => index);
    for (let i = 1; i <= a.length; i += 1) {
      let previous = row[0];
      row[0] = i;
      for (let j = 1; j <= b.length; j += 1) {
        const current = row[j];
        row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
        previous = current;
      }
    }
    return row[b.length];
  }

  /**
   * A dependency is terminal when it was delivered OR explicitly cancelled. A cancelled
   * dependency can never become done, so treating it as pending parked the dependent,
   * its parent and the whole project forever (e.g. a manager cancels a blocked task
   * after splitting the work into smaller children, but the next task still lists it).
   * The UI already excluded cancelled dependencies from waiting lists; this makes the
   * dispatcher follow the same rule so the chain self-heals on the next tick.
   */
  private dependencyReady(id: string) {
    const status = this.state.tasks.find((item) => item.id === id)?.status;
    return status === 'done' || status === 'cancelled';
  }

  private dependenciesDone(task: SHTask) {
    return task.dependencies.every((id) => this.dependencyReady(id));
  }

  /** Nearest approval on this task or an ancestor (a publication approval covers its sub-tasks). */
  private inheritedApproval(task: SHTask, includeSelf = true): SHApproval | undefined {
    let cursor: SHTask | undefined = includeSelf ? task : (task.parentId ? this.state.tasks.find((item) => item.id === task.parentId) : undefined);
    while (cursor) {
      const approval = this.state.approvals.find((item) => item.id === cursor?.approvalId) || this.state.approvals.find((item) => item.taskId === cursor?.id);
      if (approval) return approval;
      cursor = cursor.parentId ? this.state.tasks.find((item) => item.id === cursor?.parentId) : undefined;
    }
    return undefined;
  }

  private approvalReady(task: SHTask) {
    if (!task.requiresApproval) return true;
    const approval = this.state.approvals.find((item) => item.id === task.approvalId) || this.state.approvals.find((item) => item.taskId === task.id);
    if (approval?.status === 'approved') return true;
    const inherited = this.inheritedApproval(task, false);
    return inherited?.status === 'approved';
  }

  private approvalRejected(task: SHTask) {
    if (!task.requiresApproval) return false;
    const approval = this.state.approvals.find((item) => item.id === task.approvalId) || this.state.approvals.find((item) => item.taskId === task.id);
    if (approval?.status === 'rejected') return true;
    return this.inheritedApproval(task, false)?.status === 'rejected';
  }

  // ------------------------------------------------------------------------
  // HTTP gateway (browser and local MCP server)
  // ------------------------------------------------------------------------

  async handle(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<void> {
    try {
      const method = req.method || 'GET';
      if (!['GET', 'POST'].includes(method)) throw new SHError(405, 'Método não permitido.');
      if (pathname === '/api/software-house/mcp') {
        if (method !== 'POST') throw new SHError(405, 'Método não permitido.');
        if (!tokensEqual(headerValue(req.headers[SH_MCP_TOKEN_HEADER]), this.options.mcpToken)) throw new SHError(403, 'Token MCP inválido.');
        const body = await this.readJson(req);
        const tool = str(body.tool, 80);
        if (!SH_QUEUE_TOOLS.includes(tool as SHMcpTool)) throw new SHError(404, 'Ferramenta desconhecida.');
        const result = await this.callTool(tool as SHMcpTool, obj(body.args));
        json(res, 200, { result }); return;
      }
      if (pathname === '/api/software-house' && method === 'GET') {
        json(res, 200, { enabled: true, ...this.view() }); return;
      }
      if (method !== 'POST') throw new SHError(405, 'Método não permitido.');
      if (!tokensEqual(headerValue(req.headers[CHAT_TOKEN_HEADER]), this.options.token)) throw new SHError(403, 'Atualize a página e tente novamente.');
      const body = await this.readJson(req);
      if (pathname === '/api/software-house/chat') {
        const session = await this.ensureSession('alex');
        json(res, 200, session); return;
      }
      const approvalRoute = /^\/api\/software-house\/approvals\/([A-Za-z0-9_-]+)$/.exec(pathname);
      if (approvalRoute) {
        const decision = String(body.decision);
        if (!['approved', 'rejected'].includes(decision)) throw new SHError(400, 'Informe approved ou rejected.');
        const approval = this.decideApproval(approvalRoute[1], decision as 'approved' | 'rejected', str(body.note, 2000));
        json(res, 200, approval); return;
      }
      const abortRoute = /^\/api\/software-house\/tasks\/([A-Za-z0-9_-]+)\/abort$/.exec(pathname);
      if (abortRoute) {
        await this.abortTask(abortRoute[1]); json(res, 200, { ok: true }); return;
      }
      const retryRoute = /^\/api\/software-house\/tasks\/([A-Za-z0-9_-]+)\/retry$/.exec(pathname);
      if (retryRoute) {
        json(res, 200, this.resumeTask(retryRoute[1])); return;
      }
      const deliverRoute = /^\/api\/software-house\/projects\/([A-Za-z0-9_-]+)\/deliver$/.exec(pathname);
      if (deliverRoute) {
        json(res, 200, await this.deliverProjectOwner(deliverRoute[1])); return;
      }
      const archiveRoute = /^\/api\/software-house\/projects\/([A-Za-z0-9_-]+)\/archive$/.exec(pathname);
      if (archiveRoute) {
        json(res, 200, this.archiveProjectOwner(archiveRoute[1])); return;
      }
      if (pathname === '/api/software-house/settings') {
        if (typeof body.pauseDispatch === 'boolean') this.state.settings.pauseDispatch = body.pauseDispatch;
        if (typeof body.enabled === 'boolean') this.state.settings.enabled = body.enabled;
        if (typeof body.autoDeploy === 'boolean') this.state.settings.autoDeploy = body.autoDeploy;
        if (body.maxConcurrent !== undefined) {
          const value = Number(body.maxConcurrent);
          if (!Number.isFinite(value) || value < 1 || value > 8) throw new SHError(400, 'maxConcurrent deve ficar entre 1 e 8.');
          this.state.settings.maxConcurrent = Math.trunc(value);
        }
        if (body.maxAttempts !== undefined) {
          const value = Number(body.maxAttempts);
          if (!Number.isFinite(value) || value < 1 || value > 10) throw new SHError(400, 'maxAttempts deve ficar entre 1 e 10.');
          this.state.settings.maxAttempts = Math.trunc(value);
        }
        if (body.taskTimeoutMs !== undefined) {
          const value = Number(body.taskTimeoutMs);
          if (!Number.isFinite(value) || value < 30_000 || value > 3_600_000) throw new SHError(400, 'taskTimeoutMs deve ficar entre 30 segundos e 60 minutos.');
          this.state.settings.taskTimeoutMs = Math.trunc(value);
        }
        this.save();
        this.event('settings.updated', `${this.state.settings.pauseDispatch ? 'Despacho pausado pelo proprietário.' : 'Configuração operacional atualizada.'} Deploy automático: ${this.state.settings.autoDeploy ? 'ativado (autorização permanente de publicação)' : 'desativado'}.`);
        this.requestTick();
        json(res, 200, { settings: this.state.settings }); return;
      }
      throw new SHError(404, 'Página não encontrada.');
    } catch (error) {
      if (error instanceof SHError) { json(res, error.status, { error: error.message }); return; }
      json(res, 503, { error: 'A operação da Software House está indisponível no momento.' });
    }
  }

  private async readJson(req: IncomingMessage): Promise<Obj> {
    if (!headerValue(req.headers['content-type'])?.toLowerCase().startsWith('application/json')) throw new SHError(415, 'Envie JSON.');
    const result = await readBody(req, 256 * 1024);
    if (!result.ok) throw new SHError(413, 'Pedido muito grande.');
    try { return obj(JSON.parse(result.body.toString('utf8'))); } catch { throw new SHError(400, 'Pedido inválido.'); }
  }

  private decideApproval(id: string, decision: 'approved' | 'rejected', note: string): SHApproval {
    const approval = this.state.approvals.find((item) => item.id === id);
    if (!approval) throw new SHError(404, 'Aprovação não encontrada.');
    if (approval.status !== 'pending') throw new SHError(409, 'Esta aprovação já foi decidida.');
    approval.status = decision; approval.decidedBy = 'owner'; approval.decidedAt = this.now(); if (note) approval.note = note;
    this.event('approval.decided', `${approval.action}: ${decision}${note ? ` — ${note}` : ''}`, { projectId: approval.projectId, taskId: approval.taskId, data: { approvalId: approval.id } });
    if (approval.taskId) {
      const task = this.state.tasks.find((item) => item.id === approval.taskId);
      if (task && task.ownerReviewApprovalId === approval.id) {
        this.applyOwnerReviewDecision(task, approval);
      } else if (task && decision === 'rejected') { task.blockedReason = 'Aprovação rejeitada pelo proprietário.'; task.updatedAt = this.now(); }
    }
    this.save(); this.requestTick();
    return approval;
  }

  /** The owner's decision on "Validar entrega revisada" is final for that review. */
  private applyOwnerReviewDecision(task: SHTask, approval: SHApproval): boolean {
    if (task.status !== 'review' || task.ownerReviewApprovalId !== approval.id) return false;
    const now = this.now();
    const note = approval.note ? ` — ${approval.note}` : '';
    if (approval.status === 'approved') {
      task.status = 'done'; task.completedAt = now; task.reviewedAt = now; task.progress = 100;
      task.reviewNote = `${approval.action}: aprovado pelo proprietário${note}`;
      delete task.ownerReviewApprovalId; delete task.lastError; delete task.reviewNudgeAt; task.reviewNudges = 0; task.updatedAt = now;
      this.event('task.approved', `${task.id} concluída pela aprovação do proprietário.`, { agentId: task.reviewerId, projectId: task.projectId, taskId: task.id });
    } else {
      task.status = 'ready'; task.reviewNote = `${approval.action}: rejeitado pelo proprietário${note}`;
      delete task.ownerReviewApprovalId; delete task.lastError; delete task.reviewNudgeAt; task.reviewNudges = 0; task.reviewedAt = undefined; task.updatedAt = now;
      this.event('task.rejected', `${task.id} devolvida ao responsável pela rejeição do proprietário.`, { agentId: task.assigneeId, projectId: task.projectId, taskId: task.id });
    }
    this.save();
    return true;
  }

  /** Apply owner decisions recorded before this recovery existed (or between ticks). */
  private reconcileOwnerReviewDecisions(): void {
    for (const task of this.state.tasks.filter((item) => item.status === 'review' && item.ownerReviewApprovalId)) {
      const approval = this.state.approvals.find((item) => item.id === task.ownerReviewApprovalId);
      if (approval && (approval.status === 'approved' || approval.status === 'rejected')) this.applyOwnerReviewDecision(task, approval);
    }
  }

  /** Owner override: resume a blocked task, granting one extra attempt if needed. */
  private resumeTask(taskId: string): SHTask {
    const task = this.task(taskId);
    if (['done', 'cancelled'].includes(task.status)) throw new SHError(409, 'A tarefa já foi encerrada.');
    if (task.status !== 'blocked') throw new SHError(409, 'A tarefa não está bloqueada.');
    // The owner's configured default can raise the retry limit (never lower an existing one).
    task.maxAttempts = Math.max(task.maxAttempts, task.attempt + 1, this.state.settings.maxAttempts);
    task.status = 'ready'; delete task.progress;
    delete task.blockedReason; delete task.lastError; delete task.retryAt; delete task.startedAt;
    delete task.reviewNudges; delete task.reviewNudgeAt; delete task.ownerReviewApprovalId;
    task.updatedAt = this.now();
    this.event('task.owner_retry', `${task.title} retomada pelo proprietário (limite de ${task.maxAttempts} tentativas).`, { agentId: task.assigneeId, projectId: task.projectId, taskId: task.id });
    this.save(); this.requestTick();
    return task;
  }

  /**
   * Owner-authorized delivery: close the project now, cancelling every open task and
   * recording the real deploy/QA status. The owner decides when QA is no longer a gate.
   */
  /** Owner can archive a completed project; the delivery and site stay intact. */
  private archiveProjectOwner(projectId: string): SHProject {
    const project = this.project(projectId);
    if (project.status === 'archived') return project;
    if (project.status !== 'completed') throw new SHError(409, 'Conclua a entrega antes de arquivar o projeto.');
    project.status = 'archived'; project.updatedAt = this.now();
    this.event('project.archived', `Projeto ${project.title} arquivado pelo proprietário.`, { projectId: project.id });
    this.save(); this.requestTick();
    return project;
  }

  private async deliverProjectOwner(projectId: string): Promise<SHProject> {
    const project = this.project(projectId);
    if (project.status === 'archived') throw new SHError(409, 'Restaure o projeto antes de entregar.');
    const open = this.state.tasks.filter((task) => task.projectId === project.id && !['done', 'cancelled'].includes(task.status));
    for (const task of open) {
      // Clear any running/waiting turn, not only in_progress ones; otherwise the agent's
      // last task can leave a residual "Aguardando" state after the owner closes the project.
      const session = this.options.workbench.findEmployeeSession(task.assigneeId);
      if (session) { try { await this.options.workbench.abortEmployee(session.id); } catch { /* already idle */ } }
      task.status = 'cancelled';
      task.blockedReason = 'Encerrada pela entrega autorizada pelo proprietário.';
      task.updatedAt = this.now();
    }
    project.status = 'completed'; project.updatedAt = this.now();
    project.delivery = await this.buildDelivery(project);
    this.event('project.delivery', `Projeto ${project.title} entregue pelo proprietário; site: ${project.url || 'não informado'} (deploy: ${project.delivery.deployStatus}); tarefas abertas encerradas.`, { projectId: project.id, data: { approval: 'owner', openTasks: open.length } });
    this.save(); this.requestTick();
    return project;
  }

  private async abortTask(taskId: string) {
    const task = this.state.tasks.find((item) => item.id === taskId);
    if (!task) throw new SHError(404, 'Tarefa não encontrada.');
    if (['done', 'cancelled'].includes(task.status)) throw new SHError(409, 'A tarefa já foi encerrada.');
    const session = this.options.workbench.findEmployeeSession(task.assigneeId);
    if (session) {
      try { await this.options.workbench.abortEmployee(session.id); } catch { /* already idle */ }
    }
    task.status = 'blocked'; task.blockedReason = 'Interrompida pelo proprietário.'; task.lastError = task.blockedReason;
    task.updatedAt = this.now();
    this.event('task.aborted', `${task.id} interrompida pelo proprietário.`, { agentId: task.assigneeId, projectId: task.projectId, taskId: task.id });
    this.save();
  }

  /** An employee is temporarily unavailable for the minimum team when its session is gone. */
  private agentTemporarilyUnavailable(agentId: string): boolean {
    const session = this.options.workbench.findEmployeeSession(agentId);
    if (!session) return true;
    const state = this.options.engine.snapshot().agents.find((agent) => agent.sessionId === session.id)?.state;
    return state === 'error' || state === 'disconnected' || state === 'unknown';
  }

  /** Working means an in-progress task, a pending review as reviewer, or a live session state. */
  private isAgentWorking(agentId: string): boolean {
    if (this.state.tasks.some((task) => task.assigneeId === agentId && task.status === 'in_progress')) return true;
    if (this.state.tasks.some((task) => task.status === 'review' && this.reviewerOf(task) === agentId)) return true;
    const session = this.options.workbench.findEmployeeSession(agentId);
    if (!session) return false;
    const live = this.options.engine.snapshot().agents.find((agent) => agent.sessionId === session.id);
    return Boolean(live && ['working', 'planning', 'meeting', 'reviewing', 'testing'].includes(live.state));
  }

  /** Working agents in desk order: active tasks first, pending reviews next, then roster order. */
  private workingAgentIds(): string[] {
    const inProgress = new Set(this.state.tasks.filter((task) => task.status === 'in_progress').map((task) => task.assigneeId));
    const reviews = new Set(this.state.tasks.filter((task) => task.status === 'review').map((task) => this.reviewerOf(task)).filter((id): id is string => Boolean(id)));
    const score = (id: string) => (inProgress.has(id) ? 2 : 0) + (reviews.has(id) ? 1 : 0);
    return SH_AGENTS.filter((agent) => this.isAgentWorking(agent.id))
      .sort((a, b) => score(b.id) - score(a.id) || SH_AGENTS.findIndex((agent) => agent.id === a.id) - SH_AGENTS.findIndex((agent) => agent.id === b.id))
      .map((agent) => agent.id);
  }

  /** The ten desks belong to working agents only; overflow working agents stay home. */
  private workingOfficeIds(): string[] {
    return this.workingAgentIds().filter((id) => !this.agentTemporarilyUnavailable(id)).slice(0, DESK_COUNT);
  }

  /**
   * Idle agents may visit the lounge (not a desk), at most two at a time. A manual
   * set_workplace('office') adds a visitor; a rotating short window adds one or two
   * occasional visitors. Working agents are never in this list.
   */
  private visitorIds(): string[] {
    const working = new Set(this.workingAgentIds());
    const unavailable = (id: string) => this.agentTemporarilyUnavailable(id);
    const manual = SH_AGENTS
      .filter((agent) => !working.has(agent.id) && this.state.workplaces?.[agent.id] === 'office' && !unavailable(agent.id))
      .map((agent) => agent.id);
    const auto = this.options.loungeVisits === false ? [] : loungeVisitorsAt(
      SH_AGENTS.filter((agent) => !working.has(agent.id) && !manual.includes(agent.id) && !unavailable(agent.id)).map((agent) => agent.id),
      this.now(),
      Math.max(0, LOUNGE_VISITOR_LIMIT - manual.length),
    );
    return [...new Set([...manual, ...auto])].slice(0, LOUNGE_VISITOR_LIMIT);
  }

  /**
   * Presence policy: working agents take desks (home only when all 10 are occupied);
   * idle agents stay home except occasional lounge visitors. No permanent minimum team
   * or forced manager presence.
   */
  private workplaceOf(agentId: string): 'office' | 'home' {
    if (!shAgent(agentId)) return 'home';
    if (this.workingOfficeIds().includes(agentId)) return 'office';
    if (this.workingAgentIds().includes(agentId)) return 'home';
    if (this.visitorIds().includes(agentId)) return 'office';
    return 'home';
  }

  private officeAgents(): SHSeedAgent[] {
    return this.workingOfficeIds().map((id) => shAgent(id)).filter((agent): agent is SHSeedAgent => Boolean(agent));
  }

  private deskFor(agentId: string): number {
    const index = this.workingOfficeIds().indexOf(agentId);
    return index >= 0 && index < DESK_COUNT ? index : -1;
  }

  /** Ensure all 23 company employees have a persistent Workbench/OpenCode session. */
  private async ensureRoster(): Promise<void> {
    for (const agent of SH_AGENTS) {
      if (this.options.workbench.findEmployeeSession(agent.id)) continue;
      try { await this.ensureSession(agent.id); } catch { /* runner/config not ready; retry next tick */ }
    }
  }

  /**
   * Mirror the task board into the 3D engine: real company state, department color, current
   * task and a persistent managed flag. The task board is authoritative for employees.
   */
  private syncOfficeRoster(): void {
    for (const status of this.agentStatuses()) {
      const agent = shAgent(status.agentId);
      const session = this.options.workbench.findEmployeeSession(status.agentId);
      if (!agent || !session) continue;
      const department = shDepartment(agent.department);
      // The AI Software House task board is authoritative for why the employee waits:
      // blocked reason, pending approval, child tasks or dependencies. Do not collapse all
      // of them into a generic 'software-house.permission' label.
      const waiting = status.state === 'waiting' || status.state === 'blocked' || status.officeState === 'waiting';
      const workplace = this.workplaceOf(agent.id);
      this.options.engine.patchManaged(session.id, {
        managed: true,
        state: status.state === 'blocked' ? 'blocked' : waiting ? 'waiting' : status.state,
        stateReason: status.waitingReason || (waiting ? 'Aguardando liberação de tarefa.' : status.currentTask || (['working', 'planning', 'reviewing', 'testing'].includes(status.officeState || '') ? 'Sessão ativa no OpenCode' : 'software-house.task')),
        currentTask: status.currentTask ?? null,
        waitingFor: status.waitingFor,
        blocking: status.blocking,
        role: agent.role,
        department: department?.short ?? agent.department,
        workplace,
        deskIndex: workplace === 'office' ? this.deskFor(agent.id) : -1,
        ...(department?.color ? { color: department.color } : {}),
      });
    }
  }

  private async ensureSession(agentId: string): Promise<WorkSession> {
    const session = await this.options.workbench.ensureEmployeeSession(agentId);
    const existing = this.state.sessions.find((item) => item.agentId === agentId);
    if (!existing || existing.sessionId !== session.id) {
      if (existing) existing.sessionId = session.id;
      else this.state.sessions.push({ agentId, sessionId: session.id, hidden: Boolean(session.hidden), createdAt: session.createdAt });
      this.save();
    }
    return session;
  }

  // ------------------------------------------------------------------------
  // Dispatcher
  // ------------------------------------------------------------------------

  private requestTick() {
    if (this.closed || this.queuedTick) return;
    if ((this.options.tickMs ?? 2500) === 0) return;
    this.queuedTick = setTimeout(() => {
      this.queuedTick = undefined;
      void this.tick();
    }, 120);
    this.queuedTick.unref?.();
  }

  /** Public for tests and mutations; the interval uses the same method. */
  async tick(): Promise<void> {
    if (this.closed || this.ticking) return;
    this.ticking = true;
    this.statusCache.clear();
    try {
      // The 23 employees are persistent members of the office, not lazy extras. Create any
      // missing company session as soon as the runner is ready (Alex remains the visible one).
      if (!this.state.settings.enabled) return;
      await this.ensureRoster();
      await this.reconcileActive();
      if (!this.state.settings.pauseDispatch) {
        this.resolveSupersededBlockedChildren();
        this.recoverStuckManagerReviews();
        await this.reconcileProjectUrlDrift();
        this.transitionWaiting();
        await this.escalateBlockedChildren();
        this.reconcileOwnerReviewDecisions();
        await this.nudgeReviews();
        await this.ensureDeployBeforePostdeploy();
        this.ensureSpecialistRouting();
        await this.ensureDeployRouting();
        this.ensureOwnerBlockers();
        this.promoteApprovedWaiting();
        await this.recoverStaleBusySessions();
        await this.dispatchReady();
        await this.ensureWebPipeline();
      }
      await this.refreshUsage();
      this.syncOfficeRoster();
    } finally { this.ticking = false; }
  }

  private async reconcileActive() {
    const now = this.now();
    for (const task of this.state.tasks.filter((item) => item.status === 'in_progress')) {
      if (!task.startedAt) { task.startedAt = now; continue; }
      const timedOut = now - task.startedAt > this.state.settings.taskTimeoutMs;
      const status = timedOut ? 'idle' : await this.agentStatus(task.assigneeId);
      if (status === undefined) continue;
      const children = this.childrenOf(task.id);
      const openChildren = children.filter((child) => !['done', 'cancelled'].includes(child.status));
      let handoff = false;
      // A manager who has already delegated often keeps polling instead of ending the
      // turn. Free its concurrency slot after a grace period; it will be reactivated
      // when the children finish. This is loop prevention, not a task failure.
      if (status !== 'idle' && !timedOut && children.length && openChildren.length) {
        const latestChildAt = Math.max(...children.map((child) => child.createdAt));
        if (now - latestChildAt > (this.options.managerHandoffMs ?? 45_000)) {
          const session = this.options.workbench.findEmployeeSession(task.assigneeId);
          if (session) {
            try { await this.options.workbench.abortEmployee(session.id); handoff = true; } catch { /* already idle */ }
          }
        }
      }
      if (status !== 'idle' && !handoff) {
        if (!timedOut) continue;
        const session = this.options.workbench.findEmployeeSession(task.assigneeId);
        if (session) { try { await this.options.workbench.abortEmployee(session.id); } catch { /* already idle */ } }
      }
      if (timedOut) {
        this.event('task.timeout', `${task.id} excedeu ${Math.round(this.state.settings.taskTimeoutMs / 60000)} min.`, { agentId: task.assigneeId, projectId: task.projectId, taskId: task.id });
      }
      if (handoff) {
        task.status = 'waiting'; delete task.blockedReason; task.updatedAt = now;
        this.event('task.handoff', `${task.id}: turno do gestor encerrado para liberar as tarefas-filhas.`, { agentId: task.assigneeId, projectId: task.projectId, taskId: task.id });
        continue;
      }
      if (!timedOut && children.length) {
        if (openChildren.length) {
          task.status = 'waiting'; delete task.blockedReason; task.updatedAt = now;
          this.event('task.waiting', `${task.id} aguardando ${openChildren.length} tarefa(s)-filha(s).`, { agentId: task.assigneeId, projectId: task.projectId, taskId: task.id });
        } else {
          // The manager's children are done. Reactivate the manager to review/complete,
          // but bound this to three review dispatches. After that, auto-submit the parent
          // for the manager's manager, instead of looping forever and eventually timing out.
          const manager = shAgent(task.assigneeId);
          const managerReviewNudges = task.reviewNudges || 0;
          if (managerReviewNudges >= 3 && manager?.managerId) {
            this.submitManagerReview(task, children, manager.managerId, 'Revisão automática após três ciclos do gestor sem fechamento');
            continue;
          }
          task.reviewNudges = managerReviewNudges + 1; task.reviewNudgeAt = now;
          task.status = 'ready'; delete task.blockedReason; task.updatedAt = now;
          this.event('task.ready', `${task.id} pronta para revisão das tarefas-filhas (ciclo ${task.reviewNudges}/3).`, { agentId: task.assigneeId, projectId: task.projectId, taskId: task.id });
        }
        continue;
      }
      if (!timedOut && children.length === 0) {
        // fall through to an undelivered failure
      }
      const providerFailure = timedOut ? undefined : this.providerFailureFor(task.assigneeId);
      const failure = timedOut ? 'Tempo limite da tarefa excedido.' : providerFailure || 'A sessão terminou sem chamar complete_task.';
      if (this.state.settings.autoRetry && task.attempt < task.maxAttempts) {
        task.status = 'ready'; task.lastError = failure; task.retryAt = now + this.retryDelay(task.attempt); task.updatedAt = now;
        this.event('task.retry', `${task.id} retornará à fila: ${failure}`, { agentId: task.assigneeId, projectId: task.projectId, taskId: task.id });
      } else {
        task.status = 'blocked'; task.blockedReason = failure; task.lastError = failure; task.updatedAt = now;
        this.event('task.blocked', `${task.id} bloqueada: ${failure}`, { agentId: task.assigneeId, projectId: task.projectId, taskId: task.id });
      }
    }
  }

  private transitionWaiting() {
    const now = this.now();
    for (const task of this.state.tasks.filter((item) => item.status === 'waiting')) {
      if (this.approvalRejected(task)) {
        task.status = 'blocked'; task.blockedReason = 'Aprovação rejeitada pelo proprietário.'; task.updatedAt = now; continue;
      }
      if (!this.approvalReady(task)) continue;
      if (!this.dependenciesDone(task)) continue;
      const children = this.childrenOf(task.id);
      if (children.some((child) => !['done', 'cancelled'].includes(child.status))) continue;
      task.status = 'ready'; delete task.blockedReason; task.updatedAt = now;
      this.event('task.ready', `${task.id} pronta para execução.`, { agentId: task.assigneeId, projectId: task.projectId, taskId: task.id });
      const cancelled = task.dependencies.filter((id) => this.task(id)?.status === 'cancelled');
      if (cancelled.length) {
        this.event('task.dependency_released', `${task.id} liberada: dependência cancelada (${cancelled.join(', ')}) não bloqueia mais a execução.`, { agentId: task.assigneeId, projectId: task.projectId, taskId: task.id });
      }
    }
  }

  /**
   * A ready task can be starved when its employee's OpenCode session is still busy with an
   * earlier timed-out turn, while no task is in_progress for that agent. After a grace
   * period, abort that stale turn so the task can be dispatched. Never abort a session
   * that is waiting for an owner permission/question.
   */
  private async recoverStaleBusySessions(): Promise<void> {
    const now = this.now();
    const threshold = this.options.staleBusyMs ?? 60_000;
    const readyAgents = new Set<string>();
    for (const task of this.state.tasks.filter((item) => item.status === 'ready')) {
      if (task.retryAt && task.retryAt > now) continue;
      if (!this.approvalReady(task) || !this.dependenciesDone(task)) continue;
      readyAgents.add(task.assigneeId);
    }
    for (const agentId of [...this.staleBusySince.keys()]) {
      if (!readyAgents.has(agentId)) this.staleBusySince.delete(agentId);
    }
    for (const agentId of readyAgents) {
      if (this.state.tasks.some((item) => item.assigneeId === agentId && item.status === 'in_progress')) {
        this.staleBusySince.delete(agentId);
        continue;
      }
      // A rejected/missing long-lived approval can also hold a ready task back; that is
      // intentional until the owner decides.
      const session = this.options.workbench.findEmployeeSession(agentId);
      if (!session) { this.staleBusySince.delete(agentId); continue; }
      const status = await this.agentStatus(agentId);
      if (status !== 'busy') { this.staleBusySince.delete(agentId); continue; }
      const since = this.staleBusySince.get(agentId) ?? now;
      this.staleBusySince.set(agentId, since);
      if (now - since < threshold) continue;
      if (await this.options.workbench.hasPendingOwnerInput?.(session.id)) continue;
      try {
        await this.options.workbench.abortEmployee(session.id);
        this.statusCache.delete(agentId);
        this.staleBusySince.delete(agentId);
        this.event('task.stale_session_aborted', `${shAgent(agentId)?.name || agentId} continuava ocupado sem tarefa ativa; sessão interrompida para despachar ${agentId}.`, { agentId });
        this.save();
      } catch { /* keep it recorded and retry on the next tick */ }
    }
  }

  private async nudgeReviews() {
    const now = this.now();
    const groups = new Map<string, SHTask[]>();
    for (const task of this.state.tasks.filter((item) => item.status === 'review')) {
      const reviewer = this.reviewerOf(task);
      if (!reviewer || !shAgent(reviewer)) continue;
      const list = groups.get(reviewer) || [];
      list.push(task); groups.set(reviewer, list);
    }
    for (const [reviewer, all] of groups) {
      const topReviewer = !shAgent(reviewer)?.managerId;
      for (const task of all) if ((task.reviewNudges || 0) >= 3 && !task.ownerReviewApprovalId) {
        // Escalation instead of an infinite review loop: Marina -> Alex -> owner.
        // The top reviewer has no manager; hand the decision to the owner through a
        // pending Software House approval and stop automatic nudges for this task.
        const manager = shAgent(reviewer)?.managerId;
        if (manager && manager !== reviewer && shAgent(manager)) {
          task.reviewerId = manager; task.reviewNudges = 0; delete task.reviewNudgeAt; delete task.lastError; task.updatedAt = now;
          this.event('task.review_escalated', `${task.id} escalado de ${shAgent(reviewer)?.name || reviewer} para ${shAgent(manager)?.name || manager} após três avisos.`, { agentId: manager, projectId: task.projectId, taskId: task.id });
          this.save();
        } else if (topReviewer) {
          const approval = this.createApproval(reviewer, task.projectId, task.id, 'Validar entrega revisada', `${shAgent(reviewer)?.name || reviewer} não concluiu a revisão de "${task.title}" após três avisos. Decida a validação.`);
          task.ownerReviewApprovalId = approval.id;
          task.lastError = 'Revisão do topo não concluída; decisão do proprietário pendente.'; task.updatedAt = now;
          this.event('task.owner_review_needed', `${task.id} aguarda decisão do proprietário após três avisos de ${shAgent(reviewer)?.name || reviewer}.`, { agentId: reviewer, projectId: task.projectId, taskId: task.id, data: { approvalId: approval.id } });
          this.save();
        }
      }
      const eligible = all.filter((task) => !task.ownerReviewApprovalId
        && ((task.reviewNudges || 0) < 3 && (!task.reviewNudgeAt || now - task.reviewNudgeAt > 90_000))
        || (topReviewer && !task.ownerReviewApprovalId && (!task.reviewNudgeAt || now - task.reviewNudgeAt > (this.options.reviewTurnMs ?? 300_000))));
      // No eligible review task = the review is paused (e.g. owner decision pending).
      // Never abort the reviewer's session in that case: it may be answering the owner.
      if (!eligible.length) continue;
      const status = await this.agentStatus(reviewer);
      if (status !== 'idle') {
        // Same loop-prevention rule as manager delegation: a reviewer can be stuck in a
        // monitoring turn. Only abort when the reviewer has no task actually in_progress;
        // the next tick re-sends the review prompt.
        const busyOwnTask = this.state.tasks.some((item) => item.assigneeId === reviewer && item.status === 'in_progress');
        const lastActivity = Math.max(...all.map((item) => item.reviewNudgeAt || item.updatedAt));
        const promptedAt = this.reviewPromptAt.get(reviewer) || 0;
        // The reviewer is allowed to finish the review turn started by the review prompt.
        // Previously this aborted the session after 45s even while the review was running.
        const activelyReviewing = promptedAt > 0 && now - promptedAt < (this.options.reviewTurnMs ?? 300_000);
        if (!busyOwnTask && !activelyReviewing && now - lastActivity > (this.options.managerHandoffMs ?? 45_000)) {
          const stuck = this.options.workbench.findEmployeeSession(reviewer);
          if (stuck) {
            try {
              await this.options.workbench.abortEmployee(stuck.id);
              this.event('task.review_handoff', `Turno de revisão de ${shAgent(reviewer)?.name || reviewer} interrompido para reenviar a validação.`, { agentId: reviewer });
            } catch { /* already idle */ }
          }
        }
        continue;
      }
      let session: WorkSession;
      try { session = await this.ensureSession(reviewer); } catch { continue; }
      const prompt = this.reviewPrompt(reviewer, all);
      try {
        await this.options.workbench.promptEmployee(session.id, prompt);
        this.lastPromptAt.set(reviewer, now);
        this.reviewPromptAt.set(reviewer, now);
        this.statusCache.set(reviewer, { at: now, status: 'busy' });
        for (const task of all) {
          if ((task.reviewNudges || 0) < 3) task.reviewNudges = (task.reviewNudges || 0) + 1;
          task.reviewNudgeAt = now; task.updatedAt = now;
        }
        this.event('task.review_nudge', `Aviso de revisão enviado a ${shAgent(reviewer)?.name || reviewer} para ${all.length} tarefa(s).`, { agentId: reviewer });
        this.save();
      } catch { /* manager session busy or runner unavailable; retry later */ }
    }
  }

  /** Promote approved deploy/critical tasks that were only waiting for their approval. */
  private promoteApprovedWaiting() {
    const now = this.now();
    for (const task of this.state.tasks) {
      if (task.status !== 'waiting' || !task.requiresApproval) continue;
      if (!this.approvalReady(task) || !this.dependenciesDone(task)) continue;
      if (this.childrenOf(task.id).some((child) => !['done', 'cancelled'].includes(child.status))) continue;
      task.status = 'ready'; delete task.blockedReason; task.updatedAt = now;
      this.event('task.ready', `${task.id} pronta para execução.`, { projectId: task.projectId, taskId: task.id });
    }
  }

  private async dispatchReady() {
    const now = this.now();
    const limit = this.effectiveConcurrency();
    if (this.state.tasks.filter((task) => task.status === 'in_progress').length >= limit) return;
    const candidates = this.state.tasks.filter((task) => task.status === 'ready' && (!task.retryAt || task.retryAt <= now)
      && this.approvalReady(task) && this.dependenciesDone(task));
    // Priority first; then tasks that unblock longer chains (critical path); then FIFO.
    candidates.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
      || this.taskCriticality(b) - this.taskCriticality(a) || a.createdAt - b.createdAt);
    for (const task of candidates) {
      if (this.state.tasks.filter((item) => item.status === 'in_progress').length >= limit) break;
      const substitute = this.substituteFor(task);
      if (substitute) {
        const previous = shAgent(task.assigneeId)?.name || task.assigneeId;
        task.assigneeId = substitute; task.updatedAt = now;
        this.event('task.reassigned', `${task.id} reatribuída de ${previous} (indisponível) para ${shAgent(substitute)?.name || substitute}.`, { agentId: substitute, projectId: task.projectId, taskId: task.id });
        this.save();
      }
      // Waiting for approval/dependencies or awaiting review does not occupy the agent.
      // Only a task actually running (in_progress) blocks another ready task for the same agent.
      const assigned = this.state.tasks.filter((item) => item.assigneeId === task.assigneeId && item.status === 'in_progress');
      if (assigned.some((item) => item.id !== task.id)) continue;
      const status = await this.agentStatus(task.assigneeId);
      if (status !== 'idle') continue;
      const children = this.childrenOf(task.id);
      if (children.some((child) => !['done', 'cancelled'].includes(child.status))) continue;
      await this.dispatchTask(task, now);
    }
  }

  /** Adaptive concurrency: fewer parallel sessions while the provider is unstable. */
  private effectiveConcurrency(): number {
    const base = this.state.settings.maxConcurrent;
    const since = this.now() - 10 * 60_000;
    const failures = this.state.tasks.filter((task) => task.updatedAt >= since && /provedor|provider|rate limit|429|sessão/i.test(task.lastError || '')).length;
    return failures >= 2 ? Math.max(1, base - 1) : base;
  }

  private taskCriticality(task: SHTask): number {
    let score = 0;
    let cursor: SHTask | undefined = task;
    const seen = new Set<string>();
    while (cursor?.parentId && !seen.has(cursor.parentId)) {
      seen.add(cursor.parentId);
      cursor = this.state.tasks.find((item) => item.id === cursor!.parentId);
      if (!cursor || ['done', 'cancelled'].includes(cursor.status)) break;
      score += 1;
    }
    return score;
  }

  private substituteFor(task: SHTask): string | undefined {
    const current = shAgent(task.assigneeId);
    if (!current || !this.agentTemporarilyUnavailable(current.id)) return undefined;
    const candidates = SH_AGENTS.filter((agent) => agent.id !== current.id && agent.managerId === current.managerId
      && shDepartment(agent.id) === shDepartment(current.id) && !this.agentTemporarilyUnavailable(agent.id));
    return candidates[0]?.id;
  }

  private retryDelay(attempt: number, base = 30_000): number {
    return Math.min(10 * 60_000, base * 2 ** Math.max(0, attempt - 1));
  }

  private providerFailureFor(agentId: string): string | undefined {
    const session = this.options.workbench.findEmployeeSession(agentId);
    if (!session) return undefined;
    const agent = this.options.engine.snapshot().agents.find((item) => item.sessionId === session.id && item.kind === 'main');
    const kind = agent?.lastError?.kind || '';
    return /provider|rate|429|timeout/i.test(kind) ? `Falha do provedor (${kind}): a tarefa retornará com backoff exponencial.` : undefined;
  }

  private async dispatchTask(task: SHTask, now: number) {
    const agent = shAgent(task.assigneeId);
    if (!agent) { task.status = 'blocked'; task.blockedReason = 'Agente responsável desconhecido.'; task.updatedAt = now; return; }
    let session: WorkSession;
    try { session = await this.ensureSession(agent.id); }
    catch {
      task.retryAt = now + this.retryDelay(Math.max(1, task.attempt)); task.lastError = 'Sessão do agente indisponível.'; task.updatedAt = now;
      this.event('task.dispatch_deferred', `${task.id} aguarda a sessão de ${agent.name}.`, { agentId: agent.id, projectId: task.projectId, taskId: task.id });
      this.save(); return;
    }
    task.status = 'in_progress'; task.sessionId = session.id; task.startedAt = now; task.attempt += 1; task.updatedAt = now;
    delete task.retryAt; delete task.blockedReason;
    const prompt = this.taskPrompt(task, agent);
    try {
      await this.options.workbench.promptEmployee(session.id, prompt);
      this.lastPromptAt.set(agent.id, now);
      this.statusCache.set(agent.id, { at: now, status: 'busy' });
      this.event('task.dispatched', `${agent.name} assumiu ${task.id}.`, { agentId: agent.id, projectId: task.projectId, taskId: task.id });
      this.save();
    } catch {
      task.status = 'ready'; task.retryAt = now + this.retryDelay(task.attempt, 20_000); task.lastError = 'Não foi possível despachar para o OpenCode.'; task.updatedAt = now;
      this.save();
    }
  }

  /**
   * Web delivery safety net: a web project that has closed all tasks but never got a
   * deploy/publish task gets one; when the deploy is done, the build is verified and the
   * final delivery is registered automatically. No owner click is needed for a normal path.
   */
  /**
   * Deploy belongs to the DevOps specialist. When a lead (e.g. Bruno) receives the deploy
   * task and creates no DevOps child, or when retries duplicate the deploy, route it to
   * Felipe and cancel the duplicate. The parent stays as the review/coordination task.
   */
  private async ensureDeployRouting(): Promise<void> {
    const devops = new Set(SH_AGENTS.filter((agent) => agent.department === 'infrastructure-ops').map((agent) => agent.id));
    for (const project of this.state.projects.filter((item) => item.status === 'active')) {
      this.inferProjectUrl(project);
      const open = () => this.state.tasks.filter((task) => task.projectId === project.id && task.phase === 'deploy' && !['done', 'cancelled'].includes(task.status));
      const liveDevOps = this.state.tasks.filter((task) => task.projectId === project.id && task.phase === 'deploy' && devops.has(task.assigneeId) && ['ready', 'in_progress'].includes(task.status));
      if (liveDevOps.length) {
        const isAncestor = (task: SHTask, node: SHTask) => {
          let cursor: SHTask | undefined = node;
          const seen = new Set<string>();
          while (cursor && !seen.has(cursor.id)) {
            seen.add(cursor.id);
            if (cursor.id === task.id) return true;
            cursor = cursor.parentId ? this.state.tasks.find((item) => item.id === cursor!.parentId) : undefined;
          }
          return false;
        };
        for (const task of open()) {
          if (liveDevOps.some((live) => !isAncestor(task, live)) && !this.childrenOf(task.id).some((child) => !['done', 'cancelled'].includes(child.status))) {
            task.status = 'cancelled'; task.blockedReason = 'Substituída pelo caminho DevOps já em execução.'; task.updatedAt = this.now();
            this.event('task.superseded', `Deploy ${task.title} cancelado; já existe um caminho DevOps ativo (${liveDevOps.map((live) => live.id).join(', ')}).`, { projectId: project.id, taskId: task.id });
          }
        }
        this.save();
      }
      const groups = new Map<string, SHTask[]>();
      for (const task of open()) {
        const key = task.parentId || '';
        groups.set(key, [...(groups.get(key) || []), task]);
      }
      for (const group of groups.values()) {
        if (group.length < 2) continue;
        const keep = [...group].sort((a, b) => b.createdAt - a.createdAt || group.indexOf(b) - group.indexOf(a))[0];
        for (const old of group.filter((task) => task.id !== keep.id)) {
          if (this.childrenOf(old.id).some((child) => !['done', 'cancelled'].includes(child.status))) continue;
          const session = this.options.workbench.findEmployeeSession(old.assigneeId);
          if (session) { try { await this.options.workbench.abortEmployee(session.id); } catch { /* already idle */ } }
          old.status = 'cancelled'; old.blockedReason = `Substituída por ${keep.id} (${keep.title}).`; old.updatedAt = this.now();
          this.event('task.superseded', `Deploy duplicado ${old.title} cancelado; mantida a tentativa ${keep.id}.`, { projectId: project.id, taskId: old.id });
        }
      }
      for (const task of open()) {
        if (devops.has(task.assigneeId)) continue;
        const devopsChild = this.childrenOf(task.id).find((child) => child.phase === 'deploy' && devops.has(child.assigneeId) && !['done', 'cancelled'].includes(child.status));
        if (devopsChild) {
          if (task.status === 'ready' || task.status === 'in_progress') {
            if (task.status === 'in_progress') {
              const session = this.options.workbench.findEmployeeSession(task.assigneeId);
              if (session) { try { await this.options.workbench.abortEmployee(session.id); } catch { /* already idle */ } }
            }
            task.status = 'waiting'; delete task.blockedReason; task.updatedAt = this.now();
          }
          continue;
        }
        if (task.status === 'in_progress') {
          const session = this.options.workbench.findEmployeeSession(task.assigneeId);
          if (session) { try { await this.options.workbench.abortEmployee(session.id); } catch { /* already idle */ } }
        }
        this.routeDeployToDevOps(task);
      }
      this.save();
    }
  }

  /**
   * Phase owners are the natural executors. A lead's task (Rafael, Sofia, Bruno) gets a
   * specialist child for the phase owner, with the lead as reviewer; the lead stays free
   * to review/coordinate instead of being the bottleneck. Deploy is handled separately.
   */
  /** A post-deploy validation only starts after its deploy is done; otherwise deploy first. */
  private async ensureDeployBeforePostdeploy(): Promise<void> {
    for (const project of this.state.projects.filter((item) => item.status === 'active' && (item.url || item.repo))) {
      const post = this.state.tasks.filter((task) => task.projectId === project.id && task.phase === 'postdeploy' && !['done', 'cancelled'].includes(task.status));
      if (!post.length) continue;
      const deployDone = this.state.tasks.some((task) => task.projectId === project.id && task.phase === 'deploy' && task.status === 'done');
      if (deployDone) continue;
      for (const task of post.filter((item) => {
        const parent = item.parentId ? this.state.tasks.find((candidate) => candidate.id === item.parentId) : undefined;
        return !parent || parent.phase !== 'postdeploy';
      })) {
        for (const child of this.childrenOf(task.id).filter((item) => item.phase === 'postdeploy' && !['done', 'cancelled'].includes(item.status))) {
          const session = this.options.workbench.findEmployeeSession(child.assigneeId);
          if (session) { try { await this.options.workbench.abortEmployee(session.id); } catch { /* already idle */ } }
          child.status = 'cancelled'; child.blockedReason = 'Aguardando o deploy concluir antes da validação pós-publicação.'; child.updatedAt = this.now();
          this.event('task.superseded', `Pós-deploy ${child.title} cancelado: deploy ainda não concluído.`, { projectId: project.id, taskId: child.id });
        }
        if (!this.childrenOf(task.id).some((child) => child.phase === 'deploy' && !['done', 'cancelled'].includes(child.status))) {
          this.routeDeployToDevOps(task);
        }
      }
      this.save();
    }
  }

  private ensureSpecialistRouting(): void {
    const leads = new Set(['rafael', 'sofia', 'bruno']);
    for (const project of this.state.projects.filter((item) => item.status === 'active' && (item.url || item.repo))) {
      const deployDone = this.state.tasks.some((item) => item.projectId === project.id && item.phase === 'deploy' && item.status === 'done');
      for (const task of this.state.tasks.filter((item) => item.projectId === project.id && !['done', 'cancelled', 'deploy'].includes(item.phase) && !['done', 'cancelled'].includes(item.status) && leads.has(item.assigneeId))) {
        // Design and QA are manager-owned: the lead must decompose into parallel
        // specialist children (screens, test suites) before anyone executes. Deploy
        // and post-deploy keep the safety routing that prevents duplicate deploys.
        if (task.phase === 'design' || task.phase === 'test') continue;
        if (task.phase === 'postdeploy' && !deployDone) continue;
        const phase = SH_PHASES.find((item) => item.id === task.phase);
        const target = phase ? shAgent(phase.owner) : undefined;
        if (!target || SH_MANAGEMENT_IDS.includes(target.id) || leads.has(target.id) || target.id === task.assigneeId) continue;
        // Once a specialist child exists (including one already done/approved), the lead
        // owns the review/closeout. Only a cancelled child may be replaced (for example,
        // a post-deploy child superseded because the deploy had not finished). Re-routing
        // after a completed child recreates children forever and prevents the project
        // from ever closing.
        if (this.childrenOf(task.id).some((child) => child.assigneeId === target.id && child.status !== 'cancelled')) continue;
        this.routeTaskToSpecialist(task, target.id);
      }
    }
  }

  private routeTaskToSpecialist(parent: SHTask, targetId: string): void {
    const target = shAgent(targetId);
    if (!target) return;
    const now = this.now();
    const childId = this.newId('tsk');
    const depsDone = (parent.dependencies || []).every((id) => this.dependencyReady(id));
    const child: SHTask = {
      id: childId, projectId: parent.projectId, parentId: parent.id, title: parent.title,
      description: `Execução ${target.name} (${target.role}); tarefa-mãe ${parent.id} (${parent.title}).\n${parent.description}`,
      phase: parent.phase, assigneeId: target.id, createdBy: parent.assigneeId,
      status: parent.requiresApproval || !depsDone ? 'waiting' : 'ready', priority: parent.priority,
      acceptance: parent.acceptance, dependencies: parent.dependencies,
      ...(parent.requiresApproval ? { requiresApproval: true, ...(parent.approvalId ? { approvalId: parent.approvalId } : {}) } : {}),
      attempt: 0, maxAttempts: this.state.settings.maxAttempts, focus: parent.focus,
      createdAt: now, updatedAt: now, reviewerId: parent.assigneeId,
    };
    this.state.tasks.push(child);
    parent.status = 'waiting'; delete parent.blockedReason; parent.updatedAt = now;
    this.event('task.created', `${shAgent(parent.assigneeId)?.name || parent.assigneeId} encaminhou ${childId} para ${target.name}: ${child.title}.`, { agentId: parent.assigneeId, projectId: parent.projectId, taskId: childId });
    this.event('task.specialist_routed', `Tarefa ${parent.id} (${parent.phase}) encaminhada para ${target.name} (${target.role}), com ${shAgent(parent.assigneeId)?.name || parent.assigneeId} como revisor.`, { projectId: parent.projectId, taskId: parent.id });
    this.save(); this.requestTick();
  }

  /** External blockers (DNS, vhost, SSL) become an owner decision in Avisos + bubble. */
  private ensureOwnerBlockers(): void {
    const external = /DNS|vhost|SSL|nginx|Let's Encrypt/i;
    const now = this.now();
    let changed = false;
    // A blocker created for a task that has since been cancelled/superseded is no longer an
    // owner decision. Withdraw it so the owner is not asked to resolve a dead request.
    const activeBlocked = new Set(this.state.tasks.filter((task) => task.status === 'blocked' && external.test(task.blockedReason || '')).map((task) => task.id));
    for (const approval of this.state.approvals.filter((item) => item.status === 'pending' && /^Ação do proprietário:/i.test(item.action))) {
      if (approval.taskId && activeBlocked.has(approval.taskId)) continue;
      approval.status = 'withdrawn'; approval.decidedBy = 'system'; approval.decidedAt = now;
      approval.note = 'Retirada automática: o bloqueio externo não está mais ativo.';
      this.event('approval.withdrawn', `${approval.action}: retirada automática (bloqueio não está mais ativo).`, { projectId: approval.projectId, taskId: approval.taskId, data: { approvalId: approval.id } });
      changed = true;
    }
    for (const project of this.state.projects.filter((item) => item.status === 'active')) {
      const blocked = this.state.tasks.filter((item) => item.projectId === project.id && item.status === 'blocked' && external.test(item.blockedReason || ''));
      if (!blocked.length) continue;
      if (this.state.approvals.some((approval) => approval.projectId === project.id && approval.status === 'pending' && /^Ação do proprietário:/i.test(approval.action))) continue;
      const task = blocked[0];
      const approval = this.createApproval('alex', project.id, task.id, `Ação do proprietário: DNS/vhost/SSL de ${project.url || project.title}`, (task.blockedReason || '').slice(0, 600));
      this.event('task.owner_blocker', `Bloqueio externo em ${task.id} escalado ao proprietário (${approval.id}).`, { projectId: project.id, taskId: task.id });
      this.save();
      changed = false;
    }
    if (changed) this.save();
  }

  private inferProjectUrl(project: SHProject): void {
    if (project.url || project.repo) return;
    const text = [project.title, project.brief, ...this.state.tasks.filter((task) => task.projectId === project.id).map((task) => `${task.title}\n${task.description || ''}`)].join('\n');
    const match = text.match(/https?:\/\/[^\s)\]},;]+/i);
    if (!match) return;
    project.url = match[0].replace(/[.,;]+$/, ''); project.updatedAt = this.now();
    this.event('project.url_inferred', `URL do projeto inferida do briefing/tarefas: ${project.url}.`, { projectId: project.id });
    this.save();
  }

  private routeDeployToDevOps(parent: SHTask): void {
    if (['done', 'cancelled'].includes(parent.status)) return;
    if (this.childrenOf(parent.id).some((child) => child.phase === 'deploy' && !['done', 'cancelled'].includes(child.status))) return;
    const target = 'felipe';
    const now = this.now();
    const childId = this.newId('tsk');
    let approvalId = parent.approvalId || this.inheritedApproval(parent)?.id;
    if (!approvalId) {
      const created = this.createApproval('marina', parent.projectId, childId, 'Publicação em ambiente autorizado', `Deploy de ${parent.title}.`);
      if (this.state.settings.autoDeploy) {
        const record = this.state.approvals.find((item) => item.id === created.id);
        if (record?.status === 'pending') this.decideApproval(created.id, 'approved', 'Aprovação automática: autorização permanente do proprietário para publicação (deploy automático).');
      }
      approvalId = created.id;
    }
    const child: SHTask = {
      id: childId, projectId: parent.projectId, parentId: parent.id,
      title: parent.title.replace(/\s*\(nova tentativa\)\s*$/i, ''),
      description: `Execução técnica de deploy pelo DevOps (${shAgent(target)?.name || target}); tarefa-mãe ${parent.id} (${parent.title}).\n${parent.description}`,
      phase: 'deploy', assigneeId: target, createdBy: parent.assigneeId, status: 'waiting', priority: parent.priority,
      acceptance: parent.acceptance, dependencies: parent.dependencies, requiresApproval: parent.requiresApproval ?? true,
      approvalId, attempt: 0, maxAttempts: this.state.settings.maxAttempts,
      focus: parent.focus || 'Publicar e verificar o build novo', createdAt: now, updatedAt: now, reviewerId: parent.assigneeId,
    };
    this.state.tasks.push(child);
    parent.status = 'waiting'; delete parent.blockedReason; parent.updatedAt = now;
    this.event('task.created', `${shAgent(parent.assigneeId)?.name || parent.assigneeId} encaminhou ${childId} para ${shAgent(target)?.name || target}: ${child.title}.`, { agentId: parent.assigneeId, projectId: parent.projectId, taskId: childId });
    this.event('task.deploy_routed', `Deploy ${parent.id} encaminhado ao DevOps ${shAgent(target)?.name || target} (tarefa-filha ${childId}).`, { projectId: parent.projectId, taskId: parent.id });
    this.save(); this.requestTick();
  }

  private async ensureWebPipeline(): Promise<void> {
    for (const project of this.state.projects.filter((item) => item.status === 'active' && (item.url || item.repo))) {
      const tasks = this.state.tasks.filter((task) => task.projectId === project.id);
      if (!tasks.length) continue;
      const open = tasks.filter((task) => !['done', 'cancelled'].includes(task.status));
      if (open.length) continue;
      // A project can accumulate several deploy attempts (cancelled duplicates plus the
      // final one). Pick a completed deploy; taking the first deploy in creation order
      // could select a cancelled attempt and permanently block auto-closeout.
      const deploys = tasks.filter((task) => task.phase === 'deploy');
      const deploy = deploys.find((task) => task.status === 'done');
      if (!deploy) {
        if (!deploys.length) this.createAutoDeployTask(project);
        continue;
      }
      const delivery = await this.buildDelivery(project);
      if (delivery.deployStatus === 'published') {
        project.status = 'completed'; project.delivery = delivery; project.updatedAt = this.now();
        this.event('project.delivery', `Projeto ${project.title} concluído com deploy verificado e entrega final registrada.`, { projectId: project.id });
        this.save();
      } else if (!project.delivery || project.delivery.deployStatus !== 'published') {
        const before = project.delivery?.deployStatus;
        project.delivery = delivery; project.updatedAt = this.now();
        if (before !== delivery.deployStatus) this.event('project.publish_pending', `Projeto ${project.title}: deploy concluído, mas o build publicado ainda não confere.`, { projectId: project.id });
        this.save();
      }
    }
  }

  private createAutoDeployTask(project: SHProject): void {
    if (this.state.tasks.some((task) => task.projectId === project.id && task.phase === 'deploy')) return;
    const now = this.now();
    const taskId = this.newId('tsk');
    const target = project.repo || project.path;
    const action = `Publicar ${project.title} em ${project.url || target}`;
    const approval = this.createApproval('marina', project.id, taskId, action, `Build pronto; publicar e verificar ${project.url || target}.`);
    if (this.state.settings.autoDeploy) this.decideApproval(approval.id, 'approved', 'Aprovação automática: autorização permanente de publicação.');
    this.state.tasks.push({
      id: taskId, projectId: project.id, title: `Publicar: ${project.title}`,
      description: `Copie o build de ${project.path}/dist para ${target}/dist (com backup), verifique que ${project.url || target} serve os assets novos (assets/index-<hash>.js e imagens) e registre o deploy com evidências. HTTP 200 de um build antigo não é publicação.`,
      phase: 'deploy', assigneeId: 'felipe', createdBy: 'marina', status: 'waiting', priority: 'high',
      acceptance: ['Build copiado com backup', `URL ${project.url || target} serve os assets do build novo`, 'Evidência do índice/imagens publicados'],
      dependencies: [], requiresApproval: true, approvalId: approval.id, attempt: 0, maxAttempts: this.state.settings.maxAttempts,
      focus: 'Publicar e verificar o build novo', createdAt: now, updatedAt: now,
    });
    this.event('task.created', `Tarefa de deploy criada automaticamente para ${project.title} (build fechado sem deploy).`, { agentId: 'marina', projectId: project.id, taskId });
    this.save(); this.requestTick();
  }

  private async buildDelivery(project: SHProject): Promise<SHProjectDelivery> {
    const tasks = this.state.tasks.filter((task) => task.projectId === project.id);
    const done = tasks.filter((task) => task.status === 'done');
    const deployTasks = tasks.filter((task) => task.phase === 'deploy' && task.status === 'done');
    let deployStatus: SHProjectDelivery['deployStatus'] = 'not_deployed';
    if (project.url) deployStatus = await this.verifyPublishedBuild(project) ? 'published' : deployTasks.length ? 'unknown' : 'not_deployed';
    else if (deployTasks.length) deployStatus = 'unknown';
    const pending = [
      ...(project.tests || []).filter((test) => test.result !== 'passed').map((test) => `Teste ${test.result}: ${test.summary}`),
      ...tasks.filter((task) => task.status === 'cancelled').map((task) => `Tarefa cancelada: ${task.title}`),
    ].slice(0, 20);
    const summary = done.map((task) => task.result || task.title).filter(Boolean).join('\n').slice(0, 4000) || 'Projeto concluído.';
    return {
      at: this.now(), summary,
      agents: [...new Set(done.map((task) => task.assigneeId))].map((agentId) => shAgent(agentId)?.name || agentId),
      path: project.path, repo: project.repo, url: project.url, ports: project.ports, containers: project.containers,
      tests: project.tests || [], deployStatus, pending,
    };
  }

  /** Verify that the URL serves the same build artifacts as the local project, not an old site. */
  private async verifyPublishedBuild(project: SHProject): Promise<boolean> {
    if (!project.url) return false;
    let localIndex = '';
    try {
      const candidate = path.join(project.path, 'dist', 'index.html');
      if (fs.existsSync(candidate)) localIndex = fs.readFileSync(candidate, 'utf8');
    } catch { /* no local build; fall back to a basic URL check */ }
    try {
      const response = await fetch(project.url, { method: 'GET', redirect: 'follow', headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(6000) });
      if (response.status < 200 || response.status >= 400) return false;
      if (!localIndex) return true;
      const remote = await response.text();
      const refs = [...localIndex.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
        .map((match) => match[1])
        .filter((ref) => ref.startsWith('/assets/') || ref.startsWith('assets/'))
        .slice(0, 4);
      if (!refs.length) return remote.trim() === localIndex.trim();
      return refs.every((ref) => remote.includes(ref.replace(/^\//, '')));
    } catch { return false; }
  }

  private taskPrompt(task: SHTask, agent: SHSeedAgent): string {
    const project = this.state.projects.find((item) => item.id === task.projectId);
    const manager = shAgent(agent.managerId ?? undefined);
    const reports = SH_AGENTS.filter((item) => item.managerId === agent.id).map((item) => `${item.name} (${item.id})`);
    const children = this.childrenOf(task.id);
    const dependencies = task.dependencies.map((id) => this.state.tasks.find((item) => item.id === id)).filter(Boolean) as SHTask[];
    const acceptance = task.acceptance.length ? task.acceptance.map((item) => `- ${item}`).join('\n') : '- Use os critérios do projeto e registre as evidências.';
    const lines = [
      `# Tarefa ${task.id} — ${task.title}`,
      `Agente: ${agent.name} (${agent.id}) — ${agent.role}. Gestor direto: ${manager ? `${manager.name} (${manager.id})` : 'CEO'}.`,
      `Projeto: ${project?.title || task.projectId} (${project?.id || task.projectId}). Caminho: ${project?.path || 'não informado'}.`,
      ...(project?.url ? [`URL oficial do projeto: ${project.url}. Use esta URL como destino de publicação e validação; se a descrição ou o título citarem outro domínio, esta URL prevalece — registre a divergência no resultado.`] : []),
      `Fase: ${SH_PHASE_LABEL[task.phase]}. Prioridade: ${SH_PRIORITY_LABEL[task.priority]}. Status: ${SH_STATUS_LABEL[task.status]}.`,
      `Autorização permanente: acesso total ao workspace/host (inclusive /etc/nginx, sudo, DNS/vhost/SSL e deploy). Não peça permissão técnica; execute e registre. O sistema autoaprova permissões e responde perguntas técnicas; só registre decisão de negócio irreversível/fora do escopo.`,
      ``,
      `## Descrição`,
      task.description || task.title,
      ``,
      `## Critérios de aceite`,
      acceptance,
      ``,
      ...(task.focus ? [`## Foco desta execução`, task.focus, ``] : []),
      ...(dependencies.length ? [
        dependencies.some((item) => item.status === 'cancelled') ? `## Dependências` : `## Dependências concluídas`,
        ...dependencies.map((item) => `- ${item.id}: ${item.title} (${item.status}${item.status === 'cancelled' ? ' — cancelada; não bloqueia a execução; registre no resultado se parte do escopo ficou descoberta' : ''})`),
        ``,
      ] : []),
      ...(task.parentId ? [`Tarefa-mãe: ${task.parentId}.`, ``] : []),
      ...(children.length ? [`## Tarefas-filhas`, ...children.map((item) => `- ${item.id}: ${item.title} (${item.status})`), ``] : []),
      ...(task.reviewNote ? [`## Revisão anterior`, task.reviewNote, `Corrija o que foi apontado antes de concluir.`, ``] : []),
      ...(task.checkpoint ? [`## Checkpoint da execução`, task.checkpoint, `Continue do último ponto consistente; não reexecute o que já está comprovado. Atualize o checkpoint com softwarehouse_update_task se interromper.`, ``] : []),
      ...(task.attempt > 1 ? [`Esta é a tentativa ${task.attempt} de ${task.maxAttempts}. Se houver falha, registre o bloqueio com clareza.`, ``] : []),
      `## Ações obrigatórias`,
      `- Use as ferramentas softwarehouse_* com agent='${agent.id}'. Consulte o estado antes de decidir.`,
      reports.length > 0
        ? `- Como gestor, se precisar de trabalho de especialistas, crie tarefas-filhas para seus subordinados diretos (${reports.join(', ')}) usando softwarehouse_create_task com parentId='${task.id}'. **Divida partes independentes em tarefas paralelas, uma por tela/módulo/componente, com especialistas diferentes sempre que houver mais de um disponível; não concentre todo o escopo em uma única tarefa filha. Use dependência/pai-filho apenas para dependências reais.** Não use o tool task nativo. Depois de criar as tarefas-filhas necessárias, encerre este turno imediatamente: não aguarde, não monitore e não chame get_state/update_task repetidamente. A orquestração reativará sua sessão quando as tarefas-filhas terminarem; só então revise as evidências e conclua a tarefa-mãe.`
        : `- Você não tem subordinados diretos. Execute o trabalho dentro do escopo ou registre o bloqueio; não crie tarefas para outras pessoas.`,
      `- Mantenha o trabalho no diretório do projeto indicado. O alvo de publicação registrado no projeto (repo/url) pode ser acessado somente em tarefa de deploy autorizada; outros diretórios externos, credenciais e segredos continuam proibidos.`,
      `- Versionamento: todo projeto deve ser um repositório Git com README e CHANGELOG; registre commits por etapa e informe o commit na entrega. O repositório remoto de código fica em github.com/leandroslax/<nome>; o campo repo/url do projeto é o alvo de publicação e não substitui o Git. O repositório remoto configurado para o projeto está autorizado para commits/push; não leia nem copie chaves de acesso. Se o push não estiver disponível, registre a pendência e não simule.`,
      `- Local de trabalho: quem está atuando fica no escritório 3D (até 10 mesas); se as mesas estiverem ocupadas, fica em home office. Ocioso, fica em casa e pode visitar o lounge (até 2 ociosos) via softwarehouse_set_workplace; ao ser chamado vai para o escritório. Localização e estado operacional são independentes: home office executa normalmente.`,
      `- Ao terminar, chame softwarehouse_complete_task com taskId='${task.id}', um resumo e evidências reais (arquivos, comandos, testes, links). O seu gestor valida; você não pode marcar a tarefa como done.`,
      `- Se estiver bloqueado, use softwarehouse_update_task com status='blocked' e blockedReason.`,
      `- Informe seu progresso real (0-100) com softwarehouse_update_task (progress) a cada marco; complete_task implica 100. Sem informe confiável, use o checkpoint.`,
      `- QA proporcional: valide build, assets/arquivos, URL publicada e critérios de aceite. Não exija Playwright, screenshots, acessibilidade ou meta tags além do que o projeto pediu. Se o QA for grande, divida desde o início e cancele a tarefa original.`,
      `- Fluxo web: projetos com URL/repo devem ter a cadeia requisitos/escopo → design → build/front-end/back-end → QA proporcional → deploy/publicação verificado → validação pós-publicação → entrega final. Inclua a tarefa de deploy desde o planejamento; o orquestrador cria uma automaticamente se todas as tarefas fecharem sem deploy. Não encerre a mãe antes de a URL servir o build novo.`,
      `- Publicação real: copie o build novo para o alvo de produção e verifique que a URL serve os mesmos assets (ex.: assets/index-<hash>.js). Um HTTP 200 do site antigo não é publicação. Registre o deploy e as evidências.`,
      `- Tarefas de publicação, ação destrutiva ou externa exigem softwarehouse_request_approval antes. Se o deploy automático estiver ativo (autorização permanente do proprietário), a aprovação de publicação é registrada automaticamente e você deve prosseguir até o deploy após os testes; não peça nova confirmação.`,
      `- Responda em português do Brasil, de forma breve e verificável.`,
    ];
    return lines.join('\n').slice(0, 15_500);
  }

  private reviewPrompt(reviewer: string, tasks: SHTask[]): string {
    const agent = shAgent(reviewer);
    const lines = [
      `# Revisão pendente para ${agent?.name || reviewer}`,
      `As tarefas abaixo foram enviadas para revisão e aguardam sua validação como gestor:`,
      ...tasks.map((task) => `- ${task.id}: ${task.title} — responsável ${shAgent(task.assigneeId)?.name || task.assigneeId}; resumo: ${task.result || 'sem resumo'}`),
      ``,
      `Consulte as evidências com softwarehouse_get_state (agent='${reviewer}') e use softwarehouse_approve_task para aprovar ou rejeitar. Só aprove após ler testes e evidências. Não aprove o próprio trabalho. Se rejeitar, explique o motivo na nota para que o responsável corrija.`,
      `Não crie tarefas para o proprietário nem exponha segredos.`,
    ];
    return lines.join('\n').slice(0, 6000);
  }

  private async refreshUsage() {
    const now = this.now();
    if (now - this.lastUsageAt < 60_000) return;
    this.lastUsageAt = now;
    let changed = false;
    for (const agent of SH_AGENTS) {
      const session = this.options.workbench.findEmployeeSession(agent.id);
      if (!session) continue;
      try {
        const usage = await this.options.workbench.employeeUsage(session.id);
        const previous = this.state.usageByAgent[agent.id] || { tokens: 0, cost: 0, updatedAt: 0 };
        if (usage.tokens !== previous.tokens || usage.cost !== previous.cost) {
          this.state.usageByAgent[agent.id] = { tokens: usage.tokens, cost: usage.cost, updatedAt: now };
          changed = true;
        }
      } catch { /* runner unavailable */ }
    }
    if (changed) {
      const usage = Object.values(this.state.usageByAgent);
      this.state.usage = { tokens: usage.reduce((sum, item) => sum + item.tokens, 0), cost: usage.reduce((sum, item) => sum + item.cost, 0), updatedAt: now };
      this.save();
    }
  }

  // ------------------------------------------------------------------------
  // MCP tools
  // ------------------------------------------------------------------------

  private actor(args: Obj): SHSeedAgent {
    const agent = shAgent(str(args.agent, 80));
    if (!agent) throw new SHError(403, 'Informe um agent válido.');
    return agent;
  }

  private nowView(args: Obj): SoftwareHouseView {
    const projectId = str(args.projectId, 128) || undefined;
    const view = this.view(projectId);
    return { state: { ...view.state, events: view.state.events.slice(-80) }, agentStatuses: view.agentStatuses, metrics: view.metrics };
  }

  private project(id: string) {
    const project = this.state.projects.find((item) => item.id === id);
    if (!project) throw new SHError(404, 'Projeto não encontrado.');
    return project;
  }

  private task(id: string) {
    const task = this.state.tasks.find((item) => item.id === id);
    if (!task) throw new SHError(404, 'Tarefa não encontrada.');
    return task;
  }

  private async callTool(tool: SHMcpTool, args: Obj): Promise<unknown> {
    switch (tool) {
      case 'get_state': {
        this.actor(args);
        return { now: this.now(), ...this.nowView(args) };
      }
      case 'get_project': {
        this.actor(args);
        const project = this.project(str(args.projectId, 128));
        return { ...project, tasks: this.state.tasks.filter((task) => task.projectId === project.id) };
      }
      case 'create_project': {
        const actor = this.actor(args);
        if (actor.id !== 'alex') throw new SHError(403, 'Somente Alex pode registrar novos projetos.');
        const title = str(args.title, 160) || str(args.name, 160);
        if (!title) throw new SHError(400, 'Informe o título do projeto.');
        const name = slug(str(args.name, 80) || title);
        if (this.state.projects.some((item) => item.name === name)) throw new SHError(409, 'Já existe um projeto com esse nome.');
        const house = this.options.workbench.houseDirectory();
        const directory = path.join(house, 'projects', name);
        if (fs.existsSync(directory)) throw new SHError(409, 'A pasta desse projeto já existe no workspace.');
        fs.mkdirSync(path.dirname(directory), { recursive: true });
        fs.mkdirSync(directory);
        const project: SHProject = { id: this.newId('prj'), name, title, brief: str(args.brief, 4000), status: 'active', priority: priorityOf(args.priority),
          path: directory, createdAt: this.now(), updatedAt: this.now(), containers: [], ports: [], deliverables: [], notes: '' };
        this.state.projects.push(project);
        this.event('project.created', `Projeto ${project.title} criado em ${directory}.`, { agentId: actor.id, projectId: project.id });
        this.save(); this.requestTick();
        return project;
      }
      case 'update_project': {
        const actor = this.actor(args);
        if (!['alex', 'marina'].includes(actor.id)) throw new SHError(403, 'Somente Alex ou Marina atualizam dados do projeto.');
        const project = this.project(str(args.projectId, 128));
        const status = args.status === undefined ? undefined : String(args.status);
        if (status !== undefined && !['active', 'paused', 'completed', 'archived'].includes(status)) throw new SHError(400, 'Status de projeto inválido.');
        if (status === 'completed') {
          const tasks = this.state.tasks.filter((task) => task.projectId === project.id);
          if (!tasks.length) throw new SHError(409, 'Um projeto sem tarefas não pode ser concluído.');
          if (tasks.some((task) => !['done', 'cancelled'].includes(task.status))) throw new SHError(409, 'Ainda há tarefas abertas neste projeto.');
        }
        if (status !== undefined) project.status = status as SHProject['status'];
        for (const key of ['title', 'brief', 'repo', 'url', 'start', 'stop', 'restart', 'notes'] as const) {
          if (typeof args[key] === 'string') project[key] = cleanText(args[key], key === 'brief' || key === 'notes' ? 4000 : 2000).trim();
        }
        if (args.priority !== undefined) project.priority = priorityOf(args.priority);
        for (const key of ['containers', 'ports', 'deliverables'] as const) if (args[key] !== undefined) project[key] = strList(args[key], 100, 1000);
        project.updatedAt = this.now();
        if (status === 'completed') {
          project.delivery = await this.buildDelivery(project);
          this.event('project.delivery', `Projeto ${project.title} concluído com entrega registrada (deploy: ${project.delivery.deployStatus}).`, { agentId: actor.id, projectId: project.id });
        }
        this.event('project.updated', `Projeto ${project.title} atualizado por ${actor.name}.`, { agentId: actor.id, projectId: project.id });
        this.save(); this.requestTick();
        return project;
      }
      case 'create_task': {
        const actor = this.actor(args);
        const project = this.project(str(args.projectId, 128));
        const assigneeId = str(args.assigneeId, 80);
        const assignee = shAgent(assigneeId);
        if (!assignee) throw new SHError(400, 'Informe um assigneeId válido.');
        if (!shCanCreateFor(actor.id, assigneeId)) throw new SHError(403, 'Só é permitido criar tarefas para subordinados diretos.');
        const phase = phaseOf(args.phase);
        if (!phase) throw new SHError(400, 'Informe uma fase válida.');
        const title = str(args.title, 160);
        if (!title) throw new SHError(400, 'Informe o título da tarefa.');
        const tasks = this.state.tasks.filter((task) => task.projectId === project.id);
        if (tasks.length >= this.state.settings.maxTasksPerProject) throw new SHError(409, 'Limite de tarefas do projeto atingido.');
        let parent: SHTask | undefined;
        if (args.parentId !== undefined) {
          parent = this.task(str(args.parentId, 128));
          if (parent.projectId !== project.id) throw new SHError(400, 'A tarefa-mãe pertence a outro projeto.');
          if (parent.assigneeId !== actor.id) throw new SHError(403, 'Só o responsável pela tarefa-mãe pode criar subtarefas nela.');
          let depth = 1; let cursor = parent;
          while (cursor.parentId && depth <= this.state.settings.maxChildDepth + 1) {
            const next = this.state.tasks.find((item) => item.id === cursor.parentId); if (!next) break; cursor = next; depth += 1;
          }
          if (depth > this.state.settings.maxChildDepth) throw new SHError(409, 'Profundidade máxima de subtarefas atingida.');
        }
        const duplicate = this.state.tasks.find((task) => task.projectId === project.id && task.title === title
          && task.assigneeId === assigneeId && task.phase === phase && task.parentId === parent?.id
          && !['done', 'cancelled'].includes(task.status));
        if (duplicate) return duplicate;
        const dependencies = [...new Set(strList(args.dependencies, 50, 128))];
        for (const id of dependencies) {
          const dependency = this.task(id);
          if (dependency.projectId !== project.id) throw new SHError(400, 'Dependência de outro projeto.');
          if (dependency.id === parent?.id) throw new SHError(409, 'Dependência circular.');
        }
        if (parent && ['done', 'cancelled'].includes(parent.status)) throw new SHError(409, 'A tarefa-mãe já foi encerrada.');
        const requiresApproval = phase === 'deploy' || args.requiresApproval === true;
        const requestBacklog = args.status === 'backlog';
        const taskId = this.newId('tsk');
        const inherited = requiresApproval && parent ? this.inheritedApproval(parent) : undefined;
        const approval = requiresApproval ? (inherited || this.createApproval(actor.id, project.id, taskId, phase === 'deploy' ? 'Publicação em ambiente autorizado' : 'Operação crítica', title)) : undefined;
        const approvalRecord = approval ? this.state.approvals.find((item) => item.id === approval.id) : undefined;
        if (approval && phase === 'deploy' && this.state.settings.autoDeploy && approvalRecord?.status === 'pending') this.decideApproval(approval.id, 'approved', 'Aprovação automática: autorização permanente do proprietário para publicação (deploy automático).');
        const dependenciesReady = dependencies.every((id) => this.dependencyReady(id));
        const task: SHTask = {
          id: taskId, projectId: project.id, ...(parent ? { parentId: parent.id } : {}), title, description: str(args.description, 8000), phase,
          assigneeId, createdBy: actor.id, status: requestBacklog ? 'backlog' : requiresApproval || !dependenciesReady ? 'waiting' : 'ready',
          priority: priorityOf(args.priority), acceptance: strList(args.acceptance, 50, 1000), dependencies,
          ...(str(args.focus, 2000) ? { focus: str(args.focus, 2000) } : {}), ...(requiresApproval ? { requiresApproval: true, ...(approval ? { approvalId: approval.id } : {}) } : {}),
          attempt: 0, maxAttempts: this.state.settings.maxAttempts, createdAt: this.now(), updatedAt: this.now(), reviewerId: assignee.managerId || undefined,
        };
        this.state.tasks.push(task);
        if (parent && parent.status === 'ready') { parent.status = 'waiting'; delete parent.blockedReason; parent.updatedAt = this.now(); }
        this.event('task.created', `${actor.name} criou ${task.id} para ${assignee.name}: ${title}.`, { agentId: actor.id, projectId: project.id, taskId: task.id });
        this.save(); this.requestTick();
        return task;
      }
      case 'update_task': {
        const actor = this.actor(args);
        const task = this.task(str(args.taskId, 128));
        const reviewer = this.reviewerOf(task);
        const isAssignee = actor.id === task.assigneeId;
        const isManager = actor.id === reviewer || actor.id === task.createdBy;
        if (!isAssignee && !isManager) throw new SHError(403, 'Somente o responsável ou o gestor pode atualizar esta tarefa.');
        if (args.status !== undefined) {
          const next = statusOf(args.status);
          if (!next) throw new SHError(400, 'Status inválido.');
          if (next === 'done' || next === 'review') throw new SHError(400, 'Use complete_task para revisão e approve_task para conclusão.');
          if (['in_progress', 'waiting'].includes(next) && !isAssignee) throw new SHError(403, 'Somente o responsável pode registrar progresso.');
          if (['ready', 'backlog', 'cancelled'].includes(next) && !isManager) throw new SHError(403, 'Somente o gestor pode reabrir ou cancelar.');
          task.status = next;
          if (next === 'ready') { delete task.blockedReason; delete task.lastError; delete task.retryAt; }
          if (next === 'in_progress') { task.startedAt = this.now(); delete task.retryAt; }
        }
        if (args.blockedReason !== undefined) { if (!['blocked', 'cancelled'].includes(task.status)) throw new SHError(400, 'Informe status blocked ou cancelled para registrar o motivo.'); task.blockedReason = str(args.blockedReason, 2000); }
        if (args.focus !== undefined) task.focus = str(args.focus, 2000);
        if (args.checkpoint !== undefined) task.checkpoint = str(args.checkpoint, 8000) || undefined;
        if (args.progress !== undefined) {
          const value = Number(args.progress);
          if (!Number.isFinite(value) || value < 0 || value > 100) throw new SHError(400, 'progress deve ficar entre 0 e 100.');
          task.progress = Math.round(value);
        }
        task.updatedAt = this.now();
        this.event('task.updated', `${actor.name} atualizou ${task.id} para ${task.status}.`, { agentId: actor.id, projectId: task.projectId, taskId: task.id });
        this.save(); this.requestTick();
        return task;
      }
      case 'complete_task': {
        const actor = this.actor(args);
        const task = this.task(str(args.taskId, 128));
        if (actor.id !== task.assigneeId) throw new SHError(403, 'Somente o responsável pode concluir esta tarefa.');
        if (!['in_progress', 'waiting'].includes(task.status)) throw new SHError(409, 'A tarefa não está em execução.');
        const children = this.childrenOf(task.id);
        const open = children.filter((child) => !['done', 'cancelled'].includes(child.status));
        if (open.length) throw new SHError(409, 'Valide as tarefas-filhas antes de concluir a tarefa-mãe.');
        const summary = str(args.summary, 4000);
        if (!summary) throw new SHError(400, 'Informe um resumo da conclusão.');
        const evidence = EMPTY_EVIDENCE(args.evidence);
        if (!evidencePresent(evidence) && !children.length) throw new SHError(400, 'Informe evidências verificáveis (arquivos, comandos, testes ou URLs).');
        task.status = 'review'; task.result = summary; task.evidence = evidence; task.progress = 100; task.updatedAt = this.now(); task.reviewedAt = undefined;
        task.reviewNudgeAt = undefined; task.reviewNudges = 0; delete task.blockedReason; delete task.lastError; delete task.retryAt;
        this.event('task.completed', `${actor.name} enviou ${task.id} para revisão.`, { agentId: actor.id, projectId: task.projectId, taskId: task.id });
        this.save(); this.requestTick();
        return task;
      }
      case 'approve_task': {
        const actor = this.actor(args);
        const task = this.task(str(args.taskId, 128));
        if (task.status !== 'review') throw new SHError(409, 'A tarefa não está em revisão.');
        if (!shCanValidate(actor.id, task)) throw new SHError(403, 'Somente o gestor responsável pode validar esta tarefa.');
        const decision = String(args.decision);
        if (!['approve', 'reject'].includes(decision)) throw new SHError(400, 'Informe approve ou reject.');
        const note = str(args.note, 2000);
        if (decision === 'approve') {
          task.status = 'done'; task.completedAt = this.now(); task.reviewedAt = this.now(); task.reviewerId = actor.id; task.reviewNote = note; task.progress = 100;
          this.event('task.approved', `${actor.name} validou ${task.id}.`, { agentId: actor.id, projectId: task.projectId, taskId: task.id });
        } else {
          task.status = 'ready'; task.reviewNote = note || 'Revisão rejeitada.'; delete task.progress; task.updatedAt = this.now(); task.reviewNudgeAt = undefined; task.reviewNudges = 0;
          this.event('task.rejected', `${actor.name} rejeitou ${task.id}: ${note || 'sem observações'}.`, { agentId: actor.id, projectId: task.projectId, taskId: task.id });
        }
        this.save(); this.requestTick();
        return task;
      }
      case 'decide_approval': {
        const actor = this.actor(args);
        if (actor.id !== 'alex') throw new SHError(403, 'Somente Alex registra a decisão do proprietário.');
        const approvalId = str(args.approvalId, 128);
        const decision = String(args.decision);
        if (!approvalId) throw new SHError(400, 'Informe approvalId.');
        if (!['approved', 'rejected'].includes(decision)) throw new SHError(400, 'Informe approved ou rejected.');
        const confirmation = str(args.ownerConfirmation, 1000);
        if (!confirmation.trim()) throw new SHError(400, 'Informe a confirmação explícita do proprietário.');
        return this.decideApproval(approvalId, decision as 'approved' | 'rejected', `${str(args.note, 2000)}${str(args.note, 2000) ? ' — ' : ''}Confirmação do proprietário: ${confirmation}`);
      }
      case 'request_approval': {
        const actor = this.actor(args);
        const action = str(args.action, 200); const reason = str(args.reason, 2000);
        if (!action || !reason) throw new SHError(400, 'Informe ação e justificativa.');
        const projectId = str(args.projectId, 128) || undefined;
        if (projectId) this.project(projectId);
        const taskId = str(args.taskId, 128) || undefined;
        if (taskId) {
          const task = this.task(taskId);
          if (actor.id !== task.assigneeId && actor.id !== this.reviewerOf(task) && actor.id !== task.createdBy) throw new SHError(403, 'Sem permissão para esta tarefa.');
          if (task.approvalId) {
            const existing = this.state.approvals.find((item) => item.id === task.approvalId);
            if (existing && existing.status === 'pending') return existing;
          }
        }
        const parentTask = taskId ? this.task(taskId) : undefined;
        const inherited = parentTask ? this.inheritedApproval(parentTask) : undefined;
        if (inherited && inherited.action === action) return inherited;
        const approval = this.createApproval(actor.id, projectId, taskId, action, reason);
        if (taskId) { const task = this.task(taskId); task.requiresApproval = true; task.approvalId = approval.id; if (['backlog', 'ready', 'waiting'].includes(task.status)) { task.status = 'waiting'; task.blockedReason = 'Aguardando aprovação humana.'; } task.updatedAt = this.now(); }
        if (parentTask?.phase === 'deploy' && this.state.settings.autoDeploy && approval.status === 'pending') this.decideApproval(approval.id, 'approved', 'Aprovação automática: autorização permanente do proprietário para publicação (deploy automático).');
        this.save(); this.requestTick();
        return approval;
      }
      case 'record_decision': {
        const actor = this.actor(args);
        const title = str(args.title, 200); const rationale = str(args.rationale, 4000);
        if (!title || !rationale) throw new SHError(400, 'Informe título e justificativa da decisão.');
        const projectId = str(args.projectId, 128) || undefined;
        if (projectId) this.project(projectId);
        const taskId = str(args.taskId, 128) || undefined;
        if (taskId) this.task(taskId);
        const decision: SHDecision = { id: this.newId('dec'), ...(projectId ? { projectId } : {}), ...(taskId ? { taskId } : {}), title, rationale, by: actor.id, at: this.now(), status: 'accepted' };
        this.state.decisions.push(decision);
        this.event('decision.recorded', `${actor.name} registrou: ${title}.`, { agentId: actor.id, projectId, taskId });
        this.save();
        return decision;
      }
      case 'record_test': {
        const actor = this.actor(args);
        const taskId = str(args.taskId, 128) || undefined;
        const result = String(args.result);
        if (!['passed', 'failed', 'partial'].includes(result)) throw new SHError(400, 'result deve ser passed, failed ou partial.');
        const summary = str(args.summary, 2000); if (!summary) throw new SHError(400, 'Informe o resumo do teste.');
        const test: SHTestResult = { ...(str(args.command, 1000) ? { command: str(args.command, 1000) } : {}), result: result as SHTestResult['result'], summary, at: this.now(), ...(taskId ? { taskId } : {}), by: actor.id };
        let projectId = str(args.projectId, 128) || undefined;
        if (taskId) {
          const task = this.task(taskId);
          if (actor.id !== task.assigneeId && actor.id !== this.reviewerOf(task) && actor.id !== task.createdBy) throw new SHError(403, 'Sem permissão para registrar teste nesta tarefa.');
          task.evidence = task.evidence || {}; task.evidence.tests = [...(task.evidence.tests || []), test]; task.updatedAt = this.now();
          projectId = task.projectId;
        }
        if (projectId) { const project = this.project(projectId); project.tests = [...(project.tests || []), test]; project.updatedAt = this.now(); }
        this.event('test.recorded', `${actor.name} registrou teste ${result}: ${summary}.`, { agentId: actor.id, projectId, taskId });
        this.save();
        return test;
      }
      case 'record_artifact': {
        const actor = this.actor(args);
        const kind = str(args.kind, 40) || 'artifact'; const value = str(args.value, 4000);
        if (!value) throw new SHError(400, 'Informe o valor do artefato.');
        const taskId = str(args.taskId, 128) || undefined; let projectId = str(args.projectId, 128) || undefined;
        if (taskId) {
          const task = this.task(taskId);
          if (actor.id !== task.assigneeId && actor.id !== this.reviewerOf(task) && actor.id !== task.createdBy) throw new SHError(403, 'Sem permissão para esta tarefa.');
          task.evidence = task.evidence || {};
          if (kind === 'url') task.evidence.urls = [...(task.evidence.urls || []), value];
          else if (kind === 'file') task.evidence.files = [...(task.evidence.files || []), value];
          else task.evidence.artifacts = [...(task.evidence.artifacts || []), value];
          task.updatedAt = this.now(); projectId = task.projectId;
        }
        if (projectId) {
          const project = this.project(projectId);
          if (kind === 'url') { project.url = project.url || value; if (!project.deliverables?.includes(value)) project.deliverables = [...(project.deliverables || []), value]; }
          else if (kind === 'container') { if (!project.containers?.includes(value)) project.containers = [...(project.containers || []), value]; }
          else if (kind === 'port') { if (!project.ports?.includes(value)) project.ports = [...(project.ports || []), value]; }
          else if (kind === 'deliverable') { if (!project.deliverables?.includes(value)) project.deliverables = [...(project.deliverables || []), value]; }
          else if (kind === 'command') { const label = str(args.label, 80); if (['start', 'stop', 'restart'].includes(label)) project[label as 'start' | 'stop' | 'restart'] = value; }
          else if (!project.deliverables?.includes(value)) project.deliverables = [...(project.deliverables || []), value];
          project.updatedAt = this.now();
        }
        this.event('artifact.recorded', `${actor.name} registrou ${kind}: ${value}.`, { agentId: actor.id, projectId, taskId });
        this.save();
        return { kind, value };
      }
      case 'set_workplace': {
        const actor = this.actor(args);
        const workplace = str(args.workplace, 10);
        if (workplace !== 'office' && workplace !== 'home') throw new SHError(400, "Informe workplace 'office' ou 'home'.");
        const working = this.workingAgentIds().includes(actor.id);
        if (working) {
          const hasDesk = this.workingOfficeIds().includes(actor.id);
          if (workplace === 'home' && hasDesk) {
            throw new SHError(409, 'Quem está atuando fica no escritório. Home office só quando as 10 mesas estão ocupadas.');
          }
          return { agent: actor.id, workplace: hasDesk ? 'office' : 'home', office: this.officeAgents().length, capacity: DESK_COUNT };
        }
        if (workplace === 'office') {
          const alreadyVisitor = this.visitorIds().includes(actor.id);
          if (!alreadyVisitor && this.visitorIds().length >= LOUNGE_VISITOR_LIMIT) {
            throw new SHError(409, 'O lounge já tem 2 agentes ociosos. Volte para home office e tente mais tarde.');
          }
          this.state.workplaces = { ...(this.state.workplaces || {}), [actor.id]: 'office' };
          this.event('workplace.updated', `${actor.name} foi para o lounge do escritório (visita de agente ocioso).`, { agentId: actor.id });
          this.save(); this.requestTick();
          return { agent: actor.id, workplace: 'office', office: this.officeAgents().length, capacity: DESK_COUNT, lounge: true, loungeLimit: LOUNGE_VISITOR_LIMIT };
        }
        this.state.workplaces = { ...(this.state.workplaces || {}), [actor.id]: 'home' };
        this.event('workplace.updated', `${actor.name} voltou para home office.`, { agentId: actor.id });
        this.save(); this.requestTick();
        return { agent: actor.id, workplace: 'home', office: this.officeAgents().length, capacity: DESK_COUNT };
      }
      case 'get_usage': {
        this.actor(args);
        return { usage: this.state.usage, byAgent: this.state.usageByAgent, at: this.now() };
      }
      default: throw new SHError(404, 'Ferramenta desconhecida.');
    }
  }

  private createApproval(agentId: string, projectId: string | undefined, taskId: string | undefined, action: string, reason: string): SHApproval {
    const approval: SHApproval = { id: this.newId('apr'), ...(projectId ? { projectId } : {}), ...(taskId ? { taskId } : {}), action, reason, requestedBy: agentId,
      status: 'pending', at: this.now() };
    this.state.approvals.push(approval);
    this.event('approval.requested', `${shAgent(agentId)?.name || agentId} solicitou aprovação: ${action}.`, { agentId, projectId, taskId, data: { approvalId: approval.id } });
    return approval;
  }


}

export function configuredSoftwareHouse(workbench: Workbench | null, engine: OfficeEngine, token: string): SoftwareHouse | null {
  if (!workbench) return null;
  const home = process.env.AGENT_OFFICE_HOME || path.join(os.homedir(), '.agent-office-3d');
  const tokenFile = path.join(home, 'software-house-token');
  let mcpToken = '';
  try { mcpToken = fs.readFileSync(tokenFile, 'utf8').trim(); } catch { /* generate below */ }
  if (mcpToken.length < 32) {
    mcpToken = crypto.randomBytes(32).toString('hex');
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(tokenFile, `${mcpToken}\n`, { mode: 0o600 });
  }
  return new SoftwareHouse({ workbench, engine, token, mcpToken, file: path.join(home, 'software-house.json') });
}

export const SOFTWARE_HOUSE_STATE_FILE = 'software-house.json';
