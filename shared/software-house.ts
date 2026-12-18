import catalog from './software-house.json';

export const SOFTWARE_HOUSE_PROJECT = 'software-house';
export const SOFTWARE_HOUSE_TITLE = 'AI Software House';
export const SH_MCP_TOKEN_HEADER = 'x-agent-office-software-house';

export type SHD = 'executive' | 'project-management' | 'engineering' | 'product-design' | 'quality-security' | 'infrastructure-ops';
export type SHPermission = 'allow' | 'ask' | 'deny';

export interface SHDepartment {
  id: SHD;
  title: string;
  short: string;
  description: string;
  color: string;
}

export interface SHSeedAgent {
  id: string;
  name: string;
  role: string;
  department: SHD;
  workplace: 'office' | 'home';
  managerId: string | null;
  level: number;
  gender: 'male' | 'female';
  write: boolean;
  shell: SHPermission;
  web: boolean;
  responsibilities: string[];
  skills: string[];
  limits: string[];
  instructions: string;
}

const parsed = catalog as { version: number; agents: SHSeedAgent[] };
export const SH_AGENTS: readonly SHSeedAgent[] = parsed.agents;
export const SH_AGENT_COUNT = SH_AGENTS.length;
/** Stable order for dashboards and 3D. */
export const SH_AGENT_IDS = SH_AGENTS.map((agent) => agent.id) as readonly string[];
export const SH_MANAGEMENT_IDS = SH_AGENTS.filter((agent) => SH_AGENTS.some((item) => item.managerId === agent.id)).map((agent) => agent.id);
export const shIsManagement = (id: string | undefined): boolean => Boolean(id && SH_MANAGEMENT_IDS.includes(id));
export const SH_OFFICE_AGENT_IDS = SH_AGENTS.filter((agent) => agent.workplace === 'office').map((agent) => agent.id);
export const SH_HOME_AGENT_IDS = SH_AGENTS.filter((agent) => agent.workplace === 'home').map((agent) => agent.id);
/** Eligible coordinators for the permanent on-site minimum team (management, excluding the owner channel Alex). */
export const SH_MINIMUM_COORDINATOR_IDS = SH_AGENTS.filter((agent) => shIsManagement(agent.id) && agent.id !== 'alex').map((agent) => agent.id);
/** Eligible analysts for the permanent on-site minimum team (product/design and quality specialists). */
export const SH_MINIMUM_ANALYST_IDS = SH_AGENTS.filter((agent) => !shIsManagement(agent.id) && ['product-design', 'quality-security'].includes(agent.department)).map((agent) => agent.id);
export const shIsHomeOffice = (id: string | undefined): boolean => Boolean(shAgent(id)?.workplace === 'home');

/** The ten on-site employees own the ten desks of the original office; home-office agents work remotely. */
export const SH_OFFICE_DESK_BY_AGENT: Readonly<Record<string, number>> = Object.fromEntries(
  SH_AGENTS.filter((agent) => agent.workplace === 'office').map((agent, index) => [agent.id, index]),
);

/** Idle lounge visits: a short rotating window, at most two idle visitors. */
export const LOUNGE_VISIT_INTERVAL_MS = 20 * 60_000;
export const LOUNGE_VISIT_WINDOW_MS = 6 * 60_000;
export const LOUNGE_VISITOR_LIMIT = 2;
export function loungeVisitorsAt(idleIds: readonly string[], now: number, limit = LOUNGE_VISITOR_LIMIT): string[] {
  if (!idleIds.length || limit <= 0) return [];
  const phase = ((now % LOUNGE_VISIT_INTERVAL_MS) + LOUNGE_VISIT_INTERVAL_MS) % LOUNGE_VISIT_INTERVAL_MS;
  if (phase >= LOUNGE_VISIT_WINDOW_MS) return [];
  const slot = Math.floor(now / LOUNGE_VISIT_INTERVAL_MS);
  const count = Math.min(limit, idleIds.length);
  const start = ((slot % idleIds.length) + idleIds.length) % idleIds.length;
  return Array.from({ length: count }, (_, index) => idleIds[(start + index) % idleIds.length]);
}

