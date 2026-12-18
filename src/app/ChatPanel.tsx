/**
 * Side panel of the agent chat ("E para conversar"): history + input.
 * The reply also appears, typing, in the balloon over the agent (src/office/characters/ChatBubble.tsx).
 * Live replies come from a read-only copy of the agent's session (see src/data/chat.ts).
 */
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { CHAT_MAX_MESSAGE } from '../../shared/chat.ts';
import type { AgentSnapshot } from '../../shared/protocol.ts';
import type { WorkbenchInfo } from '../../shared/workbench.ts';
import { sendChatMessage } from '../data/chat.ts';
import { getWorkbenchInfo } from '../data/workbench.ts';
import { useT } from '../i18n/index.ts';
import { useOfficeStore, type ChatMessage } from '../state/store.ts';
import { ChatMarkdown } from './ChatMarkdown.tsx';
import { IconClose } from './icons.tsx';
import { OpenCodeChat } from './OpenCodeChat.tsx';
import { AgentDecisionCard } from './AgentDecisionCard.tsx';
import { fetchSoftwareHouse, type SoftwareHouseInfo } from '../data/software-house.ts';
import { softwareHouseAgentId } from './workContext.ts';
import { Avatar, cx, StateBadge, Tag } from './ui.tsx';

const EMPTY: ChatMessage[] = [];

/**
 * "Talk" entry point. OpenCode conversations remain in the side panel and target the selected agent.
 */
export function ChatPanel({ onClose, onOpenSoftwareHouse, onOpenAlex }: { onClose: () => void; onOpenSoftwareHouse?: () => void; onOpenAlex?: () => void }) {
  const chatKey = useOfficeStore((s) => s.chatKey);
  const agent = useOfficeStore((s) => (s.chatKey ? s.agents[s.chatKey] : undefined));
  const mode = useOfficeStore((s) => s.connection.mode);
  const [workbench, setWorkbench] = useState<WorkbenchInfo | null | undefined>(undefined);
  const needsWorkbench = __DEPLOY_TARGET__ !== 'pages' && mode === 'live' && !!agent && !agent.simulated && agent.provider === 'opencode';

  useEffect(() => {
    if (!needsWorkbench) { setWorkbench(null); return; }
    let active = true;
    setWorkbench(undefined);
    void getWorkbenchInfo(true)
      .then((info) => { if (active) setWorkbench(info.enabled ? info : null); })
      .catch(() => { if (active) setWorkbench(null); });
    return () => { active = false; };
  }, [needsWorkbench, agent?.sessionId]);

  const workbenchSession = needsWorkbench && workbench?.enabled && agent
    ? workbench.sessions?.find((s) => s.id === agent.sessionId)
    : undefined;
  if (!agent || !chatKey) return null;
  if (needsWorkbench) {
    if (workbench === undefined) return <ChatLoadingPanel agent={agent} onClose={onClose} />;
    if (workbenchSession?.employee) {
      return <SoftwareHouseNotice agent={agent} onClose={onClose} onOpenSoftwareHouse={onOpenSoftwareHouse} onOpenAlex={onOpenAlex} />;
    }
    if (workbenchSession) {
      return <OpenCodeChat key={agent.key} agent={agent} session={workbenchSession} token={workbench?.token} onClose={onClose} onOpenAlex={onOpenAlex} />;
    }
  }
  return <ObservationChatPanel onClose={onClose} />;
}

