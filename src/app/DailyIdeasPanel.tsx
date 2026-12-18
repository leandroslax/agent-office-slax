import { useEffect, useRef, useState } from 'react';
import type { IdeasInfo } from '../../shared/daily-ideas.ts';
import { ChatMarkdown } from './ChatMarkdown.tsx';
import { trapTabKey, useRestoreFocus } from './hooks.ts';

export function DailyIdeasPanel({ onClose }: { onClose: () => void }) {
  const [info, setInfo] = useState<IdeasInfo | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [copied, setCopied] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useRestoreFocus(true);
  useEffect(() => {
    panel.current?.focus();
    const controller = new AbortController(); let pending = false;
    const load = async () => {
      if (pending) return; pending = true;
      try {
        const r = await fetch('/api/ideas', { cache: 'no-store', signal: controller.signal });
        if (!r.ok) throw Error('Não foi possível consultar as sugestões.');
        const value = await r.json(); if (!controller.signal.aborted) { setInfo(value); setError(''); }
      } catch (e) { if (!controller.signal.aborted) setError((e as Error).message); }
      finally { pending = false; }
    };
    void load(); const timer = setInterval(() => { void load(); }, 4000);
    return () => { controller.abort(); clearInterval(timer); };
  }, []);
  const change = async (route: string, body: object) => {
    setBusy(true); setError('');
    try {
      const fresh = await (await fetch('/api/ideas', { cache: 'no-store' })).json();
      const r = await fetch('/api/ideas/' + route, { method: 'POST', headers: { 'content-type': 'application/json', 'x-agent-office-chat': fresh.token }, body: JSON.stringify(body) });
      const value = await r.json(); if (!r.ok) throw Error(value.error || 'Não foi possível salvar.');
      setInfo(value);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const done = info?.ideas.some(i => i.day === today);
  const button = 'rounded-lg border border-ink-600 px-3 py-2 text-sm hover:bg-ink-800 disabled:opacity-40';
  return <div className="fixed inset-0 z-[70] flex items-center justify-center bg-ink-950/65 p-3" onClick={onClose}>
    <div ref={panel} role="dialog" aria-modal="true" aria-labelledby="daily-ideas-title" tabIndex={-1} onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } else trapTabKey(e, panel.current); }} className="flex max-h-[90dvh] w-full max-w-3xl flex-col rounded-xl border border-ink-600 bg-ink-900 shadow-2xl">
      <header className="flex items-start justify-between gap-3 border-b border-ink-700 p-4"><div><h2 id="daily-ideas-title" className="text-lg font-semibold">Ideia do dia</h2><p className="mt-1 text-xs text-ink-300">Uma proposta por dia · 09h · São Paulo · NVIDIA</p></div><button className={button} aria-label="Fechar ideias do dia" onClick={onClose}>Fechar</button></header>
      <div className="space-y-5 overflow-y-auto p-4">
        <p className="text-sm text-ink-300">Pesquisa os destaques do Hacker News e repositórios novos populares no GitHub. São sinais de interesse técnico; a demanda precisa ser validada. Nenhum projeto é criado ou executado automaticamente.</p>
        {info && <div className="flex flex-wrap items-center gap-3"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={info.enabled} disabled={busy} onChange={e => { void change('settings', { enabled: e.target.checked }); }} />Sugestão automática diária</label><button className={button} disabled={busy || done || info.status === 'researching'} onClick={() => { void change('generate', {}); }}>{done ? 'Ideia de hoje já salva' : 'Pesquisar ideia de hoje'}</button></div>}
        {info?.status === 'researching' && <p role="status" className="text-sm text-brand-300">Pesquisando sinais recentes e preparando uma proposta…</p>}
        {info?.status === 'waiting' && <p role="status" className="text-sm text-ink-300">Aguardando as tarefas do OpenCode terminarem. A pesquisa tem prioridade menor.</p>}
        {(error || info?.lastError) && <p role="alert" className="text-sm text-state-error">{error || info?.lastError}</p>}
        {info && !info.ideas.length && <p className="text-sm text-ink-400">A primeira sugestão aparecerá aqui após a pesquisa. Até uma nova ideia por dia; se houver falha, no máximo três tentativas no dia.</p>}
        {info?.ideas.map((idea, index) => <article key={idea.day} className="space-y-3 rounded-lg border border-ink-700 bg-ink-950/60 p-4">
          <div className="text-xs text-ink-400">{idea.day} · pesquisa às {new Date(idea.createdAt).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })}</div>
          <h3 className="text-lg font-semibold text-brand-300">{idea.title}</h3>{idea.briefing ? <ChatMarkdown text={idea.briefing.split('\n').slice(1).join('\n')} /> : <><p>{idea.opportunity}</p>
          <p><strong>Por que agora: </strong>{idea.whyNow}</p><p><strong>Para quem: </strong>{idea.audience}</p>
          <div><strong>Primeira versão</strong><ol className="mt-2 list-decimal space-y-1 pl-5">{idea.mvp.map((step, i) => <li key={i}>{step}</li>)}</ol></div>
          <p><strong>Validar antes de construir: </strong>{idea.validation}</p><p className="text-sm text-ink-300">{idea.caution}</p></>}
          <details><summary className="cursor-pointer text-sm text-brand-300">Fontes e sinais coletados ({idea.sources.length})</summary><ul className="mt-2 space-y-2">{idea.sources.map(source => <li key={source.url} className="text-sm"><a href={source.url} target="_blank" rel="noreferrer" className="underline">{source.title}</a><p className="text-xs text-ink-400">{source.signal} · {new Date(source.publishedAt).toLocaleDateString('pt-BR')}</p></li>)}</ul></details>
          {index === 0 && <button className={button} onClick={() => { void navigator.clipboard.writeText(idea.briefing ? `${idea.briefing}\n\nFontes:\n${idea.sources.map(s => s.url).join('\n')}` : `${idea.title}\n\n${idea.opportunity}\n\nPúblico: ${idea.audience}\n\nMVP:\n${idea.mvp.map(s => '- ' + s).join('\n')}\n\nValidação: ${idea.validation}\n\nFontes:\n${idea.sources.map(s => s.url).join('\n')}`).then(() => setCopied(true)).catch(() => setError('Não foi possível copiar o briefing.')); }}>{copied ? 'Briefing copiado' : 'Copiar briefing para um projeto'}</button>}
        </article>)}
      </div>
    </div>
  </div>;
}
