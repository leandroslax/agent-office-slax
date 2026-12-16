import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { WorkbenchInfo, WorkConversation, WorkSession } from '../../shared/workbench.ts';
import { workbenchRequest } from '../data/workbench.ts';
import { useT } from '../i18n/index.ts';
import { useOfficeStore } from '../state/store.ts';
import { IconClose } from './icons.tsx';
import { WorkPermissionCard } from './WorkPermissionCard.tsx';
import { WorkQuestionCard } from './WorkQuestionCard.tsx';

function api<T>(route: string, token?: string, body?: unknown): Promise<T> {
  return workbenchRequest<T>(route, {
    ...(token ? { token } : {}),
    ...(body === undefined ? {} : { body }),
  });
}

const field = 'w-full rounded-lg border border-ink-600 bg-ink-950 px-3 py-2 text-sm text-ink-100 outline-none focus:border-brand-400 disabled:opacity-50';
const button = 'rounded-lg border border-ink-600 px-3 py-2 text-sm text-ink-100 hover:bg-ink-700 disabled:opacity-40';

export function WorkbenchPanel({ onClose }: { onClose: () => void }) {
  const pt = useOfficeStore(s => s.settings.locale === 'pt-BR');
  const t = useT();
  const label = (a: string, b: string) => pt ? a : b;
  const [info, setInfo] = useState<WorkbenchInfo>({ enabled: true });
  const [project, setProject] = useState('');
  const [selected, setSelected] = useState('');
  const [conversation, setConversation] = useState<WorkConversation | null>(null);
  const [projectDraft, setProjectDraft] = useState('');
  const [draft, setDraft] = useState('');
  const [agent, setAgent] = useState('build');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [awaiting, setAwaiting] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const current = useRef(selected); current.current = selected;

  const loadInfo = useCallback(async () => {
    const value = await api<WorkbenchInfo>(''); setInfo(value); return value;
  }, []);
  useEffect(() => {
    let active = true;
    void api<WorkbenchInfo>('').then(value => {
      if (!active) return; setInfo(value);
      let saved = ''; try { saved = localStorage.getItem('office-workbench-session') || ''; } catch {}
      const session = value.sessions?.find(s => s.id === saved) || value.sessions?.at(-1);
      setProject(session?.project || value.projects?.[0]?.name || '');
      setSelected(session?.id || ''); input.current?.focus();
    }).catch(e => { if (active) setError(String(e.message)); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!selected) { setConversation(null); return; }
    let active = true, pending = false;
    const poll = async () => {
      if (pending) return; pending = true;
      try {
        const value = await api<WorkConversation>(`/sessions/${selected}`);
        if (active && current.current === selected) { setConversation(value); setError(''); }
      } catch (e) { if (active) setError((e as Error).message); }
      finally { pending = false; }
    };
    void poll(); const timer = setInterval(() => { void poll(); }, 1800);
    try { localStorage.setItem('office-workbench-session', selected); } catch {}
    return () => { active = false; clearInterval(timer); };
  }, [selected]);
  const messages = conversation?.messages;
  useEffect(() => { bottom.current?.scrollIntoView({ block: 'nearest' }); }, [messages]);
  useEffect(() => {
    if (conversation?.status !== 'idle' || conversation?.messages.at(-1)?.role === 'assistant') setAwaiting(false);
  }, [conversation]);

  const perform = async (action: () => Promise<void>) => {
    setError(''); setSending(true);
    try { await action(); } catch (e) { setError((e as Error).message); } finally { setSending(false); }
  };
  const createProject = (event: FormEvent) => {
    event.preventDefault();
    void perform(async () => {
      await api('/projects', info.token, { name: projectDraft });
      await loadInfo(); setProject(projectDraft); setSelected(''); setConversation(null); setProjectDraft('');
    });
  };
  const createSession = async (): Promise<WorkSession> => {
    const session = await api<WorkSession>(`/projects/${project}/sessions`, info.token, {});
    await loadInfo(); setSelected(session.id); setConversation(null); return session;
  };
  const send = (event: FormEvent) => {
    event.preventDefault(); if (!draft.trim() || !project || sending) return;
    const message = draft.trim();
    void perform(async () => {
      const sessionID = selected || (await createSession()).id;
      await api(`/sessions/${sessionID}/messages`, info.token, { message, agent });
      setDraft(''); setAwaiting(true); await loadInfo();
      setConversation(await api<WorkConversation>(`/sessions/${sessionID}`));
    });
  };
  const refresh = async () => { if (selected) setConversation(await api<WorkConversation>(`/sessions/${selected}`)); };
  const running = awaiting || (conversation?.status && conversation.status !== 'idle');
  const fullAccess = conversation?.session.fullAccess === true;
  const sessions = info.sessions?.filter(s => s.project === project) || [];
  const retrying = conversation?.runs?.some(run => run.status === 'retry');
  const setAccess = (enabled: boolean) => { void perform(async () => {
    await api(`/sessions/${selected}/access`, info.token, { enabled });
    await refresh();
    await loadInfo();
  }); };
  const toolStatus = (status?: string) => ({ running: label('Em execução', 'Running'), pending: label('Aguardando', 'Pending'), completed: label('Concluído', 'Completed'), error: label('Falhou', 'Failed') }[status || ''] || status);
  const providerError = (error: string) => /\b429\b|Too Many Requests/i.test(error)
    ? label('A NVIDIA limitou as requisições (HTTP 429). Esta tentativa falhou após as repetições do OpenCode.', 'NVIDIA rate limited the requests (HTTP 429). This attempt failed after OpenCode retries.') : error;

  return (
    <div className="absolute inset-0 z-40 bg-black/60 p-2 sm:p-5" onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="workbench-title" className="mx-auto flex h-full max-w-6xl flex-col overflow-hidden rounded-xl border border-ink-600 bg-ink-900 shadow-2xl">
        <header className="flex items-center gap-3 border-b border-ink-700 px-4 py-3">
          <div className="min-w-0 flex-1"><h2 id="workbench-title" className="font-semibold">{label('Chat de trabalho', 'Work chat')}</h2>
            <p className="text-xs text-ink-300">OpenCode · NVIDIA · {label('arquivos e histórico salvos', 'saved files and history')}</p></div>
          <button onClick={onClose} className={button} aria-label={label('Fechar chat de trabalho', 'Close work chat')}><IconClose size={18} /></button>
        </header>
        {fullAccess && (
          <div role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-state-waiting/40 bg-state-waiting/10 px-4 py-2 text-xs text-state-waiting">
            <strong>{t('work.fullAccess')}</strong>
            <span className="min-w-0 flex-1 text-ink-300">{t('work.fullAccess.note')}</span>
            <button disabled={sending} className="underline disabled:opacity-40" onClick={() => setAccess(false)}>{t('work.fullAccess.revoke')}</button>
          </div>
        )}
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          <aside className="shrink-0 overflow-y-auto border-b border-ink-700 p-3 sm:w-64 sm:border-r sm:border-b-0">
            <label className="text-xs text-ink-300" htmlFor="work-project">{label('Projeto', 'Project')}</label>
            <select id="work-project" value={project} className={field} disabled={sending} onChange={e => { setProject(e.target.value); setSelected(''); setConversation(null); setAwaiting(false); }}>
              <option value="">{label('Selecione um projeto', 'Select a project')}</option>
              {info.projects?.map(p => <option key={p.name} value={p.name}>{p.name}</option>)}
            </select>
            <form onSubmit={createProject} className="mt-3 flex gap-2 sm:flex-col">
              <input className={field} aria-label={label('Nome do novo projeto', 'New project name')} value={projectDraft} onChange={e => setProjectDraft(e.target.value.toLowerCase())} placeholder="meu-projeto" maxLength={48} pattern="[a-z0-9][a-z0-9_-]*" required />
              <button className={button} disabled={sending || !info.token}>{label('Criar projeto', 'Create project')}</button>
            </form>
            <button className={button + ' mt-4 w-full'} disabled={!project || sending} onClick={() => { setSelected(''); setConversation(null); setDraft(''); setAwaiting(false); input.current?.focus(); }}>{label('+ Nova conversa', '+ New conversation')}</button>
            <div className="mt-3 hidden space-y-1 sm:block">
              {[...sessions].reverse().map(s => <button key={s.id} className={'w-full rounded-lg p-2 text-left text-xs ' + (selected === s.id ? 'bg-brand-400/15 text-brand-300' : 'text-ink-200 hover:bg-ink-700')} onClick={() => { setSelected(s.id); setConversation(null); setAwaiting(false); setError(''); }}>{s.title}</button>)}
            </div>
            {sessions.length > 0 && <select className={field + ' mt-2 sm:hidden'} aria-label={label('Conversa', 'Conversation')} value={selected} onChange={e => { setSelected(e.target.value); setConversation(null); setAwaiting(false); setError(''); }}><option value="">{label('Nova conversa', 'New conversation')}</option>{sessions.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}</select>}
            <p className="mt-4 text-xs leading-relaxed text-ink-400">{label('Os projetos deste chat ficam separados dos sistemas publicados no servidor.', 'These projects are separate from the systems published on your server.')}</p>
          </aside>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex items-center justify-between border-b border-ink-700 px-4 py-2 text-xs text-ink-300">
              <span>{project || label('Crie um projeto para começar', 'Create a project to start')}</span>
              <span aria-live="polite">{conversation?.permissions.length || conversation?.questions.length ? label('Aguardando sua resposta', 'Waiting for you') : retrying ? label('Aguardando a NVIDIA…', 'Waiting for NVIDIA…') : running ? label('Trabalhando…', 'Working…') : label('Ocioso', 'Idle')}</span>
              {running && selected && <button className="text-state-error underline" disabled={sending} onClick={() => { void perform(async () => { await api(`/sessions/${selected}/abort`, info.token, {}); setAwaiting(false); await refresh(); }); }}>{label('Interromper', 'Stop')}</button>}
            </div>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
              {!!conversation?.runs?.length && <div className="rounded-lg border border-ink-600 p-3 text-xs"><h3 className="mb-2 font-semibold text-ink-200">{label('Atividade dos agentes', 'Agent activity')}</h3>{conversation.runs.map(run => <div key={run.id} className="mb-2"><div className="flex justify-between gap-2"><span className="truncate">{run.label}</span><span className={run.status === 'retry' ? 'text-state-waiting' : 'text-ink-300'}>{run.status === 'retry' ? label('Aguardando NVIDIA', 'Waiting for NVIDIA') : run.status === 'busy' ? label('Trabalhando', 'Working') : label('Ocioso', 'Idle')}</span></div>{run.status === 'retry' && <p className="mt-1 text-state-waiting">{label('Limite temporário da API. O OpenCode fará nova tentativa.', 'Temporary API limit. OpenCode will retry.')}{run.attempt ? ` ${label('Tentativa', 'Attempt')} ${run.attempt}.` : ''}</p>}</div>)}</div>}
              {!conversation?.messages.length && <div className="mx-auto max-w-xl py-8 text-sm leading-relaxed text-ink-300"><p className="mb-3 font-medium text-ink-100">{label('Peça um trabalho como no OpenCode.', 'Ask for work as you would in OpenCode.')}</p><p>{label('Exemplo: “Crie uma página inicial para minha empresa e me explique como testar.”', 'Example: “Build a homepage for my company and explain how to test it.”')}</p><p className="mt-3">{label('Use Planejar para discutir antes de implementar. Em Executar, o agente pode criar e editar arquivos do projeto. Comandos que exigirem permissão aparecerão aqui para você aprovar.', 'Use Plan to discuss before implementing. Build can create and edit project files. Commands requiring permission will appear here for approval.')}</p></div>}
              {conversation?.messages.map(message => <article key={message.id} className={'rounded-xl border p-3 ' + (message.role === 'user' ? 'ml-5 border-brand-400/20 bg-brand-400/10' : 'mr-5 border-ink-700 bg-ink-950/60')}>
                <div className="mb-2 text-xs font-semibold text-ink-300">{message.role === 'user' ? label('Você', 'You') : 'OpenCode · NVIDIA'}</div>
                {message.parts.map((part, i) => part.type === 'text' ? <div key={i} className="whitespace-pre-wrap break-words text-sm leading-relaxed">{part.text}</div> : <details key={i} open={part.status === 'error' ? true : undefined} className={'my-2 rounded border p-2 text-xs ' + (part.status === 'error' ? 'border-state-error/50' : 'border-ink-700')}><summary className="cursor-pointer font-mono">{part.label || part.tool} · {toolStatus(part.status)}</summary>{part.error && <p className="mt-2 whitespace-pre-wrap break-words text-state-error">{providerError(part.error)}</p>}{part.output && <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all text-ink-300">{part.output}</pre>}<details className="mt-2 text-ink-400"><summary className="cursor-pointer">{label('Parâmetros da ferramenta', 'Tool parameters')}</summary><pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all">{part.input}</pre></details></details>)}
                {message.error && <p className="mt-2 text-sm text-state-error">{message.error}</p>}
              </article>)}
              {conversation?.permissions.map(permission => <WorkPermissionCard key={permission.id} permission={permission} fromSubagent={permission.sessionID !== selected} automatic={fullAccess} disabled={sending} onAllow={() => { void perform(async () => { await api(`/sessions/${selected}/permissions/${permission.id}`, info.token, { reply: 'once' }); await refresh(); }); }} onAllowAll={() => setAccess(true)} onDeny={() => { void perform(async () => { await api(`/sessions/${selected}/permissions/${permission.id}`, info.token, { reply: 'reject' }); await refresh(); }); }} />)}
              {conversation?.questions.map(question => <WorkQuestionCard key={question.id} question={question} disabled={sending} answer={answers => { void perform(async () => { await api(`/sessions/${selected}/questions/${question.id}`, info.token, { answers }); await refresh(); }); }} reject={() => { void perform(async () => { await api(`/sessions/${selected}/questions/${question.id}`, info.token, { reject: true }); await refresh(); }); }} />)}
              {running && !conversation?.permissions.length && !conversation?.questions.length && <p role="status" className="text-sm text-ink-300">{retrying ? label('Aguardando liberação da NVIDIA; os arquivos e o histórico estão preservados.', 'Waiting for NVIDIA; files and history are preserved.') : label('O OpenCode ainda está processando a tarefa. A resposta aparecerá aqui quando chegar.', 'OpenCode is still processing this task. The response will appear here when it arrives.')}</p>}
              <div ref={bottom} />
            </div>
            {error && <p role="alert" className="border-t border-state-error/30 px-4 py-2 text-sm text-state-error">{error}</p>}
            <form onSubmit={send} className="border-t border-ink-700 p-3">
              <textarea ref={input} className={field + ' min-h-24 resize-y'} aria-label={label('Pedido para o OpenCode', 'Request for OpenCode')} placeholder={project ? label('O que vamos fazer neste projeto?', 'What shall we do in this project?') : label('Crie ou selecione um projeto primeiro.', 'Create or select a project first.')} value={draft} onChange={e => setDraft(e.target.value)} maxLength={16000} disabled={!project || !!running || sending} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
              <div className="mt-2 flex items-center gap-2"><select aria-label={label('Modo do agente', 'Agent mode')} className={field + ' max-w-36'} value={agent} onChange={e => setAgent(e.target.value)} disabled={!!running || sending}><option value="build">{label('Executar', 'Build')}</option><option value="plan">{label('Planejar', 'Plan')}</option></select><span className="min-w-0 flex-1 truncate text-xs text-ink-400">{label('Pode fechar o painel; a execução continua.', 'You can close the panel; execution continues.')}</span><button className="rounded-lg bg-brand-400 px-4 py-2 text-sm font-semibold text-ink-950 disabled:opacity-40" disabled={!project || !draft.trim() || !!running || sending || !info.token}>{sending ? label('Enviando…', 'Sending…') : label('Enviar', 'Send')}</button></div>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}