function SoftwareHouseNotice({ agent, onClose, onOpenSoftwareHouse, onOpenAlex }: { agent: AgentSnapshot; onClose: () => void; onOpenSoftwareHouse?: () => void; onOpenAlex?: () => void }) {
  const t = useT();
  const shAgentId = softwareHouseAgentId(agent);
  const [house, setHouse] = useState<SoftwareHouseInfo | undefined>(undefined);
  useEffect(() => {
    if (!shAgentId) { setHouse(undefined); return; }
    let active = true;
    const load = async () => {
      try { const next = await fetchSoftwareHouse(); if (active) setHouse(next); } catch { /* keep the last context */ }
    };
    void load();
    const timer = setInterval(() => { void load(); }, 2000);
    return () => { active = false; clearInterval(timer); };
  }, [shAgentId]);
  return (
    <aside
      aria-labelledby="agent-chat-title"
      className={cx(
        'z-40 flex min-h-0 flex-col border-ink-700 bg-ink-900',
        'max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[84dvh] max-sm:rounded-t-2xl max-sm:border-t max-sm:shadow-2xl max-sm:shadow-ink-300/40',
        'sm:absolute sm:inset-y-0 sm:right-0 sm:w-[380px] sm:border-l sm:shadow-2xl sm:shadow-ink-300/30',
        'xl:static xl:w-[420px] xl:shrink-0 xl:shadow-none',
      )}
    >
      <header className="flex items-start gap-3 border-b border-ink-700 p-4">
        <Avatar name={agent.name} color={agent.color} size="lg" dim={agent.state === 'disconnected'} />
        <div className="min-w-0 flex-1">
          <h2 id="agent-chat-title" className="truncate text-base font-semibold text-ink-100">{t('chat.title', { name: agent.name })}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5"><StateBadge state={agent.state} /><Tag>AI Software House</Tag></div>
        </div>
        <button type="button" onClick={onClose} aria-label={t('chat.close')} title={`${t('chat.close')} (Esc)`} className="-mt-1 -mr-1 rounded p-1.5 text-ink-300 hover:text-ink-100"><IconClose size={16} /></button>
      </header>
      <div className="space-y-3 p-4 text-sm text-ink-300">
        <AgentDecisionCard agent={agent} shAgentId={shAgentId} house={house} />
        <p>Este agente faz parte da AI Software House e recebe trabalho pelo quadro de tarefas, reportando ao seu gestor direto.</p>
        <p>O canal oficial do proprietário com a empresa é o chat com Alex. O histórico de execução, as tarefas e as decisões ficam no painel Software House.</p>
        {agent.stateReason && (agent.state === 'waiting' || agent.state === 'blocked') && (
          <p className="rounded-lg border border-state-waiting/35 bg-state-waiting/5 p-2 text-xs text-state-waiting">Situação: {agent.stateReason}</p>
        )}
        {!!agent.waitingFor?.length && (
          <div className="rounded-lg border border-ink-700 bg-ink-950/50 p-2 text-xs">
            <div className="mb-1 text-[10px] uppercase tracking-wide text-ink-500">Aguardando</div>
            {agent.waitingFor.map((item, index) => <div key={`chat-w-${item.taskId}-${index}`} className="text-ink-300">{item.assigneeName || item.assigneeId} — {item.title}</div>)}
          </div>
        )}
        {!!agent.blocking?.length && (
          <div className="rounded-lg border border-ink-700 bg-ink-950/50 p-2 text-xs">
            <div className="mb-1 text-[10px] uppercase tracking-wide text-ink-500">Aguardada por</div>
            {agent.blocking.map((item, index) => <div key={`chat-b-${item.taskId}-${index}`} className="text-ink-300">{item.waitingAgentName} — {item.parentTitle || item.title}</div>)}
          </div>
        )}
        <button type="button" onClick={onClose} className="rounded-lg border border-ink-600 px-3 py-2 text-xs font-semibold text-ink-200">Ver detalhes do agente</button>
        {onOpenAlex && <button type="button" onClick={onOpenAlex} className="rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-ink-950">Perguntar ao Alex</button>}
        {onOpenSoftwareHouse && <button type="button" onClick={onOpenSoftwareHouse} className="rounded-lg border border-brand-400/50 bg-brand-400/10 px-3 py-2 text-xs font-semibold text-brand-200">Abrir Software House</button>}
      </div>
    </aside>
  );
}

function ChatLoadingPanel({ agent, onClose }: { agent: AgentSnapshot; onClose: () => void }) {
  const t = useT();
  return (
    <aside
      aria-labelledby="agent-chat-title"
      className={cx(
        'z-40 flex min-h-0 flex-col border-ink-700 bg-ink-900',
        'max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[84dvh] max-sm:rounded-t-2xl max-sm:border-t max-sm:shadow-2xl max-sm:shadow-ink-300/40',
        'sm:absolute sm:inset-y-0 sm:right-0 sm:w-[380px] sm:border-l sm:shadow-2xl sm:shadow-ink-300/30',
        'xl:static xl:w-[420px] xl:shrink-0 xl:shadow-none',
      )}
    >
      <header className="flex items-start gap-3 border-b border-ink-700 p-4">
        <Avatar name={agent.name} color={agent.color} size="lg" dim={agent.state === 'disconnected'} />
        <div className="min-w-0 flex-1">
          <h2 id="agent-chat-title" className="truncate text-base font-semibold text-ink-100">{t('chat.title', { name: agent.name })}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <StateBadge state={agent.state} />
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('chat.close')}
          title={`${t('chat.close')} (Esc)`}
          className="-mt-1 -mr-1 rounded p-1.5 text-ink-300 hover:text-ink-100"
        >
          <IconClose size={16} />
        </button>
      </header>
      <p className="px-4 py-6 text-center text-sm text-ink-400">{t('chat.loading')}</p>
    </aside>
  );
}