export const SH_DEPARTMENTS: readonly SHDepartment[] = [
  { id: 'executive', title: 'Diretoria executiva', short: 'Diretoria', description: 'Interlocução com o proprietário, prioridades e apresentação de resultados.', color: '#f6c177' },
  { id: 'project-management', title: 'Gerenciamento de projetos', short: 'Projetos', description: 'Escopo, cronograma, dependências, riscos e acompanhamento das entregas.', color: '#7dd3fc' },
  { id: 'product-design', title: 'Produto e design', short: 'Produto', description: 'Produto, pesquisa, interface, design system e documentação.', color: '#f472b6' },
  { id: 'engineering', title: 'Engenharia de software', short: 'Engenharia', description: 'Arquitetura, implementação, dados, integrações e IA.', color: '#60a5fa' },
  { id: 'quality-security', title: 'Qualidade e segurança', short: 'Qualidade', description: 'Testes, revisão independente e proteção do produto.', color: '#34d399' },
  { id: 'infrastructure-ops', title: 'Infraestrutura e operações', short: 'Infraestrutura', description: 'Publicação, desempenho, confiabilidade e observabilidade.', color: '#a78bfa' },
] as const;

export const shDepartment = (id: SHD | string): SHDepartment | undefined => SH_DEPARTMENTS.find((department) => department.id === id);

export const SH_AGENT_BY_ID: Readonly<Record<string, SHSeedAgent>> = Object.fromEntries(SH_AGENTS.map((agent) => [agent.id, agent]));

export const shAgent = (id: string | undefined): SHSeedAgent | undefined => id ? SH_AGENT_BY_ID[id] : undefined;
export const shAgentLabel = (id: string | undefined) => {
  const agent = shAgent(id);
  return agent ? `${agent.name} — ${agent.role}` : '—';
};
export const shReports = (id: string): readonly SHSeedAgent[] => SH_AGENTS.filter((agent) => agent.managerId === id);
export const shManager = (id: string): SHSeedAgent | undefined => shAgent(shAgent(id)?.managerId ?? undefined);

export const SH_PHASES = [
  { id: 'intake', title: 'Recebimento da solicitação', owner: 'alex', description: 'Registrar pedido, objetivo, escopo e prioridade.' },
  { id: 'requirements', title: 'Levantamento de requisitos', owner: 'camila', description: 'Requisitos, histórias, critérios de aceite e dúvidas abertas.' },
  { id: 'scope', title: 'Definição de escopo', owner: 'marina', description: 'MVP, restrições, dependências, riscos e exclusões.' },
  { id: 'backlog', title: 'Planejamento e backlog', owner: 'marina', description: 'Tarefas priorizadas, fases e responsáveis.' },
  { id: 'architecture', title: 'Arquitetura', owner: 'victor', description: 'Solução técnica, contratos, decisões e padrões.' },
  { id: 'design', title: 'Prototipação e design', owner: 'julia', description: 'Jornadas, protótipos, interface, design system e acessibilidade.' },
  { id: 'build', title: 'Desenvolvimento', owner: 'rafael', description: 'Implementação por especialistas com escopo delimitado.' },
  { id: 'integration', title: 'Integração dos componentes', owner: 'pedro', description: 'Juntar entregas e resolver contratos entre camadas.' },
  { id: 'review', title: 'Revisão independente do código', owner: 'gustavo', description: 'Revisão somente leitura, achados priorizados e decisão técnica.' },
  { id: 'test', title: 'Testes funcionais e técnicos', owner: 'thiago', description: 'Execução real de testes, evidências e defeitos.' },
  { id: 'security', title: 'Validação de segurança', owner: 'andre', description: 'Revisão defensiva, segredos, autenticação e riscos.' },
  { id: 'deploy', title: 'Publicação em ambiente autorizado', owner: 'felipe', description: 'Publicação somente com aprovação humana registrada.' },
  { id: 'postdeploy', title: 'Testes pós-publicação', owner: 'renata', description: 'Healthcheck, URL, disponibilidade e observabilidade.' },
  { id: 'docs', title: 'Documentação', owner: 'clara', description: 'Manuais, operação, arquivos e comandos.' },
  { id: 'delivery', title: 'Entrega e apresentação', owner: 'alex', description: 'Relatório executivo com evidências e próximos passos.' },
] as const;
export type SHPhase = typeof SH_PHASES[number]['id'];

