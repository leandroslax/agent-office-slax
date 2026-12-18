/**
 * Safe Markdown rendering for agent conversations, including copyable code blocks.
 * Raw HTML is never enabled; react-markdown builds React elements from the Markdown.
 */
import { isValidElement, useEffect, useRef, useState, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import { useT } from '../i18n/index.ts';
import { IconCheck, IconCopy } from './icons.tsx';
import { cx } from './ui.tsx';

const REMARK_PLUGINS = [remarkGfm, remarkBreaks];

function textOf(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement(node)) return textOf((node.props as { children?: ReactNode }).children);
  return '';
}

async function copyText(text: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  const copied = document.execCommand('copy');
  area.remove();
  if (!copied) throw new Error('copy_failed');
}

/** Small copy control shared by code blocks and message headers. */
export function CopyButton({ text, label, copiedLabel, className }: {
  text: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
}) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const shown = copied ? (copiedLabel ?? t('chat.copied')) : (label ?? t('chat.copy'));
  return (
    <button
      type="button"
      title={shown}
      aria-label={shown}
      className={cx('inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-ink-400 transition-colors hover:bg-ink-700 hover:text-ink-100', className)}
      onClick={(event) => {
        event.preventDefault();
        void copyText(text).then(() => {
          setCopied(true);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => setCopied(false), 1600);
        }).catch(() => { setCopied(false); });
      }}
    >
      {copied ? <IconCheck size={13} /> : <IconCopy size={13} />}
      <span>{shown}</span>
    </button>
  );
}

function CodeBlock({ code, language }: { code: string; language?: string }) {
  const t = useT();
  return (
    <div className="my-3 overflow-hidden rounded-lg border border-ink-700 bg-ink-950">
      <div className="flex items-center justify-between gap-2 border-b border-ink-700 bg-ink-900/70 px-3 py-1.5">
        <span className="font-mono text-[10px] tracking-wide text-ink-400 uppercase">{language || t('chat.code')}</span>
        <CopyButton text={code} label={t('chat.copyCode')} copiedLabel={t('chat.copied')} />
      </div>
      <pre className="max-h-[30rem] overflow-auto p-3 text-xs leading-relaxed"><code className="font-mono text-ink-100">{code}</code></pre>
    </div>
  );
}

function PreBlock({ children }: { children?: ReactNode }) {
  const first = Array.isArray(children) ? children[0] : children;
  const props = isValidElement(first) ? (first.props as { className?: string; children?: ReactNode }) : {};
  const language = /(?:^|\s)language-([\w+-]+)/.exec(props.className || '')?.[1];
  return <CodeBlock code={textOf(props.children ?? children).replace(/\n$/, '')} language={language} />;
}

function Paragraph({ children }: { children?: ReactNode }) {
  return <p className="my-2 leading-relaxed first:mt-0 last:mb-0">{children}</p>;
}

function Heading({ children, level }: { children?: ReactNode; level: 1 | 2 | 3 | 4 | 5 | 6 }) {
  const size = level === 1 ? 'text-xl' : level === 2 ? 'text-lg' : level === 3 ? 'text-base' : 'text-sm';
  const Tag = `h${level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
  return <Tag className={cx('mt-4 mb-2 font-semibold text-ink-100 first:mt-0', size)}>{children}</Tag>;
}

function UnorderedList({ children }: { children?: ReactNode }) {
  return <ul className="my-2 list-disc space-y-1 pl-5">{children}</ul>;
}
function OrderedList({ children }: { children?: ReactNode }) {
  return <ol className="my-2 list-decimal space-y-1 pl-5">{children}</ol>;
}
function ListItem({ children }: { children?: ReactNode }) {
  return <li className="leading-relaxed">{children}</li>;
}
function Quote({ children }: { children?: ReactNode }) {
  return <blockquote className="my-2 border-l-2 border-brand-400/50 pl-3 text-ink-300 italic">{children}</blockquote>;
}
function Link({ href, children }: { href?: string; children?: ReactNode }) {
  const external = typeof href === 'string' && /^https?:\/\//i.test(href);
  return (
    <a
      href={href}
      className="text-brand-300 underline decoration-brand-400/40 underline-offset-2 hover:decoration-brand-400"
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
    >
      {children}
    </a>
  );
}
function Image({ src, alt }: { src?: string; alt?: string }) {
  if (!src) return null;
  return <img src={src} alt={alt || ''} loading="lazy" referrerPolicy="no-referrer" className="my-3 max-w-full rounded-lg border border-ink-700" />;
}
function Table({ children }: { children?: ReactNode }) {
  return <div className="my-3 overflow-x-auto rounded-lg border border-ink-700"><table className="w-full border-collapse text-left text-sm">{children}</table></div>;
}
function TableHead({ children }: { children?: ReactNode }) { return <thead className="bg-ink-900/80">{children}</thead>; }
function TableBody({ children }: { children?: ReactNode }) { return <tbody>{children}</tbody>; }
function TableRow({ children }: { children?: ReactNode }) { return <tr className="border-b border-ink-700 last:border-0">{children}</tr>; }
function TableCell({ children, head }: { children?: ReactNode; head?: boolean }) {
  const Tag = head ? 'th' : 'td';
  return <Tag className={cx('px-3 py-2 align-top', head && 'font-semibold text-ink-200')}>{children}</Tag>;
}
function HorizontalRule() { return <hr className="my-4 border-ink-700" />; }
function InlineCode({ children }: { children?: ReactNode }) {
  return <code className="rounded bg-ink-800 px-1 py-0.5 font-mono text-[0.85em] text-brand-200">{children}</code>;
}

const COMPONENTS: Components = {
  p: Paragraph,
  h1: ({ children }) => <Heading level={1}>{children}</Heading>,
  h2: ({ children }) => <Heading level={2}>{children}</Heading>,
  h3: ({ children }) => <Heading level={3}>{children}</Heading>,
  h4: ({ children }) => <Heading level={4}>{children}</Heading>,
  h5: ({ children }) => <Heading level={5}>{children}</Heading>,
  h6: ({ children }) => <Heading level={6}>{children}</Heading>,
  ul: UnorderedList,
  ol: OrderedList,
  li: ListItem,
  blockquote: Quote,
  a: Link,
  img: Image,
  table: Table,
  thead: TableHead,
  tbody: TableBody,
  tr: TableRow,
  th: ({ children }) => <TableCell head>{children}</TableCell>,
  td: TableCell,
  hr: HorizontalRule,
  pre: PreBlock,
  code: InlineCode,
};

export function ChatMarkdown({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cx('chat-markdown min-w-0 text-[0.98rem] leading-7 break-words text-ink-100 sm:text-[1.01rem]', className)}>
      <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={COMPONENTS}>{text}</ReactMarkdown>
    </div>
  );
}
