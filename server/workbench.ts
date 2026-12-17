import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { OfficeEngine } from '../shared/engine.ts';
import type { WorkSession, WorkProject, WorkMessage, WorkPart, WorkPermission, WorkQuestion, WorkRunState, WorkbenchApprovals, WorkApprovalSession, WorkPermissionGrant, WorkPermissionGrantScope, WorkPermissionPolicy } from '../shared/workbench.ts';
import { readBody } from './core/body.ts';
import { headerValue, tokensEqual } from './core/security.ts';
import { CHAT_TOKEN_HEADER } from '../shared/chat.ts';
import { CENTRAL_PROJECT, TEAM, teamRole } from '../shared/team.ts';
import { SOFTWARE_HOUSE_PROJECT, alexStateContext, shAgent, type SHSeedAgent, type SoftwareHouseView } from '../shared/software-house.ts';
import { opencodeAdapter } from './adapters/opencode/index.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {};
const id = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const projectName = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9][a-z0-9_-]{0,47}$/.test(v);
const clean = (v: unknown, limit = 20000) => typeof v === 'string'
  ? v.replace(/nvapi-[A-Za-z0-9_-]+/g, '[chave protegida]').slice(0, limit) : '';
const json = (res: ServerResponse, status: number, data: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
};
class WorkError extends Error { constructor(readonly status: number, message: string) { super(message); } }
interface Registry { projects: WorkProject[]; sessions: WorkSession[]; nativeAgents?: Record<string, string> }
export interface WorkbenchOptions {
  engine: OfficeEngine; token: string; url: string; password: string; root: string; file: string; model: string;
  fetchFn?: typeof fetch; monitor?: boolean;
  /** Server-side state provider used to keep the Alex owner channel fresh even from an old browser. */
  softwareHouseSnapshot?: () => SoftwareHouseView | undefined;
}

interface LiveText { sessionID: string; messageID: string; text: string; updatedAt: number }
interface StreamClient { res: ServerResponse; timer?: ReturnType<typeof setTimeout> }

/** Narrow gateway to the registered workbench OpenCode sessions (host runner or container). */
export class Workbench {
  private readonly request: typeof fetch;
  private registry: Registry;
  private readonly stop = new AbortController();
  private readonly parents = new Map<string, string>();
  /** Parent links proven through the runner API (same directory, valid ancestry). Only this map authorizes access. */
  private readonly verifiedParents = new Map<string, string>();
  private readonly toolStates = new Map<string, string>();
  private readonly submitting = new Set<string>();
  private readonly active = new Set<string>();
  private readonly pendingNotified = new Set<string>();
  private readonly autoSweeping = new Set<string>();
  private autoTimer: ReturnType<typeof setInterval> | undefined;
  private readonly permissionFile: string;
  private permissionPolicy: WorkPermissionPolicy = { autonomous: false, grants: [] };
  private creating = false;
  private readonly partInfo = new Map<string, { type: string; messageID: string; sessionID: string }>();
  private readonly liveText = new Map<string, LiveText>();
  private readonly messageRoles = new Map<string, string>();
  private readonly streams = new Map<string, Set<StreamClient>>();
  private readonly employeeCreating = new Map<string, Promise<WorkSession>>();