export const SH_TASK_STATUSES = ['backlog', 'ready', 'in_progress', 'waiting', 'review', 'blocked', 'done', 'cancelled'] as const;
export type SHTaskStatus = typeof SH_TASK_STATUSES[number];

export const SH_AGENT_STATES = ['available', 'planning', 'working', 'meeting', 'waiting', 'reviewing', 'testing', 'blocked', 'done'] as const;
export type SHAgentState = typeof SH_AGENT_STATES[number];

export const SH_STATUS_LABEL: Record<SHTaskStatus, string> = {
  backlog: 'Backlog', ready: 'Pronta', in_progress: 'Em execução', waiting: 'Aguardando', review: 'Em revisão', blocked: 'Bloqueada', done: 'Concluída', cancelled: 'Cancelada',
};
export const SH_PHASE_LABEL: Record<SHPhase, string> = Object.fromEntries(SH_PHASES.map((phase) => [phase.id, phase.title])) as Record<SHPhase, string>;
export const SH_PRIORITY_LABEL: Record<SHTask['priority'], string> = { low: 'Baixa', normal: 'Normal', high: 'Alta', urgent: 'Urgente' };
export const SH_TASK_ACTIVE: readonly SHTaskStatus[] = ['in_progress', 'waiting', 'review'];
export const SH_AGENT_SESSION_LIMIT = 300;

export const SH_AGENT_STATE_LABEL: Record<SHAgentState, string> = {
  available: 'Disponível', planning: 'Planejando', working: 'Trabalhando', meeting: 'Em reunião', waiting: 'Aguardando dependência', reviewing: 'Revisando', testing: 'Testando', blocked: 'Bloqueado', done: 'Concluído',
};

export type SHChecks = 'write' | 'shell' | 'web';

export interface SHProject {
  id: string; name: string; title: string; brief: string; status: 'active' | 'paused' | 'completed' | 'archived';
  priority: 'low' | 'normal' | 'high' | 'urgent'; path: string; createdAt: number; updatedAt: number;
  repo?: string; url?: string; containers?: string[]; ports?: string[]; start?: string; stop?: string; restart?: string;
  deliverables?: string[]; notes?: string; tests?: SHTestResult[];
  /** Generated when the project is completed; real access/deploy/test summary. */
  delivery?: SHProjectDelivery;
}

export interface SHProjectDelivery {
  at: number; summary: string; agents: string[]; path: string; repo?: string; url?: string; ports?: string[]; containers?: string[];
  tests: SHTestResult[]; deployStatus: 'published' | 'not_deployed' | 'unknown' | 'failed'; pending: string[];
}

export interface SHTestResult { command?: string; result: 'passed' | 'failed' | 'partial'; summary: string; at: number; taskId?: string; by?: string; }
export interface SHEvidence {
  files?: string[]; artifacts?: string[]; urls?: string[]; commands?: string[]; notes?: string; tests?: SHTestResult[];
}

export interface SHTask {
  id: string; projectId: string; parentId?: string; title: string; description: string; phase: SHPhase;
  assigneeId: string; createdBy: string; status: SHTaskStatus; priority: 'low' | 'normal' | 'high' | 'urgent';
  acceptance: string[]; dependencies: string[]; blockedReason?: string; focus?: string; checkpoint?: string;
  requiresApproval?: boolean; approvalId?: string;
  attempt: number; maxAttempts: number; createdAt: number; updatedAt: number; startedAt?: number; completedAt?: number;
  result?: string; evidence?: SHEvidence; reviewerId?: string; reviewedAt?: number; reviewNote?: string;
  sessionId?: string; dispatchMessageId?: string; lastError?: string; retryAt?: number; reviewNudgeAt?: number; reviewNudges?: number; ownerReviewApprovalId?: string; progress?: number;
  /** Set once when task text was auto-aligned to the project's official URL. */
  urlCorrectedAt?: number;
}

export interface SHDecision { id: string; projectId?: string; taskId?: string; title: string; rationale: string; by: string; at: number; status: 'proposed' | 'accepted' | 'superseded'; }
export interface SHApproval { id: string; projectId?: string; taskId?: string; action: string; reason: string; requestedBy: string; status: 'pending' | 'approved' | 'rejected' | 'withdrawn'; decidedBy?: string; decidedAt?: number; note?: string; at: number; }
export interface SHEvent { id: string; at: number; type: string; agentId?: string; projectId?: string; taskId?: string; message: string; data?: Record<string, unknown>; }
export interface SHSessionRef { agentId: string; sessionId: string; hidden: boolean; createdAt: number; }

