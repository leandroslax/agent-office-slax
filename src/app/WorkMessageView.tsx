import type { WorkMessage, WorkPart } from '../../shared/workbench.ts';
import { useT } from '../i18n/index.ts';
import { useOfficeStore } from '../state/store.ts';
import { ChatMarkdown, CopyButton } from './ChatMarkdown.tsx';
import { cx } from './ui.tsx';

function messageText(message: WorkMessage): string {
  return message.parts
    .filter((part) => part.type === 'text' && part.text?.trim())
    .map((part) => part.text)
    .join('\n\n')
    .trim();
}

function providerError(text: string, rateLimited: string): string {
  return /\b429\b|Too Many Requests/i.test(text) ? rateLimited : text;
}

function ToolPart({ part }: { part: WorkPart }) {
  const t = useT();
  const status = ({ running: t('work.status.running'), pending: t('work.status.pending'),
    completed: t('work.status.completed'), error: t('work.status.error') } as Record<string, string>)[part.status || ''] || part.status;
  const error = part.error ? providerError(part.error, t('chat.rateLimited')) : '';
  return (
    <details
      open={part.status === 'error' ? true : undefined}
      className={cx('my-2 overflow-hidden rounded-lg border bg-ink-950/70', part.status === 'error' ? 'border-state-error/40' : 'border-ink-700')}
    >
      <summary className="flex cursor-pointer flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-xs text-ink-300">
        <span className="font-mono text-ink-200">{part.label || part.tool || 'tool'}</span>
        <span className={cx('text-[11px]', part.status === 'error' ? 'text-state-error' : part.status === 'running' ? 'text-state-working' : 'text-ink-400')}>{status || ''}</span>
      </summary>
      <div className="border-t border-ink-700 p-3">
        {error && <p className="whitespace-pre-wrap break-words text-xs text-state-error">{error}</p>}
        {part.output && <pre className="mt-2 max-h-72 overflow-auto rounded-md bg-ink-950 p-2 font-mono text-xs whitespace-pre-wrap break-all text-ink-300">{part.output}</pre>}
        {part.input && (
          <details className="mt-2 text-xs text-ink-400">
            <summary className="cursor-pointer">{t('work.tool.params')}</summary>
            <pre className="mt-2 max-h-64 overflow-auto rounded-md bg-ink-950 p-2 font-mono whitespace-pre-wrap break-all">{part.input}</pre>
          </details>
        )}
      </div>
    </details>
  );
}

/**
 * One normalized OpenCode message. User prompts are compact bubbles; answers use
 * full-width Markdown so code, lists, tables and long explanations stay readable.
 */
export function WorkMessageView({ message, agentName }: { message: WorkMessage; agentName: string }) {
  const t = useT();
  const locale = useOfficeStore((s) => s.settings.locale);
  const isUser = message.role === 'user';
  const text = messageText(message);
  const time = message.createdAt ? new Date(message.createdAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) : '';
  const title = message.createdAt ? new Date(message.createdAt).toLocaleString(locale) : undefined;
  const copy = text ? <CopyButton text={text} label={t('chat.copyMessage')} copiedLabel={t('chat.copied')} /> : null;

  return (
    <div className={isUser ? 'flex justify-end' : 'flex gap-3'}>
      {!isUser && (
        <img src="/brand/slax-mark.png" alt="" className="mt-0.5 size-9 shrink-0 rounded-xl border border-brand-cyan/20 bg-ink-900 p-1 object-contain shadow-sm" aria-hidden="true" />
      )}
      <div className={isUser ? 'max-w-[94%] sm:max-w-[82%]' : 'min-w-0 flex-1'}>
        <div className={cx('mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-400', isUser && 'justify-end')}>
          <span className={cx('font-medium', isUser ? 'text-ink-300' : 'text-ink-200')}>{isUser ? t('chat.you') : agentName}</span>
          {time && <time dateTime={new Date(message.createdAt as number).toISOString()} title={title} className="font-mono">{time}</time>}
          {copy}
        </div>
        <div className={cx('min-w-0', isUser ? 'rounded-2xl rounded-br-md border border-brand-cyan/25 bg-gradient-to-br from-brand-cyan/10 via-ink-900 to-brand-pink/10 px-4 py-3 shadow-sm' : '')}>
          {message.parts.map((part, index) => part.type === 'text'
            ? <ChatMarkdown key={part.id || index} text={part.text || ''} />
            : <ToolPart key={part.id || index} part={part} />)}
          {message.error && <p className="mt-2 text-sm text-state-error">{providerError(message.error, t('chat.rateLimited'))}</p>}
        </div>
      </div>
    </div>
  );
}