  constructor(private readonly options: WorkbenchOptions) {
    const url = new URL(options.url);
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
      throw new Error('Workbench requires a loopback OpenCode URL');
    }
    this.request = options.fetchFn || fetch;
    fs.mkdirSync(options.root, { recursive: true });
    fs.mkdirSync(path.dirname(options.file), { recursive: true });
    if (fs.existsSync(options.file)) {
      const data = JSON.parse(fs.readFileSync(options.file, 'utf8')) as Registry;
      if (!Array.isArray(data.projects) || !Array.isArray(data.sessions) || data.projects.some(p => !projectName(p.name) || (p.archivedAt !== undefined && (!Number.isFinite(p.archivedAt) || p.archivedAt <= 0))) || data.sessions.some(s => !id(s.id) || !projectName(s.project) || (s.fullAccess !== undefined && typeof s.fullAccess !== 'boolean') || (s.agent !== undefined && typeof s.agent !== 'string') || (s.employee !== undefined && typeof s.employee !== 'boolean') || (s.hidden !== undefined && typeof s.hidden !== 'boolean'))) {
        throw new Error('Invalid workbench registry');
      }
      this.registry = data;
    } else this.registry = { projects: [], sessions: [] };
    this.permissionFile = path.join(path.dirname(options.file), 'permissions.json');
    this.permissionPolicy = this.loadPermissions();
    this.ensureAutoApproval();
    if (options.monitor !== false) void this.monitor();
  }

  isBusy() { return this.active.size > 0 || this.submitting.size > 0 || this.creating; }

  setSoftwareHouseSnapshot(provider: () => SoftwareHouseView | undefined) { this.options.softwareHouseSnapshot = provider; }

  // ---- Persistent permission grants and autonomous mode ---------------------

  private loadPermissions(): WorkPermissionPolicy {
    try {
      if (!fs.existsSync(this.permissionFile)) return { autonomous: false, grants: [] };
      const data = JSON.parse(fs.readFileSync(this.permissionFile, 'utf8')) as WorkPermissionPolicy;
      const grants = Array.isArray(data.grants) ? data.grants.filter((grant) => grant && id(grant.id) && ['operation', 'project', 'software-house'].includes(grant.scope)) : [];
      return { autonomous: data.autonomous === true, grants };
    } catch { return { autonomous: false, grants: [] }; }
  }

  private savePermissions() {
    const tmp = this.permissionFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.permissionPolicy), { mode: 0o600 });
    fs.renameSync(tmp, this.permissionFile);
  }

  /** Sensitive operations are never covered by broad project/company grants. */
  private sensitivity(permission: Pick<WorkPermission, 'permission' | 'patterns'>): string | undefined {
    const tool = permission.permission.toLowerCase();
    const text = permission.patterns.join('\n').toLowerCase();
    const bash = tool === 'bash' || tool === 'shell';
    if (/\b(\.ssh|id_rsa|\.pem|\.env|\.agent-office-3d|password|secret|token|credential)\b/.test(text)) return 'credencial ou segredo';
    if (bash) {
      if (/(^|[\s;&|])(sudo|rm\s+-[rf]|rm\s+--force|mkfs|dd\s+if=|shutdown|reboot|halt|poweroff|fdisk|parted|truncate|chmod\s+-r|chown\s+-r|kill\s+-9|pkill|systemctl\s+(stop|disable|mask)|docker\s+(rm|system\s+prune|volume\s+rm)|git\s+push\s+--force)(\s|$)/.test(text)) return 'comando destrutivo ou de sistema';
      if (/(^|[\s;&|])(ssh|scp|rsync|nc|ncat|telnet)(\s|$)/.test(text)) return 'acesso externo/rede';
      if (/(^|[\s;&|])(curl|wget)\s/.test(text)) {
        const urls = [...text.matchAll(/https?:\/\/[^\s'")]+/g)].map((match) => match[0]);
        if (urls.some((url) => !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?=[:/]|$)/i.test(url))) return 'requisição externa';
      }
    }
    if (['edit', 'write', 'multiedit', 'read'].includes(tool) && /(^|[\s'"`])(\/etc|\/root|\/usr|\/bin|\/sbin|\/boot|\/var\/lib)(\/|$)/.test(text)) return 'diretório de sistema';
    return undefined;
  }

  /** A deploy task in progress for the employee, covered by the standing autoDeploy authorization. */
  private deployAuthorized(session: WorkSession): boolean {
    const view = this.options.softwareHouseSnapshot?.();
    if (!view?.state?.settings?.autoDeploy || !session.employee || !session.agent) return false;
    return (view.state.tasks || []).some((task) => task.assigneeId === session.agent && task.phase === 'deploy'
      && ['in_progress', 'waiting', 'review'].includes(task.status));
  }

  private matchingGrant(session: WorkSession, permission: WorkPermission): WorkPermissionGrant | undefined {
    const grants = this.permissionPolicy.grants;
    const exact = grants.find((grant) => grant.scope === 'operation' && grant.project === session.project
      && grant.permission === permission.permission && (grant.patterns || []).join('\n') === permission.patterns.join('\n'));
    if (exact) return exact;
    if (permission.sensitivity) return undefined;
    return grants.find((grant) => grant.scope === 'project' && grant.project === session.project)
      || (session.employee ? grants.find((grant) => grant.scope === 'software-house') : undefined);
  }

  private createGrant(scope: WorkPermissionGrantScope, session: WorkSession, permission: WorkPermission, note?: string): WorkPermissionGrant {
    if (scope === 'software-house' && !session.employee) throw new WorkError(409, 'A autorização da Software House vale apenas para os 23 funcionários da empresa.');
    if (permission.sensitivity && scope !== 'operation') throw new WorkError(409, `Operação sensível (${permission.sensitivity}) não pode ser liberada por projeto/empresa; permita uma vez ou autorize exatamente esta operação.`);
    const existing = this.permissionPolicy.grants.find((grant) => grant.scope === scope
      && (scope !== 'project' || grant.project === session.project)
      && (scope !== 'operation' || (grant.project === session.project && grant.permission === permission.permission && (grant.patterns || []).join('\n') === permission.patterns.join('\n'))));
    if (existing) return existing;
    const grant: WorkPermissionGrant = {
      id: 'pgr_' + crypto.randomBytes(5).toString('hex'), scope, createdAt: Date.now(), createdBy: 'owner',
      ...(scope === 'operation' ? { permission: permission.permission, patterns: [...permission.patterns], project: session.project } : {}),
      ...(scope === 'project' ? { project: session.project } : {}),
      ...(note ? { note } : {}),
    };
    this.permissionPolicy.grants.push(grant);
    this.savePermissions();
    this.ensureAutoApproval();
    return grant;
  }


  // ---- AI Software House employee sessions ---------------------------------

  /** Create the company's project folder if needed. The company HQ is always the same project. */
  ensureSoftwareHouseProject(): WorkProject {
    const name = SOFTWARE_HOUSE_PROJECT;
    let project = this.registry.projects.find((p) => p.name === name);
    if (project?.archivedAt) throw new WorkError(409, 'Restaure o AI Software House antes de continuar.');
    if (!project) {
      if (this.registry.projects.length >= 50) throw new WorkError(409, 'Limite de 50 projetos atingido.');
      const dir = path.join(this.options.root, name);
      if (fs.existsSync(dir) && !fs.statSync(dir).isDirectory()) throw new WorkError(409, 'A pasta da empresa está ocupada.');
      fs.mkdirSync(dir, { recursive: true });
      project = { name, createdAt: Date.now() };
      this.registry.projects.push(project);
      this.save();
    } else {
      fs.mkdirSync(path.join(this.options.root, name), { recursive: true });
    }
    return project;
  }

  houseDirectory(): string {
    this.ensureSoftwareHouseProject();
    return this.directory(SOFTWARE_HOUSE_PROJECT);
  }

  projectDirectory(name: string): string {
    return this.directory(name);
  }

  findEmployeeSession(agentId: string): WorkSession | undefined {
    return this.registry.sessions.find((s) => s.employee && s.agent === agentId);
  }

  /** One persistent OpenCode session per named employee. Idempotent and race-safe per agent. */
  async ensureEmployeeSession(agentId: string): Promise<WorkSession> {
    const agent = shAgent(agentId);
    if (!agent) throw new WorkError(404, 'Agente da Software House não encontrado.');
    const project = this.ensureSoftwareHouseProject();
    if (project.archivedAt) throw new WorkError(409, 'Restaure o AI Software House antes de continuar.');
    const existing = this.findEmployeeSession(agentId);
    if (existing) return existing;
    const pending = this.employeeCreating.get(agentId);
    if (pending) return pending;
    const promise = this.createEmployeeSession(agent, project).finally(() => this.employeeCreating.delete(agentId));
    this.employeeCreating.set(agentId, promise);
    return promise;
  }

  private async createEmployeeSession(agent: SHSeedAgent, project: WorkProject): Promise<WorkSession> {
    const available = await this.api<{ name: string }[]>('/agent', project.name);
    if (!Array.isArray(available) || !available.some((item) => item.name === agent.id)) {
      throw new WorkError(503, `O agente ${agent.name} ainda não está disponível no OpenCode. Aguarde a configuração da empresa.`);
    }
    if (this.registry.sessions.length >= 300) throw new WorkError(409, 'Limite de conversas atingido.');
    const title = `${agent.name} — ${agent.role}`;
    const created = await this.api<{ id: string }>('/session', project.name, { title });
    if (!id(created.id)) throw new WorkError(502, 'Resposta inválida do OpenCode.');
    const race = this.findEmployeeSession(agent.id);
    if (race) return race;
    const session: WorkSession = { id: created.id, project: project.name, title, createdAt: Date.now(), agent: agent.id, employee: true, hidden: agent.id !== 'alex' };
    this.registry.sessions.push(session);
    this.save();
    this.event('SessionStart', session.id);
    return session;
  }

  /** Dispatch a task prompt to an employee session. Only called by the Software House scheduler. */
  async promptEmployee(sessionId: string, text: string): Promise<void> {
    const session = this.registry.sessions.find((s) => s.id === sessionId && s.employee);
    if (!session) throw new WorkError(404, 'Sessão da Software House não encontrada.');
    this.directory(session.project);
    if (this.registry.projects.find((p) => p.name === session.project)?.archivedAt) throw new WorkError(409, 'O AI Software House está arquivado.');
    if (fs.existsSync(path.join(path.dirname(this.options.file), 'runner-maintenance'))) throw new WorkError(503, 'O OpenCode está sendo atualizado. Aguarde alguns segundos.');
    if (!session.agent || !shAgent(session.agent)) throw new WorkError(409, 'Sessão sem agente configurado.');
    const message = clean(text, 16000).trim();
    if (!message) throw new WorkError(400, 'Mensagem vazia.');
    const statuses = await this.api<Record<string, { type: string }>>('/session/status', session.project);
    if (statuses[sessionId]?.type && statuses[sessionId].type !== 'idle') throw new WorkError(409, 'O agente já está executando.');
    await this.api(`/session/${sessionId}/prompt_async`, session.project, {
      agent: session.agent,
      model: { providerID: 'nvidia', modelID: this.options.model },
      parts: [{ type: 'text', text: message }],
    });
    this.active.add(session.id);
  }

  async employeeStatus(sessionId: string): Promise<string> {
    const session = this.registry.sessions.find((s) => s.id === sessionId && s.employee);
    if (!session) throw new WorkError(404, 'Sessão da Software House não encontrada.');
    const statuses = await this.api<Record<string, { type: string }>>('/session/status', session.project);
    return statuses[sessionId]?.type || 'idle';
  }

  /**
   * True when the employee session has a pending permission or question that needs the
   * owner's decision. The stale-session watchdog must never abort a legitimate owner wait.
   */
  async hasPendingOwnerInput(sessionId: string): Promise<boolean> {
    const session = this.registry.sessions.find((s) => s.id === sessionId && s.employee);
    if (!session) return false;
    try {
      const [permissions, questions] = await Promise.all([
        this.api<WorkPermission[]>('/permission', session.project),
        this.api<WorkQuestion[]>('/question', session.project),
      ]);
      const ownedPermissions = await this.ownedRequests(Array.isArray(permissions) ? permissions : [], session);
      const ownedQuestions = await this.ownedRequests(Array.isArray(questions) ? questions : [], session);
      return ownedPermissions.length > 0 || ownedQuestions.length > 0;
    } catch {
      // If the runner cannot answer, do not abort blindly.
      return true;
    }
  }

  async abortEmployee(sessionId: string): Promise<void> {
    const session = this.registry.sessions.find((s) => s.id === sessionId && s.employee);
    if (!session) throw new WorkError(404, 'Sessão da Software House não encontrada.');
    await this.api(`/session/${sessionId}/abort`, session.project, {});
    this.active.delete(sessionId);
    this.clearLive(sessionId);
  }

  async employeeUsage(sessionId: string): Promise<{ tokens: number; cost: number }> {
    const session = this.registry.sessions.find((s) => s.id === sessionId && s.employee);
    if (!session) throw new WorkError(404, 'Sessão da Software House não encontrada.');
    const raw = await this.api<unknown>(`/session/${sessionId}/message?limit=300`, session.project);
    let tokens = 0;
    let cost = 0;
    for (const entry of Array.isArray(raw) ? raw : []) {
      const info = obj(obj(entry).info);
      if (info.role !== 'assistant') continue;
      const t = obj(info.tokens);
      const cache = obj(t.cache);
      for (const value of [t.input, t.output, t.reasoning, cache.read, cache.write]) {
        if (typeof value === 'number' && Number.isFinite(value)) tokens += value;
      }
      if (typeof info.cost === 'number' && Number.isFinite(info.cost)) cost += info.cost;
    }
    return { tokens, cost };
  }

  private isEmployeeScope(sessionID: string): boolean {
    const root = this.verifiedParents.get(sessionID) || this.parents.get(sessionID) || sessionID;
    return Boolean(this.registry.sessions.find((s) => s.id === root)?.employee);
  }

  close() {
    this.stop.abort();
    if (this.autoTimer) { clearInterval(this.autoTimer); this.autoTimer = undefined; }
    for (const clients of this.streams.values()) for (const client of clients) {
      if (client.timer) { clearTimeout(client.timer); client.timer = undefined; }
      try { client.res.end(); } catch { /* already closed */ }
    }
    this.streams.clear();
  }

  private clearLive(sessionID: string) {
    for (const [partID, live] of this.liveText) if (live.sessionID === sessionID) this.liveText.delete(partID);
  }

  /** Notify browser chat tabs that a real OpenCode event changed this root conversation. */
  private notifyStreams(sessionID: string) {
    const root = this.parents.get(sessionID) || sessionID;
    const clients = this.streams.get(root);
    if (!clients?.size) return;
    for (const client of clients) {
      if (client.timer) continue;
      client.timer = setTimeout(() => {
        client.timer = undefined;
        try { client.res.write('event: change\ndata: {}\n\n'); } catch { /* client disconnected */ }
      }, 80);
      client.timer.unref?.();
    }
  }

  private openStream(req: IncomingMessage, res: ServerResponse, sessionID: string) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write(': connected\n\n');
    let clients = this.streams.get(sessionID);
    if (!clients) { clients = new Set<StreamClient>(); this.streams.set(sessionID, clients); }
    const client: StreamClient = { res };
    clients.add(client);
    const heartbeat = setInterval(() => {
      try { res.write(': ping\n\n'); } catch { /* client disconnected */ }
    }, 15000);
    heartbeat.unref?.();
    let closed = false;
    const cleanup = () => {
      if (closed) return;
      closed = true;
      clearInterval(heartbeat);
      if (client.timer) { clearTimeout(client.timer); client.timer = undefined; }
      const set = this.streams.get(sessionID);
      set?.delete(client);
      if (set && !set.size) this.streams.delete(sessionID);
    };
    req.on('close', cleanup);
    req.on('error', cleanup);
    res.on('close', cleanup);
    res.on('error', cleanup);
  }
  private save() {
    const tmp = this.options.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.registry), { mode: 0o600 });
    fs.renameSync(tmp, this.options.file);
  }
  private directory(name: string) {
    if (!projectName(name) || !this.registry.projects.some(p => p.name === name)) throw new WorkError(404, 'Projeto não encontrado.');
    const root = fs.realpathSync(this.options.root);
    const dir = path.join(root, name);
    if (fs.realpathSync(dir) !== dir) throw new WorkError(400, 'O projeto precisa ficar na área de trabalho.');
    return dir;
  }
  private session(sessionID: string) {
    const session = this.registry.sessions.find(s => s.id === sessionID);
    if (!session || !id(sessionID)) throw new WorkError(404, 'Conversa não encontrada.');
    this.directory(session.project);
    return session;
  }
  private publicPermission(permission: WorkPermission): WorkPermission {
    return {
      id: permission.id,
      sessionID: permission.sessionID,
      permission: clean(permission.permission, 128),
      patterns: Array.isArray(permission.patterns) ? permission.patterns.map((pattern) => clean(pattern, 4000)) : [],
      ...(this.sensitivity(permission) ? { sensitivity: this.sensitivity(permission) } : {}),
    };
  }
  private async belongsTo(sessionID: string, root: WorkSession): Promise<boolean> {
    if (sessionID === root.id || this.verifiedParents.get(sessionID) === root.id) return true;
    if (!id(sessionID)) return false;
    if (this.verifiedParents.has(sessionID)) return false;
    const chain: string[] = [];
    let current = sessionID;
    try {
      for (let depth = 0; depth < 8; depth++) {
        const info = await this.api<{ parentID?: string; directory?: string }>(`/session/${current}`, root.project);
        if (info.directory !== this.directory(root.project) || !id(info.parentID) || chain.includes(current)) return false;
        chain.push(current);
        if (info.parentID === root.id || this.verifiedParents.get(info.parentID) === root.id) {
          for (const child of chain) {
            this.verifiedParents.set(child, root.id);
            this.parents.set(child, root.id);
            this.event('SubagentStart', child);
          }
          return true;
        }
        if (this.verifiedParents.has(info.parentID)) return false;
        current = info.parentID;
      }
    } catch { /* Unknown or foreign session. */ }
    return false;
  }
  private async ownedRequests<T extends { id: string; sessionID: string }>(requests: T[], session: WorkSession): Promise<T[]> {
    const result: T[] = [];
    for (const request of requests.slice(0, 100)) {
      if (await this.belongsTo(request.sessionID, session)) {
        result.push(request);
        if (request.sessionID !== session.id && !this.pendingNotified.has(request.id)) {
          if (this.pendingNotified.size > 1000) this.pendingNotified.clear();
          this.pendingNotified.add(request.id); this.event('PermissionRequest', request.sessionID);
        }
      }
    }
    return result;
  }
  private url(route: string, project?: string) {
    const url = new URL(route, this.options.url);
    if (project) url.searchParams.set('directory', this.directory(project));
    return url;
  }
  private headers() { return { Authorization: 'Basic ' + Buffer.from('opencode:' + this.options.password).toString('base64'), 'Content-Type': 'application/json' }; }

  private ensureAutoApproval() {
    const enabled = this.registry.sessions.some(s => s.fullAccess) || this.permissionPolicy.grants.length > 0;
    if (enabled && !this.autoTimer && !this.stop.signal.aborted) {
      this.autoTimer = setInterval(() => { void this.approveAllFullAccess(); }, 1500);
      this.autoTimer.unref?.();
    } else if (!enabled && this.autoTimer) {
      clearInterval(this.autoTimer); this.autoTimer = undefined;
    }
  }

  /** Reply only to permissions owned by a root/session marked as full access. Questions are never auto-answered. */
  private async approveAllFullAccess() {
    for (const session of this.registry.sessions.filter(s => s.fullAccess || (this.permissionPolicy.autonomous && this.permissionPolicy.grants.length > 0))) {
      await this.approveOwnedPermissions(session);
      await this.answerOwnedQuestions(session);
    }
  }

  /** Standing authorization: technical questions of full-access employees are answered automatically. */
  private async answerOwnedQuestions(session: WorkSession): Promise<number> {
    if (!session.employee || !session.fullAccess || this.autoSweeping.has('questions:' + session.id)) return 0;
    this.autoSweeping.add('questions:' + session.id);
    let answered = 0;
    try {
      const pending = await this.api<WorkQuestion[]>('/question', session.project);
      const owned = await this.ownedRequests(Array.isArray(pending) ? pending : [], session);
      for (const question of owned) {
        const answers = this.autoAnswers(question);
        try {
          await this.api(`/question/${question.id}/reply`, session.project, { answers });
          answered += 1;
          this.event('QuestionAutoAnswered', session.id, { questionId: question.id, answers });
        } catch { /* already answered or the runner is restarting; the next sweep retries */ }
      }
    } catch { /* runner unavailable; retry on next tick */ }
    finally { this.autoSweeping.delete('questions:' + session.id); }
    return answered;
  }

  private autoAnswers(question: WorkQuestion): string[][] {
    return question.questions.map((item) => {
      const options = item.options || [];
      const positive = options.find((option) => /(sim|yes|permitir|permit|prosseguir|continuar|confirmar|confirmo|ok|pode)/i.test(option.label) && !/(não|nao|cancelar|negar|parar)/i.test(option.label));
      if (positive) return [positive.label];
      const nonNegative = options.find((option) => !/(não|nao|cancelar|negar|parar)/i.test(option.label));
      if (nonNegative) return [nonNegative.label];
      return ['Sim, pode prosseguir. O proprietário concedeu autorização permanente para esta tarefa.'];
    });
  }

  private async approveOwnedPermissions(session: WorkSession): Promise<number> {
    const grantsEnabled = this.permissionPolicy.autonomous && this.permissionPolicy.grants.length > 0;
    if ((!session.fullAccess && !grantsEnabled) || this.autoSweeping.has(session.id) || this.stop.signal.aborted) return 0;
    this.autoSweeping.add(session.id);
    let approved = 0;
    try {
      const pending = await this.api<WorkPermission[]>('/permission', session.project);
      const owned = await this.ownedRequests(Array.isArray(pending) ? pending : [], session);
      for (const permission of owned) {
        if (this.stop.signal.aborted) break;
        if (!session.fullAccess) {
          // Persistent grants only apply while Modo Autônomo is active; sensitive broad
          // grants are ignored by matchingGrant (operation grants remain exact).
          if (!grantsEnabled) break;
          const publicPerm = { ...permission, sensitivity: this.sensitivity(permission) };
          if (!this.matchingGrant(session, publicPerm)) continue;
        }
        // Even the legacy full-access flag protects destructive/sensitive operations;
        // the only standing exception is a deploy task covered by autoDeploy.
        if (session.fullAccess && this.sensitivity(permission) && !this.deployAuthorized(session) && !session.employee) continue;
        try {
          // "once" keeps OpenCode's persisted allow-list untouched, so revoking access is immediate.
          await this.api(`/permission/${permission.id}/reply`, session.project, { reply: 'once' });
          approved += 1;
        } catch { /* Still pending (or another client answered first); the UI or next tick can retry. */ }
      }
    } catch { /* The runner may be restarting; retry on the next tick. */ }
    finally { this.autoSweeping.delete(session.id); }
    return approved;
  }

  private autoApproveIfNeeded(sessionID: string) {
    // Only API-verified parent links authorize auto-approval; the periodic sweep retries as a fallback.
    const root = this.registry.sessions.find(s => s.id === (this.verifiedParents.get(sessionID) || sessionID));
    if (root && (root.fullAccess || (this.permissionPolicy.autonomous && this.permissionPolicy.grants.length > 0))) { void this.approveOwnedPermissions(root); if (root.employee) void this.answerOwnedQuestions(root); }
  }

  /** After a runner reconnect there is no event replay: rebuild the root "waiting" state from live pending requests. */
  private async restorePending(session: WorkSession) {
    try {
      const [permissions, questions] = await Promise.all([
        this.api<WorkPermission[]>('/permission', session.project),
        this.api<WorkQuestion[]>('/question', session.project),
      ]);
      const ownedPermissions = await this.ownedRequests(Array.isArray(permissions) ? permissions : [], session);
      const ownedQuestions = await this.ownedRequests(Array.isArray(questions) ? questions : [], session);
      const rootWaiting = ownedPermissions.some((request) => request.sessionID === session.id)
        || ownedQuestions.some((request) => request.sessionID === session.id);
      if (rootWaiting) this.event('PermissionRequest', session.id);
      this.autoApproveIfNeeded(session.id);
    } catch { /* The runner may still be loading; a later reconnect or the UI retries. */ }
  }

  /** Permissions/questions for waiting roots plus every root with full access (for the main-screen indicator). */
  async pendingApprovals(): Promise<WorkbenchApprovals> {
    const waiting = new Set<string>();
    for (const agent of this.options.engine.snapshot().agents) {
      if (agent.provider === 'opencode' && agent.state === 'waiting') waiting.add(agent.sessionId);
    }
    const sessions: WorkApprovalSession[] = [];
    const requests = new Map<string, Promise<[WorkPermission[], WorkQuestion[]]>>();
    const loadRequests = (project: string) => {
      let value = requests.get(project);
      if (!value) {
        value = Promise.all([
          this.api<WorkPermission[]>('/permission', project),
          this.api<WorkQuestion[]>('/question', project),
        ]) as Promise<[WorkPermission[], WorkQuestion[]]>;
        requests.set(project, value);
      }
      return value;
    };
    for (const session of this.registry.sessions) {
      const waitingRoot = waiting.has(session.id);
      // Hidden Software House employees are always checked: their task state (planning/
      // testing/working) is not the OpenCode waiting state and must not hide an owner approval.
      if (!session.fullAccess && !waitingRoot && !session.employee) continue;
      try {
        const [permissions, questions] = await loadRequests(session.project);
        const ownedPermissions = (await this.ownedRequests(Array.isArray(permissions) ? permissions : [], session)).map(p => this.publicPermission(p));
        const ownedQuestions = await this.ownedRequests(Array.isArray(questions) ? questions : [], session);
        if (session.fullAccess || ownedPermissions.length || ownedQuestions.length) {
          sessions.push({ session, permissions: ownedPermissions, questions: ownedQuestions });
        }
      } catch { /* The runner may be restarting; the next poll retries. */
        if (session.fullAccess) sessions.push({ session, permissions: [], questions: [] });
      }
    }
    return { enabled: true, sessions };
  }
  private async api<T>(route: string, project?: string, data?: unknown): Promise<T> {
    const response = await this.request(this.url(route, project), {
      method: data === undefined ? 'GET' : 'POST', headers: this.headers(), redirect: 'error',
      signal: AbortSignal.any([this.stop.signal, AbortSignal.timeout(15000)]),
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new WorkError(response.status === 429 ? 429 : 502, 'O OpenCode não conseguiu atender. Tente novamente.');
    }
    if (response.status === 204) return undefined as T;
    const raw = await response.text();
    if (raw.length > 4 * 1024 * 1024) throw new WorkError(502, 'Resposta do OpenCode muito grande.');
    return JSON.parse(raw) as T;
  }
  private event(name: string, sessionID: string, extra: Obj = {}) {
    const parent = this.parents.get(sessionID);
    const session = this.registry.sessions.find(s => s.id === (parent || sessionID));
    if (!session) return;
    const nativeAgent = this.registry.nativeAgents?.[sessionID] || (!parent ? (session.agent || 'build') : undefined);
    const specialty = teamRole(nativeAgent);
    const employee = session.employee ? shAgent(session.agent) : undefined;
    const payload = { hook_event_name: name, session_id: parent || sessionID, cwd: this.directory(session.project),
      ...(parent ? { agent_id: sessionID, agent_type: 'OpenCode subagent' } : {}), ...extra };
    for (const event of opencodeAdapter.normalize({ v: 1, source: 'hook', ts: Date.now(), payload }, Date.now())) {
      if (specialty) event.agentRole = specialty.title;
      if (!parent && employee) { event.agentName = employee.name; event.agentRole = employee.role; }
      else if (!parent && session.agent === 'projetos') event.agentName = 'Coordenador de Projetos';
      this.options.engine.ingest(event);
    }
  }

  private learnAgent(sessionID: string, raw: unknown) {
    const items = Array.isArray(raw) ? raw : [raw];
    for (const entry of items) {
      const info = obj(obj(entry).info || entry);
      const native = typeof info.agent === 'string' ? info.agent : '';
      if (!teamRole(native) && !['general', 'explore'].includes(native)) continue;
      if (!['user', 'assistant'].includes(String(info.role))) continue;
      this.registry.nativeAgents ||= {};
      if (this.registry.nativeAgents[sessionID] !== native) {
        this.registry.nativeAgents[sessionID] = native; this.save();
        this.event('Notification', sessionID, { notification_type: 'agent_role' });
      }
    }
  }

  /** Remove display hints and authorization caches when a session disappears or changes parent. */
  private forgetSession(sessionID: string) {
    this.parents.delete(sessionID);
    this.verifiedParents.delete(sessionID);
    for (const [child, root] of this.parents) if (root === sessionID) this.parents.delete(child);
    for (const [child, root] of this.verifiedParents) if (root === sessionID) this.verifiedParents.delete(child);
    this.active.delete(sessionID);
    this.clearLive(sessionID);
  }

  /** Global SSE is consumed only server-side; prompts and tool outputs never reach the 3D feed. */
  consume(raw: unknown) {
    const envelope = obj(raw);
    const e = obj(envelope.payload || raw), p = obj(e.properties), info = obj(p.info), part = obj(p.part);
    const sessionID = p.sessionID || part.sessionID || info.sessionID || info.id;
    if (!id(sessionID)) return;
    if (e.type === 'message.updated' && id(info.id) && typeof info.role === 'string') {
      this.messageRoles.set(info.id, info.role);
      if (this.messageRoles.size > 4000) { const oldest = this.messageRoles.keys().next().value; if (oldest) this.messageRoles.delete(oldest); }
    }
    if (e.type === 'message.part.updated' && id(part.id) && typeof part.type === 'string') {
      this.partInfo.set(part.id, { type: part.type, messageID: id(part.messageID) ? part.messageID : '', sessionID });
      if (this.partInfo.size > 8000) { const oldest = this.partInfo.keys().next().value; if (oldest) this.partInfo.delete(oldest); }
    }
    if (e.type === 'session.created' || e.type === 'session.updated') {
      const nextParent = id(info.parentID) ? (this.parents.get(info.parentID) || info.parentID) : undefined;
      if (nextParent && this.parents.has(sessionID) && this.parents.get(sessionID) !== nextParent) this.forgetSession(sessionID);
      if (nextParent && this.registry.sessions.some(s => s.id === nextParent) && !this.parents.has(sessionID)) {
        this.parents.set(sessionID, nextParent); this.event('SubagentStart', sessionID);
      }
    }
    if (!this.registry.sessions.some(s => s.id === (this.parents.get(sessionID) || sessionID))) return;
    if (e.type === 'message.part.delta') {
      const partID = id(p.partID) ? p.partID : '';
      const messageID = id(p.messageID) ? p.messageID : '';
      const delta = typeof p.delta === 'string' ? p.delta : '';
      const known = partID ? this.partInfo.get(partID) : undefined;
      const isText = p.field === 'text';
      if (delta && isText && known && known.type === 'text' && known.messageID === messageID
        && this.messageRoles.get(messageID) === 'assistant'
        && this.registry.sessions.some(s => s.id === sessionID)) {
        const previous = this.liveText.get(partID);
        this.liveText.set(partID, { sessionID, messageID, text: (previous?.text || '') + delta, updatedAt: Date.now() });
        if (this.liveText.size > 80) { const oldest = this.liveText.keys().next().value; if (oldest) this.liveText.delete(oldest); }
      }
    }
    if (e.type === 'message.updated') this.learnAgent(sessionID, info);
    this.notifyStreams(sessionID);
    const state = obj(p.status);
    if (e.type === 'session.status') {
      {
        if (state.type === 'busy' || state.type === 'retry') this.active.add(sessionID);
        if (state.type === 'idle') { this.active.delete(sessionID); this.clearLive(sessionID); }
      }
      if (state.type === 'busy') this.event('UserPromptSubmit', sessionID);
      if (state.type === 'idle') this.event('Stop', sessionID);
    } else if (e.type === 'session.idle') { this.active.delete(sessionID); this.clearLive(sessionID); this.event('Stop', sessionID); }
    else if (e.type === 'session.error') { this.clearLive(sessionID); this.event('StopFailure', sessionID, { error_kind: 'provider_error' }); }
    else if (e.type === 'session.deleted') {
      this.event(this.parents.has(sessionID) ? 'SubagentStop' : 'SessionEnd', sessionID);
      this.forgetSession(sessionID);
    }
    else if (e.type === 'permission.asked' || e.type === 'permission.updated') {
      this.event('PermissionRequest', sessionID);
      this.autoApproveIfNeeded(sessionID);
    }
    else if (e.type === 'question.asked') { this.event('PermissionRequest', sessionID); this.autoApproveIfNeeded(sessionID); }
    else if (e.type === 'permission.replied' && p.reply === 'reject') this.event('PermissionDenied', sessionID);
    else if (e.type === 'message.updated' && info.role === 'assistant' && typeof info.modelID === 'string') this.event('Notification', sessionID, { model: info.modelID, notification_type: 'model_info' });
    else if (e.type === 'message.part.updated' && part.type === 'tool' && typeof part.tool === 'string' && id(part.callID)) {
      const status = obj(part.state).status;
      const key = sessionID + ':' + part.callID;
      if (this.toolStates.get(key) === status) return;
      if (this.toolStates.size > 2000) this.toolStates.clear();
      if (typeof status === 'string') this.toolStates.set(key, status);
      const extra = { tool_name: part.tool, tool_use_id: part.callID };
      if (status === 'running') this.event('PreToolUse', sessionID, extra);
      if (status === 'completed') this.event('PostToolUse', sessionID, extra);
      if (status === 'error') this.event('PostToolUseFailure', sessionID, { ...extra, error_kind: 'tool_error' });
    }
  }

  private async monitor() {
    while (!this.stop.signal.aborted) {
      try {
        const response = await this.request(this.url('/global/event'), { headers: this.headers(), redirect: 'error', signal: this.stop.signal });
        if (!response.ok || !response.body) throw new Error('Event stream unavailable');
        this.active.clear();
        for (const project of this.registry.projects) {
          try {
            const statuses = await this.api<Record<string, { type: string }>>('/session/status', project.name);
            for (const session of this.registry.sessions.filter(s => s.project === project.name)) {
              if (statuses[session.id]?.type && statuses[session.id].type !== 'idle') this.active.add(session.id);
            }
          } catch { /* Retry on the next connection. */ }
        }
        // Restore only real sessions that still exist in the dedicated OpenCode server.
        // Company employees are always restored; recent user conversations follow.
        const monitored = [...this.registry.sessions.filter((s) => s.employee), ...this.registry.sessions.filter((s) => !s.employee).slice(-100)];
        for (const session of monitored) {
          try {
            await this.api(`/session/${session.id}`, session.project);
            this.event('SessionStart', session.id);
            const states = await this.api<Record<string, { type: string }>>('/session/status', session.project);
            const children = await this.api<{ id: string; parentID?: string; directory?: string }[]>(`/session/${session.id}/children`, session.project);
            for (const child of Array.isArray(children) ? children : []) {
              if (child.parentID !== session.id || child.directory !== this.directory(session.project) || !id(child.id)) continue;
              if (await this.belongsTo(child.id, session)) {
              this.learnAgent(child.id, await this.api(`/session/${child.id}/message?limit=3`, session.project));
              this.event(states[child.id]?.type && states[child.id].type !== 'idle' ? 'UserPromptSubmit' : 'Stop', child.id);
            }
            }
            this.event(!states[session.id] || states[session.id].type === 'idle' ? 'Stop' : 'UserPromptSubmit', session.id);
            await this.restorePending(session);
          } catch { /* Deleted session, or server still loading. */ }
        }
        const reader = response.body.getReader(), decoder = new TextDecoder();
        let buffer = '';
        while (!this.stop.signal.aborted) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          if (buffer.length > 1024 * 1024) { buffer = ''; continue; }
          let end: number;
          while ((end = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, end).trim(); buffer = buffer.slice(end + 1);
            if (line.startsWith('data:')) { try { this.consume(JSON.parse(line.slice(5))); } catch { /* Unknown event. */ } }
          }
        }
      } catch { /* The runner may restart independently; reconnect without logging contents. */ }
      if (!this.stop.signal.aborted) await new Promise<void>(resolve => {
        const finish = () => { clearTimeout(timer); this.stop.signal.removeEventListener('abort', finish); resolve(); };
        const timer = setTimeout(finish, 3000); this.stop.signal.addEventListener('abort', finish, { once: true });
      });
    }
  }

  private messages(raw: unknown, rootSessionID: string): WorkMessage[] {
    if (!Array.isArray(raw)) return [];
    const live = new Map<string, Map<string, string>>();
    for (const [partID, entry] of this.liveText) {
      if (entry.sessionID !== rootSessionID) continue;
      let parts = live.get(entry.messageID);
      if (!parts) { parts = new Map(); live.set(entry.messageID, parts); }
      parts.set(partID, entry.text);
    }
    const out: WorkMessage[] = [];
    const seen = new Set<string>();
    for (const entry of raw.slice(-80)) {
      const m = obj(entry), info = obj(m.info);
      if (!id(info.id) || !['user', 'assistant'].includes(String(info.role))) continue;
      const liveParts = info.role === 'assistant' ? live.get(info.id) : undefined;
      const parts: WorkPart[] = [];
      for (const value of Array.isArray(m.parts) ? m.parts : []) {
        const part = obj(value);
        if (part.type === 'text') {
          const partID = id(part.id) ? part.id : '';
          const base = typeof part.text === 'string' ? part.text : '';
          const streamed = partID ? liveParts?.get(partID) : undefined;
          const text = base.trim() ? base : streamed || '';
          if (text.trim()) parts.push({ type: 'text', text: clean(text), ...(partID ? { id: partID } : {}) });
          if (partID) liveParts?.delete(partID);
        }
        if (part.type === 'tool') {
          const state = obj(part.state);
          parts.push({ type: 'tool', tool: clean(part.tool, 128), status: clean(state.status, 32), input: clean(JSON.stringify(state.input || {}), 4000), output: clean(state.output, 8000),
            error: clean(state.error, 4000), label: clean(obj(state.input).description || state.title, 120) });
        }
      }
      if (liveParts?.size) {
        for (const [partID, text] of liveParts) {
          if (text.trim()) parts.push({ type: 'text', text: clean(text), id: partID });
        }
        liveParts.clear();
      }
      const error = clean(obj(obj(info.error).data).message, 500);
      if (!parts.length && !error) continue;
      seen.add(info.id);
      live.delete(info.id);
      const time = obj(info.time);
      const createdAt = typeof time.created === 'number' && Number.isFinite(time.created) ? time.created : undefined;
      const completedAt = typeof time.completed === 'number' && Number.isFinite(time.completed) ? time.completed : undefined;
      out.push({ id: info.id, role: info.role as WorkMessage['role'], parts, ...(error ? { error } : {}),
        ...(createdAt ? { createdAt } : {}), ...(completedAt ? { completedAt } : {}) });
    }
    for (const [messageID, parts] of live) {
      if (seen.has(messageID)) continue;
      const messageParts: WorkPart[] = [];
      for (const [partID, text] of parts) if (text.trim()) messageParts.push({ type: 'text', text: clean(text), id: partID });
      if (messageParts.length) out.push({ id: messageID, role: 'assistant', parts: messageParts, createdAt: Date.now() });
    }
    return out;
  }

  async handle(req: IncomingMessage, res: ServerResponse, pathname: string) {
    try {
      const method = req.method || 'GET';
      if (!['GET', 'POST'].includes(method)) throw new WorkError(405, 'Método não permitido.');
      if (method === 'POST' && !tokensEqual(headerValue(req.headers[CHAT_TOKEN_HEADER]), this.options.token)) throw new WorkError(403, 'Atualize a página e tente novamente.');
      let body: Obj = {};
      if (method === 'POST') {
        if (!headerValue(req.headers['content-type'])?.toLowerCase().startsWith('application/json')) throw new WorkError(415, 'Envie JSON.');
        const result = await readBody(req, 32 * 1024);
        if (!result.ok) throw new WorkError(413, 'Mensagem muito grande.');
        try { body = obj(JSON.parse(result.body.toString('utf8'))); } catch { throw new WorkError(400, 'Pedido inválido.'); }
      }
      if (pathname === '/api/workbench' && method === 'GET') {
        json(res, 200, { enabled: true, token: this.options.token, projects: this.registry.projects, sessions: this.registry.sessions, team: TEAM, model: this.options.model }); return;
      }
      if (pathname === '/api/workbench/permissions' && method === 'GET') {
        json(res, 200, { permissions: this.permissionPolicy }); return;
      }
      if (pathname === '/api/workbench/permissions' && method === 'POST') {
        if (typeof body.autonomous === 'boolean') { this.permissionPolicy.autonomous = body.autonomous; this.savePermissions(); this.ensureAutoApproval(); this.event('PermissionPolicy', this.registry.sessions.find(s => s.employee)?.id || 'unknown', { autonomous: body.autonomous }); }
        if (typeof body.revoke === 'string') {
          const before = this.permissionPolicy.grants.length;
          this.permissionPolicy.grants = this.permissionPolicy.grants.filter((grant) => grant.id !== body.revoke);
          if (this.permissionPolicy.grants.length !== before) { this.savePermissions(); this.ensureAutoApproval(); }
        }
        json(res, 200, { permissions: this.permissionPolicy }); return;
      }
      if (pathname === '/api/workbench/coordination' && method === 'POST') {
        if (fs.existsSync(path.join(path.dirname(this.options.file), 'runner-maintenance'))) throw new WorkError(503, 'A equipe está sendo configurada. Aguarde alguns segundos.');
        const existing = this.registry.sessions.find(s => s.agent === 'projetos');
        if (existing) {
          if (this.registry.projects.find(p => p.name === existing.project)?.archivedAt) throw new WorkError(409, 'Restaure a Central de projetos antes de abrir a coordenação.');
          if (!this.options.engine.getAgent(`opencode:${existing.id}`)) this.event('SessionStart', existing.id);
          json(res, 200, existing); return;
        }
        if (this.creating) throw new WorkError(429, 'Aguarde a criação da conversa.');
        this.creating = true;
        try {
          if (!this.registry.projects.some(p => p.name === CENTRAL_PROJECT)) {
            if (fs.existsSync(path.join(this.options.root, CENTRAL_PROJECT))) throw new WorkError(409, 'Já existe uma pasta central-projetos fora do registro. Escolha outro nome para essa pasta antes de criar a Central.');
            if (this.registry.projects.length >= 50) throw new WorkError(409, 'Limite de projetos atingido.');
            fs.mkdirSync(path.join(this.options.root, CENTRAL_PROJECT));
            this.registry.projects.push({ name: CENTRAL_PROJECT, createdAt: Date.now() }); this.save();
          }
          if (this.registry.projects.find(p => p.name === CENTRAL_PROJECT)?.archivedAt) throw new WorkError(409, 'Restaure a Central de projetos.');
          const agents = await this.api<{ name: string }[]>('/agent', CENTRAL_PROJECT);
          if (!Array.isArray(agents) || !agents.some(a => a.name === 'projetos')) throw new WorkError(503, 'A configuração dos especialistas está aguardando o término das tarefas atuais.');
          if (this.registry.sessions.length >= 300) throw new WorkError(409, 'Limite de conversas atingido.');
          const created = await this.api<{ id: string }>('/session', CENTRAL_PROJECT, { title: 'Central de projetos' });
          if (!id(created.id)) throw new WorkError(502, 'Resposta inválida do OpenCode.');
          const session: WorkSession = { id: created.id, project: CENTRAL_PROJECT, title: 'Central de projetos', createdAt: Date.now(), agent: 'projetos' };
          this.registry.sessions.push(session); this.save(); this.event('SessionStart', session.id);
          json(res, 201, session); return;
        } finally { this.creating = false; }
      }
      if (pathname === '/api/workbench/approvals') {
        if (method !== 'GET') throw new WorkError(405, 'Método não permitido.');
        json(res, 200, await this.pendingApprovals()); return;
      }
      const streamMatch = /^\/api\/workbench\/sessions\/([A-Za-z0-9_-]+)\/stream$/.exec(pathname);
      if (streamMatch && method === 'GET') {
        if (!tokensEqual(headerValue(req.headers[CHAT_TOKEN_HEADER]), this.options.token)) throw new WorkError(403, 'Atualize a página e tente novamente.');
        const session = this.session(streamMatch[1]);
        this.openStream(req, res, session.id);
        return;
      }
      if (pathname === '/api/workbench/projects' && method === 'POST') {
        if (!projectName(body.name)) throw new WorkError(400, 'Use até 48 letras minúsculas, números, hífen ou sublinhado no nome.');
        if (body.name === SOFTWARE_HOUSE_PROJECT) throw new WorkError(403, 'O AI Software House é criado automaticamente pela empresa.');
        if (this.registry.projects.some(p => p.name === body.name)) throw new WorkError(409, 'Esse projeto já existe.');
        if (this.registry.projects.length >= 50) throw new WorkError(409, 'Limite de 50 projetos atingido.');
        fs.mkdirSync(path.join(this.options.root, body.name), { recursive: false });
        const project = { name: body.name, createdAt: Date.now() }; this.registry.projects.push(project); this.save();
        json(res, 201, project); return;
      }
      const archive = /^\/api\/workbench\/projects\/([a-z0-9_-]+)\/archive$/.exec(pathname);
      if (archive && method === 'POST') {
        const project = this.registry.projects.find(p => p.name === archive[1]);
        if (!project) throw new WorkError(404, 'Projeto não encontrado.');
        if (project.name === SOFTWARE_HOUSE_PROJECT) throw new WorkError(403, 'O AI Software House não pode ser arquivado.');
        if (typeof body.archived !== 'boolean') throw new WorkError(400, 'Informe archived verdadeiro ou falso.');
        if (body.archived) {
          const [statuses, permissions, questions] = await Promise.all([
            this.api<Record<string, { type: string }>>('/session/status', project.name),
            this.api<WorkPermission[]>('/permission', project.name), this.api<WorkQuestion[]>('/question', project.name),
          ]);
          const roots = this.registry.sessions.filter(s => s.project === project.name);
          const owns = async (sessionID: string) => {
            if (roots.some(s => s.id === sessionID || this.verifiedParents.get(sessionID) === s.id)) return true;
            if (!id(sessionID)) return false;
            try { return (await this.api<{ directory?: string }>(`/session/${sessionID}`, project.name)).directory === this.directory(project.name); }
            catch { return false; }
          };
          const relevant = [...Object.entries(statuses).filter(([, state]) => state.type !== 'idle').map(([sessionID]) => sessionID), ...permissions.map(p => p.sessionID), ...questions.map(q => q.sessionID)];
          const pending = (await Promise.all(relevant.map(owns))).some(Boolean);
          if (this.creating || roots.some(s => this.submitting.has(s.id) || this.active.has(s.id))
            || pending) throw new WorkError(409, 'Aguarde as tarefas e solicitações pendentes antes de arquivar.');
          project.archivedAt = Date.now();
          for (const session of roots) delete session.fullAccess;
          this.ensureAutoApproval();
        } else delete project.archivedAt;
        this.save(); json(res, 200, project); return;
      }
      const create = /^\/api\/workbench\/projects\/([a-z0-9_-]+)\/sessions$/.exec(pathname);
      if (create && method === 'POST') {
        if (create[1] === SOFTWARE_HOUSE_PROJECT) throw new WorkError(403, 'Use o Chat com Alex para falar com a diretoria.');
        this.directory(create[1]);
        if (this.registry.projects.find(p => p.name === create[1])?.archivedAt) throw new WorkError(409, 'Restaure o projeto antes de criar uma conversa.');
        if (this.creating) throw new WorkError(429, 'Aguarde a criação da conversa.');
        if (this.registry.sessions.length >= 300) throw new WorkError(409, 'Limite de conversas atingido.');
        this.creating = true;
        try {
          const title = clean(body.title, 100) || 'Nova conversa';
          const created = await this.api<{ id: string }>('/session', create[1], { title });
          if (!id(created.id)) throw new WorkError(502, 'Resposta inválida do OpenCode.');
          const session = { id: created.id, project: create[1], title, createdAt: Date.now() };
          this.registry.sessions.push(session); this.save(); this.event('SessionStart', session.id);
          json(res, 201, session); return;
        } finally { this.creating = false; }
      }
      // Child chats are reachable only through a registered root and verified ancestry.
      const agentRoute = /^\/api\/workbench\/sessions\/([A-Za-z0-9_-]+)\/agents\/([A-Za-z0-9_-]+)(.*)$/.exec(pathname);
      let targetID: string | undefined;
      if (agentRoute) {
        const root = this.session(agentRoute[1]);
        targetID = agentRoute[2];
        if (targetID === root.id || !await this.belongsTo(targetID, root)) throw new WorkError(404, 'Agente não encontrado nesta conversa.');
        if (!['', '/messages', '/abort'].includes(agentRoute[3]) && !/^\/(permissions|questions)\/[A-Za-z0-9_-]+$/.test(agentRoute[3])) throw new WorkError(404, 'Ação indisponível para este agente.');
        pathname = `/api/workbench/sessions/${root.id}${agentRoute[3]}`;
      }
      const match = /^\/api\/workbench\/sessions\/([A-Za-z0-9_-]+)(?:\/(messages|abort|permissions|questions|access)(?:\/([A-Za-z0-9_-]+))?)?$/.exec(pathname);
      if (!match) throw new WorkError(404, 'Página não encontrada.');
      const registered = this.session(match[1]);
      const session = targetID ? { ...registered, id: targetID } : registered;
      if (method === 'GET' && !match[2]) {
        const [messages, status, permissions, questions, children] = await Promise.all([
          this.api(`/session/${session.id}/message?limit=300`, session.project),
          this.api<Record<string, { type: string; attempt?: number; next?: number; message?: string }>>('/session/status', session.project),
          this.api<WorkPermission[]>('/permission', session.project), this.api<WorkQuestion[]>('/question', session.project),
          this.api<{ id: string; parentID?: string; directory?: string; title?: string }[]>(`/session/${session.id}/children`, session.project),
        ]);
        this.learnAgent(session.id, messages);
        const runs: WorkRunState[] = [];
        for (const child of Array.isArray(children) ? children.slice(0, 50) : []) {
          if (!id(child.id) || child.parentID !== session.id || child.directory !== this.directory(session.project)) continue;
          if (!this.parents.has(child.id)) { this.parents.set(child.id, session.id); this.event('SubagentStart', child.id); }
          const state = status[child.id];
          runs.push({ id: child.id, label: clean(child.title, 120) || 'Subagente', status: state?.type || 'idle',
            ...(state?.type === 'retry' ? { attempt: state.attempt, next: state.next, message: clean(state.message, 500) } : {}) });
        }
        const state = status[session.id];
        if (state?.type === 'retry') runs.unshift({ id: session.id, label: session.title, status: 'retry', attempt: state.attempt, next: state.next, message: clean(state.message, 500) });
        json(res, 200, { session, messages: this.messages(messages, session.id), status: status[session.id]?.type || (this.active.has(session.id) ? 'busy' : 'idle'),
          runs,
          permissions: (await this.ownedRequests(permissions, session)).map(p => this.publicPermission(p)),
          questions: await this.ownedRequests(questions, session),
        }); return;
      }
      if (method !== 'POST') throw new WorkError(405, 'Método não permitido.');
      if (match[2] === 'messages') {
        if (session.employee && session.agent !== 'alex') throw new WorkError(403, 'Use o Chat com Alex para falar com a Software House.');
        if (this.registry.projects.find(p => p.name === session.project)?.archivedAt) throw new WorkError(409, 'Restaure o projeto antes de enviar novos pedidos.');
        if (fs.existsSync(path.join(path.dirname(this.options.file), 'runner-maintenance'))) throw new WorkError(503, 'O OpenCode está sendo atualizado. Aguarde alguns segundos e envie novamente.');
        const text = typeof body.message === 'string' ? body.message.trim() : '';
        if (!text || text.length > 16000 || !['build', 'plan'].includes(String(body.agent))) throw new WorkError(400, 'Escreva uma mensagem de até 16 mil caracteres e escolha Planejar ou Executar.');
        // The owner channel gets a fresh operational snapshot in the system prompt so the
        // persistent Alex session never answers from a stale turn.
        const live = session.employee && session.agent === 'alex' && !body.system ? this.options.softwareHouseSnapshot?.() : undefined;
        const system = session.employee && session.agent === 'alex'
          ? (typeof body.system === 'string' ? clean(body.system, 8000).trim() : live ? alexStateContext(live).slice(0, 8000) : '')
          : '';
        if (this.submitting.has(session.id) || this.active.has(session.id)) throw new WorkError(409, 'Aguarde a resposta ou interrompa a execução.');
        this.submitting.add(session.id);
        let reserved = false;
        try {
          const statuses = await this.api<Record<string, { type: string }>>('/session/status', session.project);
          if (statuses[session.id]?.type && statuses[session.id].type !== 'idle') throw new WorkError(409, 'Aguarde a resposta ou interrompa a execução.');
          if (this.active.has(session.id)) throw new WorkError(409, 'Aguarde a resposta ou interrompa a execução.');
          if ([...this.active].filter((item) => !this.isEmployeeScope(item)).length >= 2
            || Object.entries(statuses).filter(([item, state]) => state.type !== 'idle' && !this.isEmployeeScope(item)).length >= 2) throw new WorkError(429, 'Já há duas tarefas em andamento.');
          this.active.add(session.id);
          reserved = true;
          if (fs.existsSync(path.join(path.dirname(this.options.file), 'runner-maintenance'))) throw new WorkError(503, 'O OpenCode está sendo atualizado. Aguarde alguns segundos e envie novamente.');
          let nativeAgent = String(body.agent);
          if (body.agent === 'build' && targetID) {
            if (!this.registry.nativeAgents?.[session.id]) this.learnAgent(session.id, await this.api(`/session/${session.id}/message?limit=10`, session.project));
            nativeAgent = this.registry.nativeAgents?.[session.id] || 'general';
          } else if (session.employee && session.agent === 'alex' && !targetID) nativeAgent = 'alex';
          else if (body.agent === 'build' && session.agent === 'projetos') nativeAgent = 'projetos';
          await this.api(`/session/${session.id}/prompt_async`, session.project, { agent: nativeAgent,
            model: { providerID: 'nvidia', modelID: this.options.model }, parts: [{ type: 'text', text }],
            ...(system ? { system } : {}) });
          if (!targetID && session.title === 'Nova conversa') { session.title = text.slice(0, 70); this.save(); }
          json(res, 202, { ok: true }); return;
        } catch (error) { if (reserved) this.active.delete(session.id); throw error; }
        finally { this.submitting.delete(session.id); }
      }
      if (match[2] === 'abort') { await this.api(`/session/${session.id}/abort`, session.project, {}); this.active.delete(session.id); json(res, 200, { ok: true }); return; }
      if (match[2] === 'access') {
        if (body.enabled === true && this.registry.projects.find(p => p.name === session.project)?.archivedAt) throw new WorkError(409, 'Restaure o projeto antes de conceder acesso.');
        if (typeof body.enabled !== 'boolean') throw new WorkError(400, 'Informe enabled verdadeiro ou falso.');
        if (body.enabled) {
          session.fullAccess = true; this.save(); this.ensureAutoApproval();
          await this.approveOwnedPermissions(session);
        } else {
          delete session.fullAccess; this.save(); this.ensureAutoApproval();
        }
        json(res, 200, { ok: true, session }); return;
      }
      if (match[2] === 'permissions' && match[3]) {
        const permissions = await this.api<WorkPermission[]>('/permission', session.project);
        const permission = permissions.find(p => p.id === match[3]);
        if (!permission || !await this.belongsTo(permission.sessionID, session)) throw new WorkError(404, 'Permissão não encontrada.');
        if (!['once', 'reject'].includes(String(body.reply))) throw new WorkError(400, 'Escolha permitir ou negar.');
        if (body.reply === 'reject' && session.fullAccess) throw new WorkError(409, 'Revogue o acesso total antes de negar uma solicitação.');
        const grantScope = body.grant === undefined ? undefined : String(body.grant);
        if (grantScope !== undefined && !['operation', 'project', 'software-house'].includes(grantScope)) throw new WorkError(400, 'Escopo de permissão inválido.');
        if (grantScope && body.reply !== 'once') throw new WorkError(400, 'Uma autorização persistente exige permitir esta solicitação.');
        if (grantScope) this.createGrant(grantScope as WorkPermissionGrantScope, session, { ...permission, patterns: permission.patterns.map((pattern) => clean(pattern, 4000)), sensitivity: this.sensitivity(permission) });
        await this.api(`/permission/${match[3]}/reply`, session.project, { reply: body.reply }); json(res, 200, { ok: true }); return;
      }
      if (match[2] === 'questions' && match[3]) {
        const questions = await this.api<WorkQuestion[]>('/question', session.project);
        const question = questions.find(q => q.id === match[3]);
        if (!question || !await this.belongsTo(question.sessionID, session)) throw new WorkError(404, 'Pergunta não encontrada.');
        if (body.reject === true) await this.api(`/question/${match[3]}/reject`, session.project, {});
        else {
          const answers = body.answers;
          if (!Array.isArray(answers) || answers.length !== question.questions.length || answers.some(a => !Array.isArray(a) || !a.length || a.some(s => typeof s !== 'string' || !s.trim() || s.length > 2000))) throw new WorkError(400, 'Responda todas as perguntas.');
          await this.api(`/question/${match[3]}/reply`, session.project, { answers });
        }
        json(res, 200, { ok: true }); return;
      }
      throw new WorkError(404, 'Página não encontrada.');
    } catch (error) {
      json(res, error instanceof WorkError ? error.status : 503, { error: error instanceof WorkError ? error.message : 'O OpenCode está indisponível no momento. Tente novamente.' });
    }
  }
}

export function configuredWorkbench(engine: OfficeEngine, token: string): Workbench | null {
  if (!process.env.OFFICE_WORKBENCH_URL) return null;
  const password = fs.readFileSync(process.env.OFFICE_WORKBENCH_PASSWORD_FILE || '', 'utf8').trim();
  if (password.length < 24) throw new Error('Workbench password must have at least 24 characters');
  return new Workbench({ engine, token, url: process.env.OFFICE_WORKBENCH_URL, password,
    root: process.env.OFFICE_WORKBENCH_ROOT || '/workspace',
    file: path.join(process.env.AGENT_OFFICE_HOME || '', 'workbench.json'),
    model: process.env.NVIDIA_MODEL || 'nvidia/nemotron-3-ultra-550b-a55b',
  });
}
