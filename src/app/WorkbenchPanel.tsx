/**
 * Full conversation workspace for a workbench project.
 *
 * The sidebar is a searchable conversation history. The main column is a wide,
 * real-time OpenCode conversation with Markdown, copy controls and clear run
 * status. An existing conversation can be opened directly with initialSessionId.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import type { WorkbenchInfo, WorkConversation, WorkSession } from '../../shared/workbench.ts';
import { subscribeWorkbenchSession, workbenchRequest } from '../data/workbench.ts';
import { TEAM } from '../../shared/team.ts';
import { SOFTWARE_HOUSE_PROJECT } from '../../shared/software-house.ts';
import { CENTRAL_PROJECT } from '../../shared/team.ts';
import { alexStateContext, fetchSoftwareHouse } from '../data/software-house.ts';
import { useT } from '../i18n/index.ts';
import { useOfficeStore, type ChatMessage } from '../state/store.ts';
import { IconClose, IconPlus, IconSidebar } from './icons.tsx';
import { WorkMessageView } from './WorkMessageView.tsx';
import { WorkPermissionCard } from './WorkPermissionCard.tsx';
import { WorkQuestionCard } from './WorkQuestionCard.tsx';
import { cx } from './ui.tsx';

interface Props {
  onClose: () => void;
  initialSessionId?: string | null;
}

function api<T>(route: string, token?: string, body?: unknown): Promise<T> {
  return workbenchRequest<T>(route, {
    ...(token ? { token } : {}),
    ...(body === undefined ? {} : { body }),
  });
}

const field = 'w-full rounded-lg border border-ink-600 bg-ink-950 px-3 py-2 text-sm text-ink-100 outline-none placeholder:text-ink-400 focus:border-brand-400 disabled:opacity-50';
const button = 'rounded-lg border border-ink-600 px-3 py-2 text-sm text-ink-100 transition-colors hover:bg-ink-700 disabled:opacity-40';

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function dayLabel(ts: number, pt: boolean): string {
  const date = new Date(ts), today = new Date();
  if (sameDay(date, today)) return pt ? 'Hoje' : 'Today';
  const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
  if (sameDay(date, yesterday)) return pt ? 'Ontem' : 'Yesterday';
  return date.toLocaleDateString(pt ? 'pt-BR' : 'en', { day: '2-digit', month: 'short', year: date.getFullYear() !== today.getFullYear() ? 'numeric' : undefined });
}

function sessionDate(ts: number, pt: boolean): string {
  const date = new Date(ts), today = new Date();
  if (sameDay(date, today)) return date.toLocaleTimeString(pt ? 'pt-BR' : 'en', { hour: '2-digit', minute: '2-digit' });
  const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
  if (sameDay(date, yesterday)) return pt ? 'Ontem' : 'Yesterday';
  return date.toLocaleDateString(pt ? 'pt-BR' : 'en', { day: '2-digit', month: 'short' });
}

function DaySeparator({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-1">
      <span className="h-px flex-1 bg-ink-700" />
      <span className="text-[10px] font-medium tracking-wide text-ink-500 uppercase">{children}</span>
      <span className="h-px flex-1 bg-ink-700" />
    </div>
  );
}

export function WorkbenchPanel({ onClose, initialSessionId }: Props) {
  const pt = useOfficeStore((s) => s.settings.locale === 'pt-BR');
  const t = useT();
  const label = (a: string, b: string) => pt ? a : b;
  const projectTitle = (name: string) => name === SOFTWARE_HOUSE_PROJECT ? 'AI Software House' : name;
  const [info, setInfo] = useState<WorkbenchInfo>({ enabled: true });
  const [project, setProject] = useState('');
  const [selected, setSelected] = useState('');
  const [conversation, setConversation] = useState<WorkConversation | null>(null);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [projectDraft, setProjectDraft] = useState('');
  const [draft, setDraft] = useState('');
  const [agent, setAgent] = useState<'build' | 'plan'>('build');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [awaiting, setAwaiting] = useState(false);
  const [sessionQuery, setSessionQuery] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const awaitingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bubbleSignature = useRef('');
  const agents = useOfficeStore((s) => s.agents);

  const clearAwaiting = useCallback(() => {
    if (awaitingTimer.current) { clearTimeout(awaitingTimer.current); awaitingTimer.current = null; }
    setAwaiting(false);
  }, []);
  useEffect(() => () => { if (awaitingTimer.current) clearTimeout(awaitingTimer.current); }, []);

  const loadInfo = useCallback(async () => {
    const value = await api<WorkbenchInfo>('');
    setInfo(value);
    return value;
  }, []);

  useEffect(() => {
    let active = true;
    void api<WorkbenchInfo>('').then((value) => {
      if (!active) return;
      setInfo(value);
      let saved = '';
      try { saved = localStorage.getItem('office-workbench-session') || ''; } catch { /* private mode */ }
      const sorted = [...(value.sessions || [])].filter(s => !s.hidden && (!value.projects?.find(p => p.name === s.project)?.archivedAt || s.id === initialSessionId)).sort((a, b) => b.createdAt - a.createdAt);
      const target = (initialSessionId && sorted.find((s) => s.id === initialSessionId))
        || (saved ? sorted.find((s) => s.id === saved) : undefined)
        || sorted[0];
      setProject(target?.project || value.projects?.find(p => !p.archivedAt)?.name || '');
      setSelected(target?.id || '');
    }).catch((caught) => { if (active) setError((caught as Error).message); });
    return () => { active = false; };
  }, [initialSessionId]);

  useEffect(() => {
    if (selected) { try { localStorage.setItem('office-workbench-session', selected); } catch { /* private mode */ } }
  }, [selected]);

  // Keep an unsent message per conversation so switching screens does not lose it.
  useEffect(() => {
    if (!selected) return;
    try { setDraft(localStorage.getItem('office-workbench-draft:' + selected) || ''); } catch { /* private mode */ }
  }, [selected]);
  useEffect(() => {
    if (!selected) return;
    try {
      if (draft) localStorage.setItem('office-workbench-draft:' + selected, draft);
      else localStorage.removeItem('office-workbench-draft:' + selected);
    } catch { /* private mode */ }
  }, [draft, selected]);

  useEffect(() => {
    if (project && !sidebarOpen) inputRef.current?.focus({ preventScroll: true });
  }, [project, sidebarOpen]);

  // Real conversation loading. SSE wakes this effect for OpenCode deltas and
  // permission changes; polling remains a fallback if the stream cannot connect.
  useEffect(() => {
    if (!selected) { setConversation(null); setLoadingConversation(false); return; }
    let active = true, pending = false, dirty = false;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let streamAbort: AbortController | undefined;
    setConversation(null); setLoadingConversation(true); setError(''); setAtBottom(true);
    const load = async () => {
      if (pending) { dirty = true; return; }
      pending = true;
      try {
        const value = await api<WorkConversation>(`/sessions/${encodeURIComponent(selected)}`);
        if (!active) return;
        setConversation(value); setError(''); setLoadingConversation(false);
      } catch (caught) {
        if (active) { setLoadingConversation(false); setError((caught as Error).message); }
      } finally {
        pending = false;
        if (dirty && active) { dirty = false; void load(); }
      }
    };
    const schedule = () => {
      if (refreshTimer) return;
      refreshTimer = setTimeout(() => { refreshTimer = undefined; if (active) void load(); }, 120);
    };
    const connect = async () => {
      if (!active || !info.token) return;
      streamAbort = new AbortController();
      try {
        await subscribeWorkbenchSession(selected, info.token, schedule, streamAbort.signal);
      } catch (caught) {
        if (!active || (caught as Error).name === 'AbortError') return;
      }
      if (active) reconnectTimer = setTimeout(() => { reconnectTimer = undefined; void connect(); }, 2500);
    };
    void load();
    const pollTimer = setInterval(() => { void load(); }, 4000);
    void connect();
    return () => {
      active = false;
      clearInterval(pollTimer);
      if (refreshTimer) clearTimeout(refreshTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      streamAbort?.abort();
    };
  }, [selected, info.token]);

  const refresh = useCallback(async () => {
    if (!selected) return;
    try {
      const value = await api<WorkConversation>(`/sessions/${encodeURIComponent(selected)}`);
      setConversation(value); setError('');
    } catch (caught) { setError((caught as Error).message); }
  }, [selected]);

  const principal = Object.values(agents).find((agent) => agent.provider === 'opencode' && agent.kind === 'main' && agent.sessionId === selected);

  // Mirror completed assistant replies into the 3D speech bubble, matching the
  // previous side conversation while keeping the live transcript in this panel.
  useEffect(() => {
    if (!principal || !conversation) return;
    const list: ChatMessage[] = conversation.messages.slice(-8).flatMap((message) => {
      if (message.role !== 'assistant') return [];
      const text = message.parts.filter((part) => part.type === 'text' && part.text?.trim()).map((part) => part.text).join('\n').trim();
      if (!text) return [];
      return [{ id: `wb-${message.id}`, role: 'agent' as const, text, ts: 0 }];
    });
    const signature = JSON.stringify(list);
    if (signature !== bubbleSignature.current) {
      bubbleSignature.current = signature;
      useOfficeStore.getState().setChatBubble(principal.key, list);
    }
  }, [principal, conversation]);

  useEffect(() => {
    if (!conversation) return;
    if (conversation.status !== 'idle' || conversation.messages.at(-1)?.role === 'assistant') clearAwaiting();
  }, [conversation, clearAwaiting]);

  useEffect(() => {
    if (!atBottom) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [conversation, atBottom]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [draft]);

  const archived = !!info.projects?.find(p => p.name === project)?.archivedAt;
  useEffect(() => {
    useOfficeStore.getState().setArchivedProjects((info.projects || []).filter(p => p.archivedAt).map(p => p.name));
    if (project) useOfficeStore.getState().setFilters({ project, session: null });
  }, [info.projects, project]);
  async function archiveProject() {
    if (!project || !info.token) return;
    await perform(async () => {
      await api(`/projects/${project}/archive`, info.token, { archived: !archived });
      await loadInfo();
      if (!archived) { setProject(''); setSelected(''); setConversation(null); useOfficeStore.getState().setFilters({ project: null, session: null }); }
    });
  }
  const projectSessions = useMemo(
    () => [...(info.sessions || [])].filter((s) => s.project === project && !s.hidden).sort((a, b) => b.createdAt - a.createdAt),
    [info.sessions, project],
  );
  const sessions = useMemo(() => {
    const query = sessionQuery.trim().toLowerCase();
    return query ? projectSessions.filter((s) => s.title.toLowerCase().includes(query)) : projectSessions;
  }, [projectSessions, sessionQuery]);
  const currentSession = info.sessions?.find((s) => s.id === selected);
  const houseProject = project === SOFTWARE_HOUSE_PROJECT;
  const isExecutive = conversation?.session.employee === true;

  const pendingPermissions = conversation?.permissions ?? [];
  const pendingQuestions = conversation?.questions ?? [];
  const blocked = pendingPermissions.length > 0 || pendingQuestions.length > 0;
  const running = awaiting || (!!conversation?.status && conversation.status !== 'idle');
  const working = running || blocked;
  const retrying = conversation?.status === 'retry' || !!conversation?.runs?.some((run) => run.status === 'retry');
  const fullAccess = conversation?.session.fullAccess === true;
  const hasMessages = (conversation?.messages.length ?? 0) > 0;
  const statusKey = blocked ? 'waiting' : retrying ? 'retry' : running ? 'working' : 'idle';
  const statusLabel = conversation
    ? t(`work.status.${statusKey}`)
    : selected ? label('Carregando…', 'Loading…') : label('Ocioso', 'Idle');
  const statusDot = statusKey === 'working' ? 'bg-state-working' : statusKey === 'waiting' || statusKey === 'retry' ? 'bg-state-waiting' : 'bg-ink-500';
  const projectForm = (
    <form onSubmit={createProject} className="mt-2 space-y-2">
      <input className={field} aria-label={label('Nome do novo projeto', 'New project name')} value={projectDraft} onChange={(event) => setProjectDraft(event.target.value.toLowerCase())} placeholder="meu-projeto" maxLength={48} pattern="[a-z0-9][a-z0-9_-]*" required />
      <button className={button + ' w-full'} disabled={sending || !info.token}>{label('Criar projeto', 'Create project')}</button>
    </form>
  );

  async function perform(action: () => Promise<void>) {
    setError(''); setSending(true);
    try { await action(); } catch (caught) { setError((caught as Error).message); } finally { setSending(false); }
  }

  function createProject(event: FormEvent) {
    event.preventDefault();
    const name = projectDraft.trim();
    if (!name) return;
    void perform(async () => {
      await api('/projects', info.token, { name });
      await loadInfo(); setProject(name); setSelected(''); setConversation(null); setProjectDraft(''); setSessionQuery(''); setSidebarOpen(false); inputRef.current?.focus();
    });
  }

  async function createSession(): Promise<WorkSession> {
    const session = await api<WorkSession>(`/projects/${project}/sessions`, info.token, {});
    await loadInfo(); setSelected(session.id); setConversation(null);
    return session;
  }

  function selectSession(id: string) {
    clearAwaiting(); setSelected(id); setSidebarOpen(false); setError('');
  }

  function selectProject(name: string) {
    clearAwaiting(); setProject(name); setSelected(''); setConversation(null); setSessionQuery(''); setError('');
  }

  function newConversation() {
    if (!project || archived) return;
    clearAwaiting(); setSelected(''); setConversation(null); setDraft(''); setError(''); setAtBottom(true); setSidebarOpen(false); inputRef.current?.focus();
  }

  function scrollToBottom() {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
    setAtBottom(true);
  }

  function send(event?: FormEvent) {
    event?.preventDefault();
    const message = draft.trim();
    if (archived || !message || !project || !info.token || sending || working || (houseProject && !selected) || (!!selected && !conversation)) return;
    void perform(async () => {
      const sessionID = selected || (await createSession()).id;
      let system: string | undefined;
      if (conversation?.session.agent === 'alex') {
        try { system = alexStateContext(await fetchSoftwareHouse()) || undefined; } catch { /* fall back to the Alex's own get_state call */ }
      }
      await api(`/sessions/${sessionID}/messages`, info.token, { message, agent, ...(system ? { system } : {}) });
      setDraft(''); setAwaiting(true); setAtBottom(true);
      try { localStorage.removeItem('office-workbench-draft:' + sessionID); } catch { /* private mode */ }
      if (awaitingTimer.current) clearTimeout(awaitingTimer.current);
      awaitingTimer.current = setTimeout(() => { awaitingTimer.current = null; setAwaiting(false); }, 4000);
      await loadInfo();
      setConversation(await api<WorkConversation>(`/sessions/${encodeURIComponent(sessionID)}`));
    });
  }

  function onDraftKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      if (!working && !sending && draft.trim() && project && info.token && (!selected || conversation)) {
        event.preventDefault();
        void send();
      }
    }
  }

  const stop = () => {
    if (!selected || !info.token) return;
    void perform(async () => {
      await api(`/sessions/${encodeURIComponent(selected)}/abort`, info.token, {});
      clearAwaiting();
      await refresh();
    });
  };

  const setAccess = (enabled: boolean) => {
    if (!selected || !info.token) return;
    void perform(async () => {
      await api(`/sessions/${encodeURIComponent(selected)}/access`, info.token, { enabled });
      await refresh(); await loadInfo();
    });
  };

  const reply = (permissionID: string, value: 'once' | 'reject') => {
    if (!selected || !info.token) return;
    void perform(async () => {
      await api(`/sessions/${encodeURIComponent(selected)}/permissions/${encodeURIComponent(permissionID)}`, info.token, { reply: value });
      await refresh();
    });
  };

  const answer = (questionID: string, answers: string[][]) => {
    if (!selected || !info.token) return;
    void perform(async () => {
      await api(`/sessions/${encodeURIComponent(selected)}/questions/${encodeURIComponent(questionID)}`, info.token, { answers });
      await refresh();
    });
  };

  const rejectQuestion = (questionID: string) => {
    if (!selected || !info.token) return;
    void perform(async () => {
      await api(`/sessions/${encodeURIComponent(selected)}/questions/${encodeURIComponent(questionID)}`, info.token, { reject: true });
      await refresh();
    });
  };

  const suggestions = isExecutive ? [
    label('Qual é o estado real dos projetos, tarefas e agentes?', 'What is the real state of projects, tasks and agents?'),
    label('Quais são os bloqueios e as aprovações pendentes?', 'What are the blockers and pending approvals?'),
    label('Quais decisões, testes e entregas foram registrados?', 'Which decisions, tests and deliverables were recorded?'),
  ] : houseProject ? [] : [
    label('Criar uma página inicial simples e explicar como testar.', 'Build a simple homepage and explain how to test it.'),
    label('Analisar os arquivos deste projeto e apontar melhorias.', 'Review this project’s files and point out improvements.'),
    label('Rodar os testes e corrigir os erros.', 'Run the tests and fix failing checks.'),
  ];
  const messageNodes: ReactNode[] = [];
  let previousDay = '';
  for (const message of conversation?.messages ?? []) {
    if (message.createdAt) {
      const day = new Date(message.createdAt).toDateString();
      if (day !== previousDay) {
        previousDay = day;
        messageNodes.push(<DaySeparator key={`day-${day}`}>{dayLabel(message.createdAt, pt)}</DaySeparator>);
      }
    }
    messageNodes.push(<WorkMessageView key={message.id} message={message} agentName="OpenCode" />);
  }

  const canSend = !archived && !!project && !!info.token && !!draft.trim() && !sending && !working && !(houseProject && !selected) && (!selected || !!conversation);
  const runStatus = (value: string) => value === 'retry' ? label('Aguardando NVIDIA', 'Waiting for NVIDIA') : value === 'busy' ? label('Trabalhando', 'Working') : label('Ocioso', 'Idle');

  return (
    <div
      className="absolute inset-0 z-40 bg-ink-950/65 p-0 backdrop-blur-[2px] sm:p-4"
      onKeyDown={(event) => { event.stopPropagation(); if (event.key === 'Escape') onClose(); }}
    >
      <section role="dialog" aria-modal="true" aria-labelledby="workbench-title" className="mx-auto flex h-full w-full max-w-[1500px] flex-col overflow-hidden border border-ink-700 bg-ink-900 shadow-2xl sm:rounded-2xl">
        <header className="flex items-center gap-3 border-b border-ink-700 px-3 py-3 sm:px-4">
          <button type="button" onClick={() => setSidebarOpen(true)} className="rounded-lg p-1.5 text-ink-300 hover:bg-ink-700 hover:text-ink-100 sm:hidden" aria-label={label('Abrir conversas', 'Open conversations')} title={label('Conversas', 'Conversations')}>
            <IconSidebar size={18} />
          </button>
          <div className="min-w-0 flex-1">
            <h2 id="workbench-title" className="truncate font-semibold text-ink-100">{currentSession?.title || label('Chat de trabalho', 'Work chat')}</h2>
            <p className="mt-0.5 flex min-w-0 items-center gap-1.5 truncate text-xs text-ink-400">
              <span>OpenCode</span><span className="text-ink-500">·</span><span>NVIDIA</span>
              {project && <><span className="text-ink-500">·</span><span className="truncate">{projectTitle(project)}</span></>}
              {isExecutive && <><span className="text-ink-500">·</span><span className="text-brand-300">Diretoria</span></>}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-ink-300 transition-colors hover:bg-ink-700 hover:text-ink-100" aria-label={label('Fechar', 'Close')} title={label('Fechar (Esc)', 'Close (Esc)')}>
            <IconClose size={18} />
          </button>
        </header>

        {fullAccess && (
          <div role="status" title={t('work.fullAccess.note')} className="flex items-center gap-2 border-b border-state-waiting/20 bg-state-waiting/5 px-4 py-1.5 text-[11px] text-state-waiting">
            <span className="min-w-0 flex-1 truncate">{t('work.fullAccess')}</span>
            <button type="button" disabled={sending} className="underline decoration-state-waiting/40 underline-offset-2 disabled:opacity-40" onClick={() => setAccess(false)}>{t('work.fullAccess.revoke')}</button>
          </div>
        )}

        <div className="relative flex min-h-0 flex-1">
          {sidebarOpen && <button type="button" className="absolute inset-0 z-20 bg-black/50 sm:hidden" aria-label={label('Fechar conversas', 'Close conversations')} onClick={() => setSidebarOpen(false)} />}
          <aside className={cx(
            'absolute inset-y-0 left-0 z-30 flex w-80 max-w-[86%] flex-col overflow-y-auto border-r border-ink-700 bg-ink-900 p-3 transition-transform duration-200 sm:static sm:z-auto sm:w-72 sm:max-w-none sm:translate-x-0',
            sidebarOpen ? 'translate-x-0' : '-translate-x-full',
          )}>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold tracking-wider text-ink-400 uppercase">{label('Conversas', 'Conversations')}</h3>
              <button type="button" onClick={() => setSidebarOpen(false)} className="rounded p-1 text-ink-300 hover:text-ink-100 sm:hidden" aria-label={label('Fechar conversas', 'Close conversations')}>
                <IconClose size={16} />
              </button>
            </div>

            {isExecutive ? (
              <details className="mb-3 rounded-lg border border-brand-400/30 bg-brand-400/5 p-2 text-xs"><summary className="cursor-pointer text-brand-200">{label('Você está falando com Alex', 'You are talking to Alex')}</summary><p className="my-2 text-ink-300">{label('Alex é o Diretor Executivo e o único canal oficial do proprietário com a AI Software House. Ele consulta o estado real pelo MCP, recebe solicitações e encaminha o trabalho para Marina e os coordenadores.', 'Alex is the executive director and the owner’s only official channel to the AI Software House. Alex reads real state through MCP, receives requests and routes work to Marina and the coordinators.')}</p><p className="text-ink-400">{label('O quadro completo de 23 agentes, projetos, tarefas, decisões, aprovações e entregas fica no painel Software House no topo.', 'The full board of 23 agents, projects, tasks, decisions, approvals and deliverables is in the Software House panel above.')}</p></details>
            ) : (
              <details className="mb-3 rounded-lg border border-ink-700 p-2 text-xs"><summary className="cursor-pointer text-brand-300">{label('Como a equipe está organizada', 'How the team is organized')}</summary><p className="my-2 text-ink-300">{label('Use a Central de projetos no topo para produto, escopo e prioridades. A empresa completa (23 agentes, backlog, aprovações e entregas) fica no Software House. Cada projeto também tem sua coordenação técnica; especialistas aparecem quando acionados.', 'Use Central de projetos above for product, scope and priorities. The full company (23 agents, backlog, approvals and deliverables) is in Software House. Each project also has technical coordination; specialists appear when needed.')}</p><ul className="space-y-2">{TEAM.map(role => <li key={role.id}><strong>{role.title}</strong><p className="text-ink-400">{role.description}</p></li>)}</ul></details>
            )}
            <label htmlFor="work-project" className="text-[11px] text-ink-400">{label('Projeto', 'Project')}</label>
            <select id="work-project" value={project} className={field} disabled={sending} onChange={(event) => selectProject(event.target.value)}>
              <option value="">{label('Selecione um projeto', 'Select a project')}</option>
              {info.projects?.filter(p => showArchived || !p.archivedAt || p.name === project).filter(p => ![SOFTWARE_HOUSE_PROJECT, CENTRAL_PROJECT].includes(p.name) || p.name === project).map((p) => <option key={p.name} value={p.name}>{projectTitle(p.name)}{p.archivedAt ? ' (arquivado)' : ''}</option>)}
            </select>

            <label className="mt-2 flex gap-2 text-xs text-ink-300"><input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} />{label('Mostrar arquivados', 'Show archived')}</label>
            {project && !houseProject && <button type="button" className={button + ' mt-2 w-full'} disabled={sending} onClick={() => { void archiveProject(); }}>{archived ? label('Restaurar projeto', 'Restore project') : label('Arquivar projeto concluído', 'Archive completed project')}</button>}
            {archived && <p className="mt-2 text-xs text-ink-300">{label('Histórico preservado. Restaure para enviar novos pedidos.', 'History preserved. Restore to send new requests.')}</p>}
            {!houseProject && <button type="button" className={button + ' mt-2 flex w-full items-center justify-center gap-1.5'} disabled={!project || archived || sending} onClick={newConversation}>
              <IconPlus size={14} />{label('Nova conversa', 'New conversation')}
            </button>}

            {projectSessions.length > 0 && (
              <input
                className="mt-3 w-full rounded-lg border border-ink-700 bg-ink-950 px-2.5 py-1.5 text-xs text-ink-100 outline-none placeholder:text-ink-500 focus:border-brand-400"
                value={sessionQuery}
                onChange={(event) => setSessionQuery(event.target.value)}
                placeholder={label('Buscar conversas', 'Search conversations')}
                aria-label={label('Buscar conversas', 'Search conversations')}
              />
            )}

            <div className="mt-2 space-y-1">
              {sessions.map((session) => {
                const active = selected === session.id;
                return (
                  <button
                    key={session.id}
                    type="button"
                    onClick={() => selectSession(session.id)}
                    className={cx('block w-full rounded-lg px-2.5 py-2 text-left transition-colors', active ? 'bg-brand-400/15 text-brand-200' : 'text-ink-300 hover:bg-ink-800 hover:text-ink-100')}
                  >
                    <span className="block truncate text-xs font-medium">{session.title}</span>
                    <span className="mt-0.5 block text-[10px] text-ink-500">{sessionDate(session.createdAt, pt)}</span>
                  </button>
                );
              })}
              {sessions.length === 0 && (
                <p className="px-1 py-3 text-[11px] leading-relaxed text-ink-500">
                  {sessionQuery ? label('Nenhuma conversa encontrada.', 'No conversation found.') : label('Nenhuma conversa ainda.', 'No conversations yet.')}
                </p>
              )}
            </div>

            <div className="mt-4 border-t border-ink-700 pt-3">
              {info.projects?.length ? (
                <details>
                  <summary className="cursor-pointer text-xs text-ink-400 hover:text-ink-200">{label('Novo projeto', 'New project')}</summary>
                  {projectForm}
                </details>
              ) : (
                <div>
                  <p className="text-xs font-medium text-ink-300">{label('Crie um projeto', 'Create a project')}</p>
                  {projectForm}
                </div>
              )}
            </div>

            <p className="mt-4 rounded-lg border border-ink-700/80 bg-ink-950/50 p-2 text-[11px] leading-relaxed text-ink-400">
              {label('Projetos em /workspace. O agente roda no host Linux; com Acesso total, pode executar comandos e publicar.', 'Projects live in /workspace. The agent runs on the Linux host; with Full access, it can run commands and publish.')}
            </p>
          </aside>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-ink-700 px-4 py-2 text-[11px] text-ink-300">
              <span className={cx('inline-flex size-1.5 rounded-full', statusDot)} aria-hidden="true" />
              <span className="font-mono tracking-wide uppercase">{statusLabel}</span>
              {!!conversation?.runs?.length && (
                <>
                  <span className="text-ink-500">·</span>
                  <span>{t('work.subagents', { active: conversation.runs.filter((run) => run.status !== 'idle').length, total: conversation.runs.length })}</span>
                </>
              )}
              <span className="min-w-0 flex-1" />
              {running && selected && (
                <button type="button" className="text-xs text-state-error underline disabled:opacity-40" disabled={sending} onClick={stop}>{t('chat.stop')}</button>
              )}
            </div>

            <div className="relative flex min-h-0 flex-1">
              <div ref={scrollRef} onScroll={(event) => {
                const el = event.currentTarget;
                setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 120);
              }} className="min-h-0 flex-1 overflow-y-auto overscroll-contain" aria-live="polite">
                <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-5 sm:px-6">
                  {!!conversation?.runs?.length && (
                    <div className="rounded-xl border border-ink-700 bg-ink-900/50 p-3 text-xs">
                      <h3 className="mb-2 font-semibold text-ink-200">{t('work.subagents', { active: conversation.runs.filter((run) => run.status !== 'idle').length, total: conversation.runs.length })}</h3>
                      {conversation.runs.map((run) => (
                        <div key={run.id} className="mb-2 last:mb-0">
                          <div className="flex justify-between gap-2">
                            <span className="truncate text-ink-300">{run.label}</span>
                            <span className={run.status === 'retry' ? 'text-state-waiting' : 'text-ink-400'}>{runStatus(run.status)}</span>
                          </div>
                          {run.status === 'retry' && <p className="mt-1 text-state-waiting">{label('Limite temporário da API. O OpenCode fará nova tentativa.', 'Temporary API limit. OpenCode will retry.')}{run.attempt ? ` ${label('Tentativa', 'Attempt')} ${run.attempt}.` : ''}</p>}
                        </div>
                      ))}
                    </div>
                  )}

                  {!project && (
                    <div className="mx-auto max-w-md py-16 text-center text-sm leading-relaxed text-ink-400">
                      <p className="font-medium text-ink-200">{label('Crie ou selecione um projeto', 'Create or select a project')}</p>
                      <p className="mt-2">{label('Abra Conversas no painel lateral para escolher um projeto.', 'Open Conversations in the side panel to choose a project.')}</p>
                    </div>
                  )}

                  {project && selected && !conversation && loadingConversation && (
                    <div className="flex items-center justify-center gap-2 py-16 text-sm text-ink-400" role="status">
                      <span className="inline-flex gap-1" aria-hidden="true">
                        <span className="size-1.5 animate-bounce rounded-full bg-ink-500 [animation-delay:-0.3s]" />
                        <span className="size-1.5 animate-bounce rounded-full bg-ink-500 [animation-delay:-0.15s]" />
                        <span className="size-1.5 animate-bounce rounded-full bg-ink-500" />
                      </span>
                      {label('Carregando conversa…', 'Loading conversation…')}
                    </div>
                  )}

                  {project && (!selected || conversation) && !hasMessages && !loadingConversation && (
                    <div className="mx-auto max-w-lg py-8 text-center">
                      <p className="text-base font-medium text-ink-100">{isExecutive ? label('Pergunte a Alex', 'Ask Alex') : houseProject ? label('Canal executivo com Alex', 'Executive channel with Alex') : label('O que vamos construir?', 'What shall we build?')}</p>
                      <p className="mt-2 text-sm leading-relaxed text-ink-400">{isExecutive ? label('Alex consulta o estado real da Software House antes de responder. Peça status, prioridades, decisões, custos, links ou uma nova entrega.', 'Alex reads the real Software House state before answering. Ask for status, priorities, decisions, costs, links or a new delivery.') : houseProject ? label('A conversa de Alex está sendo preparada. Abra o chat pelo painel Software House no topo ou selecione a conversa de Alex na lista lateral.', 'Alex’s conversation is being prepared. Open the chat from the Software House panel above or select Alex’s conversation in the side list.') : label('Descreva o pedido. Use Planejar para discutir ou Executar para alterar arquivos e rodar ferramentas.', 'Describe the task. Use Plan to discuss or Build to change files and run tools.')}</p>
                      <div className="mt-5 space-y-2 text-left">
                        {suggestions.map((suggestion) => (
                          <button
                            key={suggestion}
                            type="button"
                            onClick={() => { setDraft(suggestion); inputRef.current?.focus(); }}
                            className="block w-full rounded-xl border border-ink-700 bg-ink-950/50 px-3 py-2 text-left text-sm text-ink-300 transition-colors hover:border-brand-400/40 hover:bg-ink-900 hover:text-ink-100"
                          >
                            {suggestion}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {project && hasMessages && messageNodes}

                  {pendingPermissions.map((permission) => (
                    <WorkPermissionCard
                      key={permission.id}
                      permission={permission}
                      fromSubagent={permission.sessionID !== selected}
                      automatic={fullAccess}
                      disabled={!!sending}
                      onAllow={() => reply(permission.id, 'once')}
                      onAllowAll={() => setAccess(true)}
                      onDeny={() => reply(permission.id, 'reject')}
                    />
                  ))}

                  {pendingQuestions.map((question) => (
                    <WorkQuestionCard
                      key={question.id}
                      question={question}
                      disabled={sending}
                      answer={(answers) => answer(question.id, answers)}
                      reject={() => rejectQuestion(question.id)}
                    />
                  ))}

                  {running && !blocked && (
                    <div role="status" className="flex items-center gap-2 py-1 text-xs text-ink-400">
                      <span className="inline-flex gap-1" aria-hidden="true">
                        <span className="size-1.5 animate-bounce rounded-full bg-ink-500 [animation-delay:-0.3s]" />
                        <span className="size-1.5 animate-bounce rounded-full bg-ink-500 [animation-delay:-0.15s]" />
                        <span className="size-1.5 animate-bounce rounded-full bg-ink-500" />
                      </span>
                      {retrying ? t('chat.opencodeRetry') : t('chat.opencodeWorking')}
                    </div>
                  )}
                </div>
              </div>
              {!atBottom && hasMessages && (
                <button type="button" onClick={scrollToBottom} className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full border border-ink-600 bg-ink-900 px-3 py-1.5 text-xs text-ink-200 shadow-lg transition-colors hover:border-brand-400/50 hover:text-ink-100">
                  {t('chat.scrollBottom')}
                </button>
              )}
            </div>

            {error && <p role="alert" className="border-t border-state-error/30 bg-ink-950/40 px-4 py-2 text-xs text-state-error">{error}</p>}

            <form onSubmit={send} className="border-t border-ink-700 bg-ink-900/80 p-3 sm:p-4">
              <div className="mx-auto w-full max-w-5xl">
                <div className={cx(
                  'rounded-2xl border bg-ink-950 p-2 transition-colors',
                  blocked ? 'border-state-waiting/40' : 'border-ink-600 focus-within:border-brand-400/70',
                )}>
                  <textarea
                    ref={inputRef}
                    rows={1}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value.slice(0, 16000))}
                    onKeyDown={onDraftKeyDown}
                    maxLength={16000}
                    disabled={!project || archived || sending || (houseProject && !selected)}
                    placeholder={isExecutive ? label('Pergunte a Alex…', 'Ask Alex…') : houseProject ? label('Selecione a conversa de Alex…', 'Select Alex’s conversation…') : project ? label('Mensagem para o OpenCode…', 'Message OpenCode…') : label('Crie ou selecione um projeto primeiro.', 'Create or select a project first.')}
                    aria-label={isExecutive ? label('Mensagem para Alex', 'Message for Alex') : label('Mensagem para o OpenCode', 'Message for OpenCode')}
                    className="max-h-56 min-h-[44px] w-full resize-none overflow-y-auto bg-transparent px-2 py-1.5 text-[0.98rem] leading-7 text-ink-100 outline-none placeholder:text-ink-500 disabled:opacity-50"
                  />
                  <div className="flex flex-wrap items-center gap-2 px-1 pt-1.5">
                    {isExecutive ? (
                      <span className="rounded-md border border-brand-400/40 bg-brand-400/10 px-2.5 py-1 text-xs font-semibold text-brand-200">{label('Alex · Diretoria', 'Alex · Executive')}</span>
                    ) : (
                      <div className="inline-flex rounded-lg border border-ink-700 bg-ink-900 p-0.5" role="group" aria-label={t('chat.mode.label')}>
                        {(['build', 'plan'] as const).map((value) => (
                          <button
                            key={value}
                            type="button"
                            aria-pressed={agent === value}
                            disabled={!project || sending || working}
                            onClick={() => setAgent(value)}
                            className={cx('rounded-md px-2.5 py-1 text-xs transition-colors disabled:opacity-40', agent === value ? 'bg-brand-400/20 text-brand-200' : 'text-ink-400 hover:text-ink-200')}
                          >
                            {value === 'build' && conversation?.session.agent === 'projetos' ? label('Analisar com Projetos', 'Analyze with Projects') : t(`chat.mode.${value}`)}
                          </button>
                        ))}
                      </div>
                    )}
                    <span className="hidden min-w-0 flex-1 truncate text-[11px] text-ink-500 md:inline">{label('Enter envia · Shift+Enter quebra linha', 'Enter sends · Shift+Enter new line')}</span>
                    <button type="submit" disabled={!canSend} className="rounded-lg bg-brand-400 px-4 py-2 text-sm font-semibold text-ink-950 transition-opacity disabled:opacity-40">
                      {sending ? t('chat.sending') : t('chat.send')}
                    </button>
                  </div>
                </div>
                <p className="mt-1.5 px-1 text-[10px] text-ink-500">{label('A execução continua se você fechar o painel.', 'Execution continues if you close the panel.')}</p>
              </div>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}