function ObservationChatPanel({ onClose }: { onClose: () => void }) {
  const t = useT();
  const chatKey = useOfficeStore((s) => s.chatKey);
  const agent = useOfficeStore((s) => (s.chatKey ? s.agents[s.chatKey] : undefined));
  const messages = useOfficeStore((s) => (s.chatKey ? (s.chats[s.chatKey] ?? EMPTY) : EMPTY));
  const demo = useOfficeStore((s) => s.connection.mode === 'demo') || !!agent?.simulated;
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const busy = messages.some((m) => m.pending);

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, [chatKey]);

  // Keep the newest message in view while the reply streams in.
  const lastText = messages.length ? messages[messages.length - 1].text : '';
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, lastText]);

  if (!agent || !chatKey) return null;

  const send = (e?: FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setDraft('');
    void sendChatMessage(chatKey, text);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
    // Keys typed here must not walk the player or trigger office shortcuts.
    e.stopPropagation();
  };

  return (
    <aside
      aria-labelledby="agent-chat-title"
      className={cx(
        'z-40 flex min-h-0 flex-col border-ink-700 bg-ink-900',
        'max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[84dvh] max-sm:rounded-t-2xl max-sm:border-t max-sm:shadow-2xl max-sm:shadow-ink-300/40',
        'sm:absolute sm:inset-y-0 sm:right-0 sm:w-[380px] sm:border-l sm:shadow-2xl sm:shadow-ink-300/30',
        'xl:static xl:w-[420px] xl:shrink-0 xl:shadow-none',
      )}
    >
      <header className="flex items-start gap-3 border-b border-ink-700 p-4">
        <Avatar name={agent.name} color={agent.color} size="lg" dim={agent.state === 'disconnected'} />
        <div className="min-w-0 flex-1">
          <h2 id="agent-chat-title" className="truncate text-base font-semibold text-ink-100">
            {t('chat.title', { name: agent.name })}
          </h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <StateBadge state={agent.state} />
            {demo && <Tag tone="demo">{t('chat.demoTag')}</Tag>}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('chat.close')}
          title={`${t('chat.close')} (Esc)`}
          className="-mt-1 -mr-1 rounded p-1.5 text-ink-300 hover:text-ink-100"
        >
          <IconClose size={16} />
        </button>
      </header>

      <p className={cx('border-b border-ink-700 px-4 py-2 text-[11px] leading-snug', demo ? 'text-state-waiting' : 'text-ink-300')}>
        {demo ? t('chat.demoNote') : agent.provider === 'opencode' ? t('chat.nvidiaNote') : t('chat.note')}
      </p>

      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-3" aria-live="polite">
        {messages.length === 0 && <p className="py-6 text-center text-sm text-ink-400">{t('chat.empty')}</p>}
        {messages.map((m) => (
          <div key={m.id} className={cx('flex flex-col', m.role === 'user' ? 'items-end' : 'items-start')}>
            <span className="mb-0.5 text-[10px] tracking-wide text-ink-400 uppercase">{m.role === 'user' ? t('chat.you') : agent.name}</span>
            <div
              className={cx(
                'max-w-[95%] rounded-2xl px-3.5 py-2.5 text-[0.96rem] leading-7 break-words',
                m.role === 'user' ? 'rounded-br-sm bg-brand text-ink-950 whitespace-pre-wrap' : 'rounded-bl-sm bg-ink-800 text-ink-100',
                m.error && 'border border-state-error/60 bg-ink-900 text-state-error',
              )}
            >
              {m.error ? t(m.error) : m.role === 'agent' && m.text
                ? <ChatMarkdown text={m.text} />
                : m.text || (m.pending ? t('chat.typing') : '')}
            </div>
          </div>
        ))}
      </div>

      <form onSubmit={send} className="flex items-end gap-2 border-t border-ink-700 p-3">
        <textarea
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value.slice(0, CHAT_MAX_MESSAGE))}
          onKeyDown={onKeyDown}
          onKeyUp={(e) => e.stopPropagation()}
          rows={2}
          maxLength={CHAT_MAX_MESSAGE}
          placeholder={t('chat.placeholder', { name: agent.name })}
          aria-label={t('chat.placeholder', { name: agent.name })}
          className="min-h-10 flex-1 resize-none rounded-md border border-ink-700 bg-ink-950 px-2.5 py-2 text-sm text-ink-100 placeholder:text-ink-400 focus:border-brand/70 focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || !draft.trim()}
          className="rounded-md bg-brand px-3 py-2 text-sm font-medium text-ink-950 transition-opacity disabled:opacity-40"
        >
          {t('chat.send')}
        </button>
      </form>
    </aside>
  );
}
