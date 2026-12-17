import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  SH_AGENTS, SH_AGENT_STATE_LABEL, SH_DEFAULT_SETTINGS, SH_DEPARTMENTS, SH_MINIMUM_ANALYST_IDS, SH_MINIMUM_COORDINATOR_IDS, SH_PHASE_LABEL, SH_PRIORITY_LABEL, SH_STATUS_LABEL, SH_TASK_STATUSES,
  shDepartment, shReports, shAgent,
  type SHAgentState, type SHAgentStatus, type SHDecision, type SHEvent, type SHProject, type SHState, type SHTask, type SHTaskStatus,
} from '../../shared/software-house.ts';
import {
  abortSoftwareHouseTask, archiveSoftwareHouseProject, decideSoftwareHouseApproval, deliverSoftwareHouseProject, fetchSoftwareHouse, openAlexChat, retrySoftwareHouseTask, updateSoftwareHouseSettings,
  type SoftwareHouseInfo,
} from '../data/software-house.ts';
import { getWorkbenchInfo, getWorkbenchPermissions, updateWorkbenchPermissions } from '../data/workbench.ts';
import type { WorkPermissionPolicy } from '../../shared/workbench.ts';
import { ChatMarkdown } from './ChatMarkdown.tsx';
import { trapTabKey, useRestoreFocus } from './hooks.ts';
import { IconClose } from './icons.tsx';
import { cx } from './ui.tsx';
import { taskProgress } from './taskProgress.ts';

type Tab = 'overview' | 'tasks' | 'people' | 'activity' | 'approvals' | 'resources';
const TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Visão geral' },
  { id: 'tasks', label: 'Tarefas' },
  { id: 'people', label: 'Agentes' },
  { id: 'activity', label: 'Atividades e decisões' },
  { id: 'approvals', label: 'Aprovações' },
  { id: 'resources', label: 'Recursos e entregas' },
];

const TASK_TONE: Record<SHTaskStatus, string> = {
  backlog: 'border-ink-600 text-ink-300', ready: 'border-brand-400/50 text-brand-200', in_progress: 'border-state-working/50 text-state-working',
  waiting: 'border-state-waiting/50 text-state-waiting', review: 'border-state-unknown/50 text-state-unknown', blocked: 'border-state-error/50 text-state-error',
  done: 'border-state-done/50 text-state-done', cancelled: 'border-ink-700 text-ink-500',
};
const AGENT_TONE: Record<SHAgentState, string> = {
  available: 'border-state-available/40 text-state-available', planning: 'border-brand-400/50 text-brand-300', working: 'border-state-working/50 text-state-working',
  meeting: 'border-state-unknown/50 text-state-unknown', waiting: 'border-state-waiting/50 text-state-waiting', reviewing: 'border-state-unknown/50 text-state-unknown',
  testing: 'border-brand-400/50 text-brand-200', blocked: 'border-state-error/50 text-state-error', done: 'border-state-done/50 text-state-done',
};
const PRIORITY_TONE: Record<string, string> = { urgent: 'text-state-error', high: 'text-state-waiting', normal: 'text-ink-300', low: 'text-ink-500' };
const number = (value: number) => new Intl.NumberFormat('pt-BR').format(value);
const when = (ts: number) => new Date(ts).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const shortId = (id: string) => id.split('_').slice(-1)[0]?.slice(0, 8) || id;
const isOpen = (task: SHTask) => !['done', 'cancelled'].includes(task.status);

function Pill({ tone, children }: { tone: string; children: React.ReactNode }) {
  return <span className={cx('inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 font-mono text-[10px] leading-none uppercase tracking-wide', tone)}>{children}</span>;
}
function AgentPill({ status }: { status?: SHAgentStatus }) {
  const state = status?.state || 'available';
  return <Pill tone={AGENT_TONE[state]}>{SH_AGENT_STATE_LABEL[state]}</Pill>;
}
function TaskPill({ status }: { status: SHTaskStatus }) {
  return <Pill tone={TASK_TONE[status]}>{SH_STATUS_LABEL[status]}</Pill>;
}
function Stat({ label, value, hint, tone }: { label: string; value: string | number; hint?: string; tone?: string }) {
  return <div className="rounded-lg border border-ink-700 bg-ink-950/60 p-3">
    <div className="text-[11px] text-ink-400">{label}</div>
    <div className={cx('mt-1 text-2xl font-semibold tabular-nums', tone || 'text-ink-100')}>{value}</div>
    {hint && <div className="mt-1 text-[11px] text-ink-400">{hint}</div>}
  </div>;
}