export interface SHSettings {
  enabled: boolean; maxConcurrent: number; maxAttempts: number; taskTimeoutMs: number; maxTasksPerProject: number;
  maxChildDepth: number; autoRetry: boolean; pauseDispatch: boolean;
  /** Standing owner authorization: publication approvals are recorded automatically. */
  autoDeploy: boolean;
  /** Permanent on-site team: 1 coordinator + 2 analysts; others default to home office. */
  minimumTeam: { coordinatorId: string; analystIds: string[] };
}

export interface SHState {
  version: 1; createdAt: number;
  projects: SHProject[]; tasks: SHTask[]; decisions: SHDecision[]; approvals: SHApproval[]; events: SHEvent[];
  sessions: SHSessionRef[]; settings: SHSettings; usage: { tokens: number; cost?: number; updatedAt: number };
  /** Per-agent office/home decision, overriding the catalog default (management is always office). */
  workplaces?: Record<string, 'office' | 'home'>;
  usageByAgent: Record<string, { tokens: number; cost: number; updatedAt: number }>;
}

export const SH_DEFAULT_SETTINGS: SHSettings = {
  enabled: true, maxConcurrent: 2, maxAttempts: 2, taskTimeoutMs: 15 * 60 * 1000, maxTasksPerProject: 500,
  maxChildDepth: 6, autoRetry: true, pauseDispatch: false, autoDeploy: true,
  minimumTeam: { coordinatorId: 'marina', analystIds: ['camila', 'isabela'] },
};

export type SHWaitingRelation = 'child' | 'dependency' | 'approval' | 'review';
export interface SHWaitingTask {
  taskId: string;
  title: string;
  status: SHTaskStatus;
  assigneeId?: string;
  assigneeName?: string;
  relation: SHWaitingRelation;
}
export interface SHBlockingTask {
  taskId: string;
  title: string;
  status: SHTaskStatus;
  waitingAgentId: string;
  waitingAgentName: string;
  relation: 'parent' | 'dependency';
  parentTaskId?: string;
  parentTitle?: string;
}

export interface SHAgentStatus {
  agentId: string;
  state: SHAgentState;
  currentTaskId?: string;
  currentTask?: string;
  officeState?: string;
  workplace?: 'office' | 'home';
  /** Human-readable reason while the task is blocked or waiting. */
  waitingReason?: string;
  /** Other agents' tasks this agent is waiting for. */
  waitingFor?: SHWaitingTask[];
  /** Other agents/tasks currently waiting on this agent's work. */
  blocking?: SHBlockingTask[];
  lastError?: string;
}

export interface SHMetrics {
  running: number; awaiting: number; inferenceQueue: number; avgTaskMs: number; retries: number; providerFailures: number; interruptedSessions: number;
  blockedReasons: { reason: string; count: number }[]; lastActivityAt?: number; tokens: number;
  usageByAgent: Record<string, { tokens: number; cost: number; updatedAt: number }>;
  usageByProject: { projectId: string; name: string; tokens: number }[];
}

export interface SoftwareHouseView {
  state: SHState;
  agentStatuses: SHAgentStatus[];
  metrics?: SHMetrics;
}

export const SH_QUEUE_TOOLS = [
  'get_state', 'get_project', 'create_project', 'update_project', 'create_task', 'update_task', 'complete_task', 'approve_task',
  'request_approval', 'decide_approval', 'record_decision', 'record_test', 'record_artifact', 'get_usage', 'set_workplace',
] as const;
export type SHMcpTool = typeof SH_QUEUE_TOOLS[number];

export const SH_EMPTY_USAGE = { tokens: 0, updatedAt: 0 } as const;

export const shToolName = (tool: SHMcpTool) => `softwarehouse_${tool}`;

export const shCanCreateFor = (creator: string, assignee: string): boolean => {
  if (creator === assignee) return false;
  const agent = shAgent(assignee);
  return Boolean(agent && agent.managerId === creator);
};
export const shCanValidate = (reviewer: string, task: Pick<SHTask, 'assigneeId' | 'createdBy' | 'reviewerId'>): boolean => {
  if (reviewer === task.assigneeId) return false;
  if (task.reviewerId) return reviewer === task.reviewerId;
  const assignee = shAgent(task.assigneeId);
  return reviewer === assignee?.managerId || reviewer === 'alex';
};

/**
 * Compact live snapshot injected into Alex's system prompt on every owner message.
 * The persistent session otherwise tends to repeat an old answer instead of calling
 * softwarehouse_get_state again.
 */
export function alexStateContext(info: { state?: SHState; agentStatuses?: SHAgentStatus[] }, now = Date.now()): string {
  const state = info.state;
  if (!state) return '';
  const open = state.tasks.filter((task) => !['done', 'cancelled'].includes(task.status));
  const recent = state.tasks.filter((task) => ['done', 'cancelled'].includes(task.status))
    .sort((a, b) => (b.completedAt || b.updatedAt) - (a.completedAt || a.updatedAt)).slice(0, 8);
  const pending = state.approvals.filter((approval) => approval.status === 'pending');
  const decided = state.approvals.filter((approval) => approval.status !== 'pending').slice(-6);
  const active = (info.agentStatuses || []).filter((status) => ['working', 'planning', 'reviewing', 'testing', 'meeting'].includes(status.state));
  const tasks = (list: typeof state.tasks) => list.slice(0, 30).map((task) => `- ${task.id}: ${task.title} — ${task.status}; responsável ${shAgent(task.assigneeId)?.name || task.assigneeId}${task.reviewerId ? `; revisor ${shAgent(task.reviewerId)?.name || task.reviewerId}` : ''}${task.lastError ? `; erro: ${task.lastError}` : ''}`).join('\n') || '- nenhuma';
  return [
    `[SNAPSHOT OPERACIONAL — ${new Date(now).toISOString()}]`,
    'Fonte: API atual da AI Software House. Este snapshot é a verdade do estado agora. NÃO reutilize números, revisores ou status de mensagens anteriores. Se precisar de detalhe, chame softwarehouse_get_state nesta resposta; se não conseguir, diga que não consultou.',
    'Ambiente real: o runner OpenCode e os 23 agentes rodam na EC2 do proprietário (host Linux). O diretório /workspace/software-house é real deste host e os agentes executam comandos aqui. NÃO é workspace simulado. O .pem do Mac não é necessário nem acessível. Antes de afirmar que algo não está publicado, verifique hostname, docker ps, DNS e HTTP reais.',
    `Projetos: ${state.projects.map((project) => `${project.name} (${project.status}${project.repo ? `; alvo de deploy: ${project.repo}` : ''}${project.url ? `; URL: ${project.url}` : ''}${project.delivery ? `; entrega: ${project.delivery.summary.slice(0, 240)}; deploy: ${project.delivery.deployStatus}; pendências: ${project.delivery.pending.join('; ') || 'nenhuma'}` : ''})`).join(', ') || 'nenhum'}`,
    `Deploy automático: ${state.settings?.autoDeploy ? 'ATIVADO — o proprietário autorizou publicar após os testes; a aprovação de publicação é registrada automaticamente; não peça nova confirmação e siga até o deploy.' : 'desativado — aplique a aprovação humana normal antes de publicar.'}`,
    `Tarefas abertas (${open.length}):`, tasks(open),
    `Últimas entregas concluídas:`, tasks(recent),
    `Aprovações pendentes (${pending.length}): ${pending.map((approval) => `${approval.id} — ${approval.action} (${approval.status})`).join('; ') || 'nenhuma'}`,
    `Aprovações decididas (recentes): ${decided.map((approval) => `${approval.id} — ${approval.action}: ${approval.status}${approval.decidedBy ? ` por ${approval.decidedBy}` : ''}`).join('; ') || 'nenhuma'}`,
    `Agentes ativos agora (${active.length}): ${active.map((status) => `${shAgent(status.agentId)?.name || status.agentId} (${status.state}${status.workplace === 'home' ? ', home office' : ''})`).join(', ') || 'nenhum'}`,
    'Últimos eventos:',
    state.events.slice(-8).map((event) => `- ${event.type}: ${event.message}`).join('\n') || '- nenhum',
  ].join('\n').slice(0, 7000);
}