/** Owner-facing AI Software House dashboard: organization, projects, tasks, approvals, decisions and usage. */
export function SoftwareHousePanel({ onClose, onOpenChat }: { onClose: () => void; onOpenChat: (sessionId: string) => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const [info, setInfo] = useState<SoftwareHouseInfo | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('overview');
  const [busy, setBusy] = useState('');
  const [permissionPolicy, setPermissionPolicy] = useState<WorkPermissionPolicy | null>(null);
  const [selectedTask, setSelectedTask] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  useRestoreFocus(true);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const [value, permissions] = await Promise.all([fetchSoftwareHouse(signal), getWorkbenchPermissions()]);
      if (!signal?.aborted) { setInfo(value); setPermissionPolicy(permissions.permissions); setError(''); }
    } catch (caught) {
      if (!signal?.aborted) setError((caught as Error).message || 'Não foi possível consultar a Software House.');
    }
  }, []);

  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
    const controller = new AbortController();
    let pending = false;
    const tick = async () => {
      if (pending) return; pending = true;
      try { await load(controller.signal); } finally { pending = false; }
    };
    void tick();
    const timer = setInterval(() => { void tick(); }, 3000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [load]);

  const state: SHState | undefined = info?.state;
  const statusMap = useMemo(() => new Map((info?.agentStatuses || []).map((status) => [status.agentId, status])), [info?.agentStatuses]);
  const tasks = state?.tasks || [];
  const projects = state?.projects || [];
  const approvals = state?.approvals || [];
  const decisions = state?.decisions || [];
  const events = state?.events || [];
  const pendingApprovals = approvals.filter((approval) => approval.status === 'pending');
  const activeProjects = projects.filter((project) => ['active', 'paused'].includes(project.status));
  const visibleProjects = projects.filter((project) => project.status !== 'archived');
  const archivedProjectIds = new Set(projects.filter((project) => project.status === 'archived').map((project) => project.id));
  const visibleTasks = showArchived ? tasks : tasks.filter((task) => !archivedProjectIds.has(task.projectId));
  const openTasks = visibleTasks.filter(isOpen);
  const allClosed = visibleTasks.length > 0 && openTasks.length === 0;
  const doneTasksCount = visibleTasks.filter((task) => task.status === 'done').length;
  const cancelledTasksCount = visibleTasks.filter((task) => task.status === 'cancelled').length;
  const completedProjects = projects.filter((project) => project.status === 'completed');
  const blocked = visibleTasks.filter((task) => task.status === 'blocked');
  const working = (info?.agentStatuses || []).filter((status) => ['working', 'planning', 'reviewing', 'testing', 'meeting'].includes(status.state)).length;
  const available = (info?.agentStatuses || []).filter((status) => status.state === 'available').length;
  const officeAgents = (info?.agentStatuses || []).filter((status) => status.workplace === 'office');
  const selected = selectedTask ? tasks.find((task) => task.id === selectedTask) : undefined;
  const metrics = info?.metrics;

  const run = async (label: string, action: () => Promise<unknown>) => {
    setBusy(label); setError('');
    try { await action(); await load(); }
    catch (caught) { setError((caught as Error).message || 'Não foi possível concluir a operação.'); }
    finally { setBusy(''); }
  };
  const openAlex = async () => {
    setBusy('alex'); setError('');
    try { const session = await openAlexChat(); onOpenChat(session.id); }
    catch (caught) { setError((caught as Error).message || 'Não foi possível abrir o chat com Alex.'); }
    finally { setBusy(''); }
  };

  const tree = (agentId: string, depth = 0): React.ReactNode => {
    const agent = shAgent(agentId);
    if (!agent) return null;
    const department = shDepartment(agent.department);
    const status = statusMap.get(agent.id);
    const reports = shReports(agent.id);
    return <li key={agent.id}>
      <div className="flex min-w-0 items-center gap-2 rounded-md border border-ink-700 bg-ink-900/70 px-2.5 py-2" style={{ borderLeftColor: department?.color, borderLeftWidth: 3 }}>
        <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: department?.color }} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2"><strong className="text-sm text-ink-100">{agent.name}</strong><span className="truncate text-xs text-ink-300">{agent.role}</span>{status?.workplace === 'home' && <span className="rounded border border-ink-600 px-1 py-0.5 font-mono text-[9px] uppercase tracking-wide text-ink-400">Home office</span>}</div>
          <div className="mt-0.5 truncate text-[11px] text-ink-400">{department?.short}{status?.currentTask ? ` · ${status.currentTask}` : ' · sem tarefa ativa'}</div>
        </div>
        <AgentPill status={status} />
      </div>
      {reports.length > 0 && <ul className="mt-1.5 ml-4 space-y-1.5 border-l border-ink-700 pl-3">{reports.map((child) => tree(child.id, depth + 1))}</ul>}
    </li>;
  };

  const departmentProgress = SH_DEPARTMENTS.map((department) => {
    const members = new Set(SH_AGENTS.filter((agent) => agent.department === department.id).map((agent) => agent.id));
    const list = tasks.filter((task) => members.has(task.assigneeId));
    const done = list.filter((task) => task.status === 'done').length;
    return { department, total: list.length, done, open: list.length - done };
  }).filter((item) => item.total > 0);

  const recentResults = tasks.filter((task) => task.result).sort((a, b) => (b.reviewedAt || b.updatedAt) - (a.reviewedAt || a.updatedAt)).slice(0, 8);

  const renderProject = (project: SHProject) => {
    const list = tasks.filter((task) => task.projectId === project.id);
    const done = list.filter((task) => task.status === 'done').length;
    return <div key={project.id} className="rounded-lg border border-ink-700 bg-ink-950/50 p-3">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1"><div className="truncate font-medium text-ink-100">{project.title}</div><div className="mt-0.5 font-mono text-[11px] text-ink-400">{project.name}</div></div>
        <Pill tone={project.status === 'completed' ? TASK_TONE.done : project.status === 'paused' ? TASK_TONE.waiting : 'border-brand-400/50 text-brand-200'}>{project.status}</Pill>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-400"><span>{done}/{list.length} tarefas concluídas</span><span>prioridade {SH_PRIORITY_LABEL[project.priority]}</span>{project.url && <a href={project.url} target="_blank" rel="noreferrer" className="text-brand-300 underline">{project.url}</a>}</div>
      <div className="mt-1 truncate font-mono text-[10px] text-ink-500" title={project.path}>{project.path}</div>
    </div>;
  };

  const projectDetails = (project: SHProject) => <div key={project.id} className="rounded-lg border border-ink-700 bg-ink-950/50 p-3 text-xs">
    <div className="flex flex-wrap items-center gap-2"><strong className="text-sm text-ink-100">{project.title}</strong><span className="font-mono text-[11px] text-ink-400">{project.path}</span></div>
    {project.url && <div className="mt-2"><a href={project.url} target="_blank" rel="noreferrer" className="text-brand-300 underline">{project.url}</a></div>}
    {project.repo && <div className="mt-1 text-ink-300">Repositório: <span className="font-mono">{project.repo}</span></div>}
    {!!project.deliverables?.length && <div className="mt-2 uppercase tracking-wide text-ink-500">Entregáveis</div>}
    {project.deliverables?.map((item) => <div key={item} className="mt-0.5 break-all text-ink-300">{item}</div>)}
    <div className="mt-2 grid gap-1 text-ink-300 sm:grid-cols-2">
      {!!project.containers?.length && <div>Containers: <span className="font-mono">{project.containers.join(', ')}</span></div>}
      {!!project.ports?.length && <div>Portas: <span className="font-mono">{project.ports.join(', ')}</span></div>}
      {project.start && <div>Iniciar: <code className="text-brand-300">{project.start}</code></div>}
      {project.stop && <div>Parar: <code className="text-brand-300">{project.stop}</code></div>}
      {project.restart && <div>Reiniciar: <code className="text-brand-300">{project.restart}</code></div>}
    </div>
    {project.notes && <p className="mt-2 whitespace-pre-wrap text-ink-400">{project.notes}</p>}
    {(project.status === 'active' || project.status === 'paused') && <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-ink-700 bg-ink-900/40 p-2"><span className="text-[11px] text-ink-400">Encerrar agora, cancelar tarefas abertas e registrar a entrega?</span><button type="button" disabled={!!busy} onClick={() => { if (window.confirm('Concluir a entrega agora? As tarefas abertas serão canceladas e o QA pendente ficará registrado.')) { void run('deliver', async () => { await deliverSoftwareHouseProject(project.id); }); } }} className="shrink-0 rounded-lg border border-state-done/60 px-3 py-1.5 text-[11px] text-state-done disabled:opacity-40">{busy === 'deliver' ? 'Concluindo…' : 'Concluir entrega'}</button></div>}
    {project.status === 'completed' && <div className="mt-3"><button type="button" disabled={!!busy} onClick={() => { if (window.confirm('Arquivar o projeto? A entrega e o site publicado são preservados.')) { void run('archive', async () => { await archiveSoftwareHouseProject(project.id); }); } }} className="rounded-lg border border-ink-600 px-3 py-1.5 text-[11px] text-ink-300 disabled:opacity-40">{busy === 'archive' ? 'Arquivando…' : 'Arquivar projeto'}</button></div>}
    {project.delivery && <div className="mt-3 rounded-lg border border-state-done/30 bg-state-done/5 p-2">
      <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-state-done">Entrega registrada</strong><span className="font-mono text-[10px] text-ink-500">{when(project.delivery.at)}</span></div>
      <p className="mt-1 whitespace-pre-wrap text-ink-300">{project.delivery.summary}</p>
      <div className="mt-1 text-ink-400">Agentes: {project.delivery.agents.join(', ') || '—'} · Deploy: {project.delivery.deployStatus} · Testes: {project.delivery.tests.length} · Pendências: {project.delivery.pending.length ? project.delivery.pending.join('; ') : 'nenhuma'}</div>
      <div className="mt-1 break-all font-mono text-[10px] text-ink-500">{project.delivery.path}{project.delivery.repo ? ` · ${project.delivery.repo}` : ''}{project.delivery.url ? ` · ${project.delivery.url}` : ''}</div>
    </div>}
  </div>;

  const renderTaskCard = (task: SHTask) => {
    const assignee = shAgent(task.assigneeId);
    const children = tasks.filter((item) => item.parentId === task.id);
    const progress = taskProgress(task, tasks);
    return <button key={task.id} type="button" onClick={() => setSelectedTask(task.id)} className="w-full rounded-lg border border-ink-700 bg-ink-950/60 p-2.5 text-left transition-colors hover:border-brand-400/50">
      <div className="flex items-start justify-between gap-2"><span className="text-[10px] font-mono text-ink-500">{shortId(task.id)}</span><span className={cx('text-[10px] font-mono uppercase', PRIORITY_TONE[task.priority])}>{SH_PRIORITY_LABEL[task.priority]}</span></div>
      <div className="mt-1 text-sm font-medium leading-snug text-ink-100">{task.title}</div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-400"><span>{assignee?.name || task.assigneeId}</span><span>·</span><span>{SH_PHASE_LABEL[task.phase]}</span>{children.length > 0 && <><span>·</span><span>{children.filter((item) => item.status === 'done').length}/{children.length} filhas</span></>}</div>
      <div className="mt-2 flex items-center gap-2" title={`${progress.done}/${progress.total} concluída(s)`}>
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-ink-800"><div className={cx('h-full rounded-full', progress.percent === 100 ? 'bg-state-done' : 'bg-brand')} style={{ width: `${progress.percent}%` }} /></div>
        <span className="w-8 text-right font-mono text-[10px] text-ink-400">{progress.percent}%</span>
      </div>
      {task.blockedReason && <div className="mt-1.5 line-clamp-2 text-[11px] text-state-waiting">{task.blockedReason}</div>}
      {task.evidence && <div className="mt-1.5 text-[10px] text-ink-500">{task.evidence.tests?.length ? `${task.evidence.tests.length} teste(s)` : ''}{task.evidence.files?.length ? ` · ${task.evidence.files.length} arquivo(s)` : ''}</div>}
    </button>;
  };

  const renderTaskDetail = (task: SHTask) => {
    const assignee = shAgent(task.assigneeId);
    const creator = shAgent(task.createdBy);
    const reviewer = shAgent(task.reviewerId || assignee?.managerId || undefined);
    const children = tasks.filter((item) => item.parentId === task.id);
    const deps = task.dependencies.map((id) => tasks.find((item) => item.id === id)).filter(Boolean) as SHTask[];
    const approval = approvals.find((item) => item.id === task.approvalId);
    const canAbort = ['in_progress', 'waiting'].includes(task.status);
    const canRetry = task.status === 'blocked';
    return <div className="flex max-h-[88dvh] w-full max-w-3xl flex-col rounded-xl border border-ink-600 bg-ink-900 shadow-2xl" onClick={(event) => event.stopPropagation()}>
      <header className="flex items-start gap-3 border-b border-ink-700 p-4">
        <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs text-ink-400">{task.id}</span><TaskPill status={task.status} /></div><h3 className="mt-1 text-lg font-semibold text-ink-100">{task.title}</h3><p className="mt-1 text-xs text-ink-400">{SH_PHASE_LABEL[task.phase]} · {SH_PRIORITY_LABEL[task.priority]} · criada em {when(task.createdAt)}</p></div>
        <button type="button" onClick={() => setSelectedTask(null)} aria-label="Fechar tarefa" className="rounded p-1.5 text-ink-400 hover:bg-ink-800 hover:text-ink-100"><IconClose size={16} /></button>
      </header>
      <div className="space-y-4 overflow-y-auto p-4 text-sm">
        <div className="grid gap-2 text-xs sm:grid-cols-2">
          <div><span className="text-ink-500">Responsável: </span><strong className="text-ink-200">{assignee ? `${assignee.name} — ${assignee.role}` : task.assigneeId}</strong></div>
          <div><span className="text-ink-500">Gestor validador: </span><strong className="text-ink-200">{reviewer ? reviewer.name : '—'}</strong></div>
          <div><span className="text-ink-500">Criada por: </span><span className="text-ink-300">{creator?.name || task.createdBy}</span></div>
          <div><span className="text-ink-500">Tentativas: </span><span className="text-ink-300">{task.attempt}/{task.maxAttempts}</span></div>
          {task.parentId && <div><span className="text-ink-500">Tarefa-mãe: </span><span className="font-mono text-ink-300">{task.parentId}</span></div>}
          {task.requiresApproval && <div><span className="text-ink-500">Aprovação: </span><span className={approval?.status === 'approved' ? 'text-state-done' : approval?.status === 'rejected' ? 'text-state-error' : 'text-state-waiting'}>{approval?.status || 'pendente'}</span></div>}
        </div>
        <div><div className="mb-1 text-xs uppercase tracking-wide text-ink-500">Descrição</div><div className="rounded-lg border border-ink-800 bg-ink-950/50 p-3 text-ink-200">{task.description ? <ChatMarkdown text={task.description} /> : <span className="text-ink-400">Sem descrição.</span>}</div></div>
        {!!task.acceptance.length && <div><div className="mb-1 text-xs uppercase tracking-wide text-ink-500">Critérios de aceite</div><ul className="list-disc space-y-1 pl-5 text-ink-300">{task.acceptance.map((item) => <li key={item}>{item}</li>)}</ul></div>}
        {deps.length > 0 && <div><div className="mb-1 text-xs uppercase tracking-wide text-ink-500">Dependências</div><ul className="space-y-1 text-ink-300">{deps.map((dep) => <li key={dep.id} className="flex flex-wrap items-center gap-2"><TaskPill status={dep.status} /><span>{dep.title}</span><span className="font-mono text-[10px] text-ink-500">{dep.id}</span></li>)}</ul></div>}
        {children.length > 0 && <div><div className="mb-1 text-xs uppercase tracking-wide text-ink-500">Tarefas-filhas</div><ul className="space-y-1 text-ink-300">{children.map((child) => <li key={child.id} className="flex flex-wrap items-center gap-2"><TaskPill status={child.status} /><span>{child.title}</span><span className="font-mono text-[10px] text-ink-500">{child.id}</span></li>)}</ul></div>}
        {task.blockedReason && <div className="rounded-lg border border-state-waiting/40 bg-state-waiting/5 p-3 text-state-waiting">{task.blockedReason}</div>}
        {task.lastError && <div className="rounded-lg border border-state-error/40 bg-state-error/5 p-3 text-state-error">{task.lastError}</div>}
        {task.result && <div><div className="mb-1 text-xs uppercase tracking-wide text-ink-500">Resumo do responsável</div><div className="rounded-lg border border-ink-800 bg-ink-950/50 p-3 text-ink-200"><ChatMarkdown text={task.result} /></div></div>}
        {task.reviewNote && <div><div className="mb-1 text-xs uppercase tracking-wide text-ink-500">Revisão do gestor</div><p className="rounded-lg border border-ink-800 bg-ink-950/50 p-3 text-ink-300">{task.reviewNote}</p></div>}
        {task.evidence && <>
          {!!task.evidence.files?.length && <div><div className="mb-1 text-xs uppercase tracking-wide text-ink-500">Arquivos</div>{task.evidence.files.map((item) => <div key={item} className="font-mono text-xs text-ink-300">{item}</div>)}</div>}
          {!!task.evidence.commands?.length && <div><div className="mb-1 text-xs uppercase tracking-wide text-ink-500">Comandos</div>{task.evidence.commands.map((item) => <code key={item} className="block break-all text-xs text-brand-200">{item}</code>)}</div>}
          {!!task.evidence.tests?.length && <div><div className="mb-1 text-xs uppercase tracking-wide text-ink-500">Testes</div>{task.evidence.tests.map((test, index) => <div key={index} className="rounded border border-ink-800 p-2 text-xs"><span className={test.result === 'passed' ? 'text-state-done' : test.result === 'failed' ? 'text-state-error' : 'text-state-waiting'}>{test.result}</span><span className="ml-2 text-ink-300">{test.summary}</span>{test.command && <div className="mt-1 font-mono text-ink-500">{test.command}</div>}</div>)}</div>}
          {!!task.evidence.urls?.length && <div><div className="mb-1 text-xs uppercase tracking-wide text-ink-500">URLs</div>{task.evidence.urls.map((item) => <a key={item} href={item} target="_blank" rel="noreferrer" className="block break-all text-xs text-brand-300 underline">{item}</a>)}</div>}
          {task.evidence.notes && <div><div className="mb-1 text-xs uppercase tracking-wide text-ink-500">Notas</div><p className="whitespace-pre-wrap text-ink-300">{task.evidence.notes}</p></div>}
        </>}
      </div>
      <footer className="flex items-center justify-between gap-2 border-t border-ink-700 p-3">
        <span className="text-xs text-ink-500">A validação é feita pelo gestor no quadro.</span>
        {canRetry && <button type="button" disabled={!!busy} onClick={() => { void run('retry', async () => { await retrySoftwareHouseTask(task.id); }); }} className="rounded-lg border border-state-done/60 px-3 py-2 text-xs text-state-done disabled:opacity-40">{busy === 'retry' ? 'Retomando…' : 'Retomar tarefa'}</button>}
        {canAbort && <button type="button" disabled={!!busy} onClick={() => { void run('abort', async () => { await abortSoftwareHouseTask(task.id); setSelectedTask(null); }); }} className="rounded-lg border border-state-error/60 px-3 py-2 text-xs text-state-error disabled:opacity-40">{busy === 'abort' ? 'Interrompendo…' : 'Interromper tarefa'}</button>}
      </footer>
    </div>;
  };

  return <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-2 sm:p-4" onClick={onClose}>
    <div ref={panel} role="dialog" aria-modal="true" aria-labelledby="software-house-title" tabIndex={-1} data-testid="software-house-panel"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          if (selectedTask) setSelectedTask(null); else onClose();
        } else trapTabKey(event, panel.current);
      }}
      className="relative flex h-[96dvh] w-full max-w-[1500px] flex-col overflow-hidden rounded-xl border border-ink-600 bg-ink-900 shadow-2xl outline-none">
      <header className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-b border-ink-700 p-4">
        <div className="min-w-0">
          <h2 id="software-house-title" className="text-lg font-semibold text-ink-100">AI Software House</h2>
          <p className="mt-1 text-xs text-ink-300">23 agentes · 6 departamentos · OpenCode + NVIDIA · operação real, sem simulação</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => { void openAlex(); }} disabled={!!busy || !info?.enabled} className="rounded-lg border border-brand-400/60 bg-brand-400/10 px-3 py-2 text-xs font-semibold text-brand-200 disabled:opacity-40">{busy === 'alex' ? 'Abrindo…' : 'Chat com Alex'}</button>
          <button type="button" onClick={onClose} aria-label="Fechar Software House" className="rounded-lg border border-ink-600 px-3 py-2 text-xs text-ink-300 hover:text-ink-100">Fechar</button>
        </div>
      </header>
      {error && <p role="alert" className="shrink-0 border-b border-state-error/30 bg-state-error/10 px-4 py-2 text-sm text-state-error">{error}</p>}
      {!info && !error && <div className="p-8 text-center text-sm text-ink-400">Carregando a operação da Software House…</div>}
      {info && !info.enabled && <div className="p-8 text-center text-sm text-ink-400">A Software House não está habilitada nesta instância.</div>}
      {info?.enabled && state && <>
        <nav role="tablist" aria-label="Seções da Software House" className="flex shrink-0 gap-1 overflow-x-auto border-b border-ink-700 px-3 pt-2">
          {TABS.map((item) => <button key={item.id} role="tab" aria-selected={tab === item.id} onClick={() => setTab(item.id)} className={cx('shrink-0 rounded-t-md border-b-2 px-3 py-2 text-xs', tab === item.id ? 'border-brand-400 text-brand-200' : 'border-transparent text-ink-400 hover:text-ink-200')}>
            {item.label}{item.id === 'tasks' && <span className="ml-1 text-[10px] text-ink-500">{openTasks.length}</span>}{item.id === 'approvals' && pendingApprovals.length > 0 && <span className="ml-1 rounded bg-state-waiting px-1 text-[10px] text-ink-950">{pendingApprovals.length}</span>}
          </button>)}
        </nav>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {tab === 'overview' && <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
              <Stat label="Projetos ativos" value={activeProjects.length} hint={`${projects.length} no total`} />
              <Stat label="Tarefas abertas" value={openTasks.length} hint={`${visibleTasks.filter((task) => task.status === 'done').length} concluídas`} />
              <Stat label="Agentes ativos" value={working} hint={`${available} disponíveis`} tone="text-state-working" />
              <Stat label="Bloqueios" value={blocked.length} hint={blocked.length ? 'exigem atenção' : 'nenhum'} tone={blocked.length ? 'text-state-error' : undefined} />
              <Stat label="Aprovações" value={pendingApprovals.length} hint="decisões do proprietário" tone={pendingApprovals.length ? 'text-state-waiting' : undefined} />
              <Stat label="Tokens" value={number(state.usage.tokens)} hint={state.usage.cost ? `US$ ${state.usage.cost.toFixed(2)}` : 'consumo da NVIDIA'} />
            </div>
            <section className="rounded-xl border border-ink-700 bg-ink-950/35 p-3">
              <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-semibold text-ink-100">Monitoramento operacional</h3><span className="text-[11px] text-ink-500">dados reais do WebSocket/orquestração</span></div>
              <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
                <Stat label="Fila de inferência" value={metrics?.inferenceQueue ?? 0} hint={`${metrics?.running ?? 0} em execução · ${metrics?.awaiting ?? 0} aguardando`} />
                <Stat label="Tempo médio" value={`${Math.round((metrics?.avgTaskMs ?? 0) / 1000)}s`} hint="tarefas concluídas" />
                <Stat label="Retries" value={metrics?.retries ?? 0} hint="tentativas repetidas" />
                <Stat label="Falhas do provedor" value={metrics?.providerFailures ?? 0} hint="NVIDIA/OpenCode" tone={(metrics?.providerFailures ?? 0) ? 'text-state-error' : undefined} />
                <Stat label="Sessões interrompidas" value={metrics?.interruptedSessions ?? 0} hint="retomadas por checkpoint" />
                <Stat label="Última atividade" value={metrics?.lastActivityAt ? when(metrics.lastActivityAt) : '—'} hint="orquestração" />
              </div>
              {!!metrics?.blockedReasons.length && <div className="mt-2 flex flex-wrap gap-1.5">{metrics.blockedReasons.map((item) => <span key={item.reason} className="rounded border border-state-waiting/30 px-1.5 py-0.5 text-[10px] text-state-waiting">{item.reason} ({item.count})</span>)}</div>}
            </section>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
              <section className="rounded-xl border border-ink-700 bg-ink-950/35 p-3">
                <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-semibold text-ink-100">Organograma</h3><span className="text-[11px] text-ink-500">gestor → subordinados diretos</span></div>
                <ul className="space-y-1.5">{tree('alex')}</ul>
              </section>
              <div className="space-y-4">
                <section className="rounded-xl border border-ink-700 bg-ink-950/35 p-3">
                  <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-semibold text-ink-100">Projetos ativos</h3><button type="button" onClick={() => setTab('resources')} className="text-[11px] text-brand-300">entregas</button></div>
                  {activeProjects.length ? <div className="space-y-2">{activeProjects.map(renderProject)}</div> : <p className="text-sm text-ink-400">Nenhum projeto ativo. Peça a Alex para iniciar um projeto.</p>}
                </section>
                <section className="rounded-xl border border-ink-700 bg-ink-950/35 p-3">
                  <h3 className="mb-2 text-sm font-semibold text-ink-100">Progresso por departamento</h3>
                  {departmentProgress.length ? <div className="space-y-2">{departmentProgress.map(({ department, total, done }) => <div key={department.id}>
                    <div className="flex items-center justify-between text-[11px]"><span style={{ color: department.color }}>{department.short}</span><span className="text-ink-500">{done}/{total}</span></div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded bg-ink-800"><div className="h-full rounded" style={{ width: `${total ? (done / total) * 100 : 0}%`, backgroundColor: department.color }} /></div>
                  </div>)}</div> : <p className="text-xs text-ink-400">Ainda sem tarefas registradas.</p>}
                </section>
                <section className="rounded-xl border border-ink-700 bg-ink-950/35 p-3">
                  <h3 className="mb-2 text-sm font-semibold text-ink-100">Erros e bloqueios</h3>
                  {blocked.length || events.some((event) => /error|blocked|timeout|failed|rejected/i.test(event.type)) ? <div className="space-y-2 text-xs">
                    {blocked.slice(0, 6).map((task) => <button type="button" key={task.id} onClick={() => setSelectedTask(task.id)} className="block w-full rounded border border-state-error/30 bg-state-error/5 p-2 text-left"><span className="font-medium text-state-error">{task.title}</span><span className="mt-0.5 block text-ink-400">{task.blockedReason || 'Bloqueada'}</span></button>)}
                    {events.filter((event) => /error|failed|timeout|rejected/i.test(event.type)).slice(0, 5).map((event) => <div key={event.id} className="text-ink-400"><span className="font-mono text-[10px] text-state-error">{event.type}</span> · {event.message}</div>)}
                  </div> : <p className="text-xs text-ink-400">Nenhum bloqueio ou erro registrado.</p>}
                </section>
              </div>
            </div>
          </div>}

          {tab === 'tasks' && <div>
            <label className="mb-3 flex w-fit items-center gap-2 text-xs text-ink-400"><input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} /> Mostrar tarefas de projetos arquivados</label>
            {allClosed && <section className="mb-3 rounded-xl border border-state-done/40 bg-state-done/5 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm text-state-done">Projeto concluído — nenhuma tarefa pendente</strong><span className="font-mono text-[10px] text-ink-400">0 abertas</span></div>
              <p className="mt-1 text-xs text-ink-300">{doneTasksCount} concluída(s) · {cancelledTasksCount} encerrada(s)/cancelada(s) na entrega · 0 pendente(s) aberta(s). {completedProjects.length ? `Projetos concluídos: ${completedProjects.map((project) => project.title).join(', ')}.` : ''}</p>
            </section>}
            {visibleTasks.length === 0 ? <p className="rounded-lg border border-dashed border-ink-700 p-8 text-center text-sm text-ink-400">Nenhuma tarefa ativa. O Alex pode transformar uma solicitação em projeto e backlog.</p> : <div className="grid min-w-[1150px] grid-cols-7 gap-3">
              {SH_TASK_STATUSES.filter((status) => status !== 'cancelled').map((status) => {
                const list = visibleTasks.filter((task) => task.status === status);
                return <section key={status} className="min-h-40 rounded-xl border border-ink-700 bg-ink-950/35 p-2">
                  <header className="mb-2 flex items-center justify-between"><TaskPill status={status} /><span className="font-mono text-[10px] text-ink-500">{list.length}</span></header>
                  <div className="space-y-2">{list.map(renderTaskCard)}</div>
                </section>;
              })}
            </div>}
          </div>}

          {tab === 'people' && <div className="space-y-3">
            <p className="rounded-lg border border-ink-700 bg-ink-950/40 px-3 py-2 text-xs text-ink-300"><strong className="text-ink-100">{(info?.agentStatuses || []).filter((status) => status.workplace === 'home').length} em home office</strong> · {(info?.agentStatuses || []).filter((status) => status.workplace === 'office').length} no escritório. A gestão permanece no escritório; os demais decidem via ferramenta. O 3D mostra o escritório e um painel Home Office.</p>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {SH_AGENTS.map((agent) => {
              const status = statusMap.get(agent.id); const department = shDepartment(agent.department);
              return <article key={agent.id} className="rounded-xl border border-ink-700 bg-ink-950/40 p-3" style={{ borderTopColor: department?.color, borderTopWidth: 2 }}>
                <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-baseline gap-2"><strong className="text-sm text-ink-100">{agent.name}</strong><span className="text-xs text-ink-300">{agent.role}</span>{status?.workplace === 'home' && <span className="rounded border border-ink-600 px-1 py-0.5 font-mono text-[9px] uppercase tracking-wide text-ink-400">Home office</span>}</div><div className="mt-0.5 text-[11px] text-ink-500">{department?.title} · gestor {shAgent(agent.managerId || undefined)?.name || 'CEO'}</div></div><AgentPill status={status} /></div>
                <div className="mt-2 text-xs text-ink-300">{status?.currentTask ? `Tarefa atual: ${status.currentTask}` : 'Sem tarefa ativa.'}</div>
                <div className="mt-2 flex flex-wrap gap-1">{agent.skills.slice(0, 3).map((skill) => <span key={skill} className="rounded border border-ink-700 px-1.5 py-0.5 text-[10px] text-ink-400">{skill}</span>)}</div>
                <p className="mt-2 line-clamp-2 text-[11px] text-ink-500">{agent.limits[0]}</p>
              </article>;
            })}
            </div>
          </div>}

          {tab === 'activity' && <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <section><h3 className="mb-2 text-sm font-semibold text-ink-100">Log de execução e atividades</h3>
              <div className="space-y-2">{events.slice().reverse().slice(0, 160).map((event) => <EventRow key={event.id} event={event} />)}{events.length === 0 && <p className="text-sm text-ink-400">Nenhuma atividade registrada.</p>}</div>
            </section>
            <div className="space-y-4">
              <section><h3 className="mb-2 text-sm font-semibold text-ink-100">Histórico de decisões</h3>{decisions.length ? <div className="space-y-2">{decisions.slice().reverse().map((decision) => <DecisionRow key={decision.id} decision={decision} />)}</div> : <p className="text-sm text-ink-400">Nenhuma decisão registrada.</p>}</section>
              <section><h3 className="mb-2 text-sm font-semibold text-ink-100">Últimas entregas dos agentes</h3>{recentResults.length ? <div className="space-y-2">{recentResults.map((task) => <button key={task.id} type="button" onClick={() => setSelectedTask(task.id)} className="block w-full rounded-lg border border-ink-700 p-2 text-left"><div className="flex items-center justify-between gap-2 text-xs"><span className="font-medium text-ink-200">{task.title}</span><TaskPill status={task.status} /></div><div className="mt-1 text-[11px] text-ink-400">{shAgent(task.assigneeId)?.name} · {task.result}</div></button>)}</div> : <p className="text-sm text-ink-400">Os resumos aparecerão aqui quando os agentes enviarem tarefas para revisão.</p>}</section>
            </div>
          </div>}

          {tab === 'approvals' && <div className="space-y-4">
            <section><h3 className="mb-2 text-sm font-semibold text-ink-100">Aprovações pendentes</h3>{pendingApprovals.length ? <div className="space-y-2">{pendingApprovals.map((approval) => <div key={approval.id} className="rounded-xl border border-state-waiting/40 bg-state-waiting/5 p-3">
              <div className="flex flex-wrap items-start gap-3"><div className="min-w-0 flex-1"><div className="font-medium text-ink-100">{approval.action}</div><p className="mt-1 text-xs text-ink-300">{approval.reason}</p><div className="mt-1 font-mono text-[10px] text-ink-500">{approval.id} · {shAgent(approval.requestedBy)?.name || approval.requestedBy} · {when(approval.at)}</div></div><div className="flex gap-2">
                <button type="button" disabled={!!busy} onClick={() => { void run('approval', async () => { await decideSoftwareHouseApproval(approval.id, 'approved'); }); }} className="rounded-lg border border-state-done/60 px-3 py-2 text-xs text-state-done disabled:opacity-40">Aprovar</button>
                <button type="button" disabled={!!busy} onClick={() => { void run('approval', async () => { await decideSoftwareHouseApproval(approval.id, 'rejected'); }); }} className="rounded-lg border border-state-error/60 px-3 py-2 text-xs text-state-error disabled:opacity-40">Rejeitar</button>
              </div></div>
            </div>)}</div> : <p className="rounded-lg border border-dashed border-ink-700 p-6 text-sm text-ink-400">Nenhuma aprovação pendente.</p>}</section>
            <section><h3 className="mb-2 text-sm font-semibold text-ink-100">Decisões recentes do proprietário</h3>{approvals.filter((approval) => approval.status !== 'pending').length ? <div className="space-y-1.5 text-xs">{approvals.filter((approval) => approval.status !== 'pending').slice().reverse().map((approval) => <div key={approval.id} className="flex flex-wrap items-center gap-2 rounded border border-ink-700 p-2"><Pill tone={approval.status === 'approved' ? TASK_TONE.done : TASK_TONE.blocked}>{approval.status === 'approved' ? 'Aprovada' : 'Rejeitada'}</Pill><span className="text-ink-300">{approval.action}</span><span className="text-ink-500">{approval.note || ''}</span></div>)}</div> : <p className="text-sm text-ink-400">Nenhuma decisão registrada.</p>}</section>
          </div>}

          {tab === 'resources' && <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
            <div className="space-y-4">
              <section className="rounded-xl border border-ink-700 bg-ink-950/35 p-3"><h3 className="mb-2 text-sm font-semibold text-ink-100">Consumo NVIDIA</h3>
                <div className="grid grid-cols-2 gap-2"><Stat label="Tokens" value={number(state.usage.tokens)} /><Stat label="Custo" value={state.usage.cost ? `US$ ${state.usage.cost.toFixed(2)}` : 'n/d'} /></div>
                <div className="mt-3 space-y-1 text-xs">{Object.entries(state.usageByAgent).filter(([, value]) => value.tokens > 0).sort((a, b) => b[1].tokens - a[1].tokens).slice(0, 23).map(([agentId, value]) => <div key={agentId} className="flex items-center justify-between gap-2"><span className="text-ink-300">{shAgent(agentId)?.name || agentId}</span><span className="font-mono text-[11px] text-ink-500">{number(value.tokens)} tokens{value.cost ? ` · US$ ${value.cost.toFixed(2)}` : ''}</span></div>)}</div>
                {!!metrics?.usageByProject.length && <div className="mt-3 border-t border-ink-700 pt-2"><div className="mb-1 text-[11px] uppercase tracking-wide text-ink-500">Tokens por projeto (atribuição pela tarefa mais recente)</div>{metrics.usageByProject.map((item) => <div key={item.projectId} className="flex items-center justify-between gap-2 text-xs"><span className="text-ink-300">{item.name}</span><span className="font-mono text-[11px] text-ink-500">{number(item.tokens)} tokens</span></div>)}</div>}
                <p className="mt-3 text-[11px] text-ink-500">Custo em USD pode não estar preenchido pelo provedor; tokens são medidos quando a API os reporta.</p>
              </section>
              <section className="rounded-xl border border-ink-700 bg-ink-950/35 p-3">
                <h3 className="mb-2 text-sm font-semibold text-ink-100">Modo Autônomo e permissões persistentes</h3>
                <p className="mb-2 text-[11px] text-ink-500">Quando o Modo Autônomo está ativo, permissões cobertas por autorizações persistentes são respondidas automaticamente. Para os 23 agentes da Software House, o “Acesso total” agora também responde perguntas técnicas automaticamente e cobre permissões sensíveis de deploy/infra; o proprietário pode revogar o acesso total a qualquer momento. Ações de negócio irreversíveis continuam sendo decisão do proprietário.</p>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" disabled={!!busy} onClick={() => { void run('autonomous', async () => { const workbench = await getWorkbenchInfo(true); if (!workbench.token) throw new Error('Workbench indisponível.'); await updateWorkbenchPermissions(workbench.token, { autonomous: !(permissionPolicy?.autonomous === true) }); await load(); }); }} className={cx('rounded-lg border px-3 py-2 text-xs disabled:opacity-40', permissionPolicy?.autonomous ? 'border-state-done/60 text-state-done' : 'border-ink-600 text-ink-200')}>{permissionPolicy?.autonomous ? 'Modo Autônomo: ativo' : 'Modo Autônomo: desativado'}</button>
                  <span className="text-[11px] text-ink-500">{permissionPolicy?.grants.length || 0} autorização(ões) persistente(s)</span>
                </div>
                {permissionPolicy?.grants.length ? (
                  <ul className="mt-2 space-y-1.5">
                    {permissionPolicy.grants.map((grant) => (
                      <li key={grant.id} className="flex flex-wrap items-center gap-2 rounded border border-ink-700 p-2 text-[11px]">
                        <span className="rounded bg-ink-800 px-1.5 py-0.5 font-mono text-[10px] text-brand-200">{grant.scope}</span>
                        <span className="min-w-0 flex-1 text-ink-300">
                          {grant.scope === 'software-house' ? 'Todas as operações autorizadas da Software House' : grant.scope === 'project' ? `Projeto ${grant.project}` : `${grant.permission || ''} ${grant.patterns?.join(' ').slice(0, 120) || ''}`}
                        </span>
                        <button type="button" disabled={!!busy || !permissionPolicy} onClick={() => { void run('revokeGrant', async () => { const workbench = await getWorkbenchInfo(true); if (!workbench.token) throw new Error('Workbench indisponível.'); await updateWorkbenchPermissions(workbench.token, { revoke: grant.id }); await load(); }); }} className="text-state-error underline disabled:opacity-40">Revogar</button>
                      </li>
                    ))}
                  </ul>
                ) : <p className="mt-2 text-[11px] text-ink-500">Nenhuma autorização persistente. Use as opções do cartão de permissão para criar.</p>}
              </section>
              <section className="rounded-xl border border-ink-700 bg-ink-950/35 p-3">
                <h3 className="mb-2 text-sm font-semibold text-ink-100">Equipe mínima permanente (piso) e time de projetos</h3>
                <p className="mb-2 text-[11px] text-ink-500">O piso é 1 coordenador + 2 analistas no escritório. Além dele, cada projeto ativo traz seu coordenador/gestor, pelo menos 2 analistas e os agentes com tarefas abertas; o total varia de 3 a 10 pessoas conforme o trabalho. Os demais ficam em home office e executam normalmente; membros indisponíveis são substituídos automaticamente.</p>
                <div className="space-y-2">
                  {[
                    { label: 'Coordenador', value: (state.settings.minimumTeam || SH_DEFAULT_SETTINGS.minimumTeam).coordinatorId, options: SH_MINIMUM_COORDINATOR_IDS, set: (value: string) => ({ ...(state.settings.minimumTeam || SH_DEFAULT_SETTINGS.minimumTeam), coordinatorId: value }) },
                    ...[0, 1].map((index) => ({ label: `Analista ${index + 1}`, value: (state.settings.minimumTeam || SH_DEFAULT_SETTINGS.minimumTeam).analystIds[index] || '', options: SH_MINIMUM_ANALYST_IDS, set: (value: string) => { const current = [...(state.settings.minimumTeam || SH_DEFAULT_SETTINGS.minimumTeam).analystIds]; current[index] = value; return { ...(state.settings.minimumTeam || SH_DEFAULT_SETTINGS.minimumTeam), analystIds: current }; } })),
                  ].map((field) => (
                    <label key={field.label} className="flex items-center gap-2 text-xs text-ink-400">
                      <span className="w-24 shrink-0">{field.label}</span>
                      <select value={field.value} disabled={!!busy} onChange={(event) => { void run('minimumTeam', async () => { await updateSoftwareHouseSettings({ minimumTeam: field.set(event.target.value) }); }); }} className="min-w-0 flex-1 rounded border border-ink-600 bg-ink-900 px-2 py-1 text-ink-100">
                        {field.options.map((id) => <option key={id} value={id}>{shAgent(id)?.name || id} — {shAgent(id)?.role || id}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-ink-500">No escritório agora ({officeAgents.length}): {officeAgents.map((agent) => shAgent(agent.agentId)?.name || agent.agentId).join(', ') || '—'}. Em home office: {23 - officeAgents.length}.</p>
              </section>
              <section className="rounded-xl border border-ink-700 bg-ink-950/35 p-3"><h3 className="mb-2 text-sm font-semibold text-ink-100">Controle do despacho</h3>
                <div className="flex flex-wrap items-center gap-2"><button type="button" disabled={!!busy} onClick={() => { void run('pause', async () => { await updateSoftwareHouseSettings({ pauseDispatch: !state.settings.pauseDispatch }); }); }} className="rounded-lg border border-ink-600 px-3 py-2 text-xs text-ink-200 disabled:opacity-40">{state.settings.pauseDispatch ? 'Retomar despacho' : 'Pausar despacho'}</button>
                <button type="button" disabled={!!busy} onClick={() => { void run('autoDeploy', async () => { await updateSoftwareHouseSettings({ autoDeploy: !state.settings.autoDeploy }); }); }} className={cx('rounded-lg border px-3 py-2 text-xs disabled:opacity-40', state.settings.autoDeploy ? 'border-state-done/60 text-state-done' : 'border-ink-600 text-ink-200')}>{state.settings.autoDeploy ? 'Deploy automático: ativo' : 'Deploy automático: desativado'}</button>
                  <label className="flex items-center gap-2 text-xs text-ink-400">Concorrência <select value={state.settings.maxConcurrent} disabled={!!busy} onChange={(event) => { void run('concurrency', async () => { await updateSoftwareHouseSettings({ maxConcurrent: Number(event.target.value) }); }); }} className="rounded border border-ink-600 bg-ink-900 px-2 py-1 text-ink-100"><option value={1}>1</option><option value={2}>2</option><option value={3}>3</option><option value={4}>4</option></select></label>
                  <label className="flex items-center gap-2 text-xs text-ink-400">Tentativas <select value={state.settings.maxAttempts} disabled={!!busy} onChange={(event) => { void run('attempts', async () => { await updateSoftwareHouseSettings({ maxAttempts: Number(event.target.value) }); }); }} className="rounded border border-ink-600 bg-ink-900 px-2 py-1 text-ink-100">{[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
                  <label className="flex items-center gap-2 text-xs text-ink-400">Tempo limite <select value={Math.round(state.settings.taskTimeoutMs / 60000)} disabled={!!busy} onChange={(event) => { void run('timeout', async () => { await updateSoftwareHouseSettings({ taskTimeoutMs: Number(event.target.value) * 60_000 }); }); }} className="rounded border border-ink-600 bg-ink-900 px-2 py-1 text-ink-100">{[5, 10, 15, 30, 45, 60].map((value) => <option key={value} value={value}>{value} min</option>)}</select></label>
                </div>
                <p className="mt-2 text-[11px] text-ink-500">{state.settings.pauseDispatch ? 'O despacho está pausado; as sessões atuais continuam até terminar.' : 'O orquestrador despacha tarefas prontas respeitando dependências, aprovações e este limite.'} Tempo limite por tarefa: {Math.round(state.settings.taskTimeoutMs / 60000)} min.</p>
                <p className="mt-1 text-[11px] text-ink-500">Deploy automático: quando ativo, a autorização permanente do proprietário registra automaticamente a aprovação de publicação e a equipe segue até o deploy após os testes. As aprovações ficam na aba Aprovações/auditoria.</p>
              </section>
            </div>
            <section className="rounded-xl border border-ink-700 bg-ink-950/35 p-3"><h3 className="mb-2 text-sm font-semibold text-ink-100">Entregáveis, repositórios e links</h3>{visibleProjects.length ? <div className="space-y-2">{visibleProjects.map(projectDetails)}</div> : <p className="text-sm text-ink-400">Nenhum projeto registrado.</p>}</section>
          </div>}
        </div>
        {selected && <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/70 p-3" onClick={() => setSelectedTask(null)}>{renderTaskDetail(selected)}</div>}
      </>}
    </div>
  </div>;
}

function EventRow({ event }: { event: SHEvent }) {
  return <div className="rounded-lg border border-ink-800 bg-ink-950/40 p-2 text-xs">
    <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-[10px] text-ink-500">{when(event.at)}</span><span className="font-mono text-[10px] text-brand-300">{event.type}</span>{event.agentId && <span className="text-[10px] text-ink-500">{shAgent(event.agentId)?.name || event.agentId}</span>}</div>
    <div className="mt-1 text-ink-300">{event.message}</div>
  </div>;
}
function DecisionRow({ decision }: { decision: SHDecision }) {
  return <div className="rounded-lg border border-ink-800 bg-ink-950/40 p-2 text-xs">
    <div className="font-medium text-ink-200">{decision.title}</div>
    <p className="mt-1 whitespace-pre-wrap text-ink-400">{decision.rationale}</p>
    <div className="mt-1 font-mono text-[10px] text-ink-500">{shAgent(decision.by)?.name || decision.by} · {when(decision.at)}</div>
  </div>;
}
