import type { WorkPermission } from '../../shared/workbench.ts';
import { useT } from '../i18n/index.ts';

interface Props {
  permission: WorkPermission;
  /** True while any reply/access request from this screen is in flight. */
  disabled?: boolean;
  /** True when OpenCode reports the request as coming from a subagent. */
  fromSubagent?: boolean;
  /** True when this root session has fullAccess; individual actions would race the auto-approval. */
  automatic?: boolean;
  onAllow?: () => void;
  onAllowAll?: () => void;
  onDeny?: () => void;
}

const button = 'rounded-lg border border-ink-600 px-3 py-2 text-sm text-ink-100 hover:bg-ink-700 disabled:cursor-not-allowed disabled:opacity-40';

/** Shared permission card for the work chat and the real OpenCode conversation. */
export function WorkPermissionCard({ permission, disabled = false, fromSubagent = false, automatic = false, onAllow, onAllowAll, onDeny }: Props) {
  const t = useT();
  const patterns = permission.patterns.length ? permission.patterns.join('\n') : '—';
  return (
    <section
      aria-label={`${t('work.permission.title')}: ${permission.permission}`}
      className="rounded-xl border border-state-waiting/50 bg-state-waiting/10 p-3"
    >
      <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold">
        {t('work.permission.title')}: {permission.permission}
        {fromSubagent && (
          <span className="rounded border border-ink-600 px-1.5 py-0.5 font-mono text-[10px] font-normal tracking-wide text-ink-300 uppercase">
            {t('work.permission.subagent')}
          </span>
        )}
      </h3>
      <pre className="my-2 max-h-40 overflow-auto whitespace-pre-wrap break-all text-xs">{patterns}</pre>
      {automatic ? (
        <p role="status" className="text-[11px] leading-snug text-state-waiting">{t('work.permission.automatic')}</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={disabled} className={button} onClick={onAllow}>
              {t('work.permission.once')}
            </button>
            {onAllowAll && <button type="button" disabled={disabled} className={button} title={t('work.permission.allHint')} onClick={onAllowAll}>
              {t('work.permission.all')}
            </button>}
            <button type="button" disabled={disabled} className={button} onClick={onDeny}>
              {t('work.permission.deny')}
            </button>
          </div>
          {onAllowAll && <p className="mt-2 text-[11px] leading-snug text-ink-400">{t('work.permission.allHint')}</p>}
        </>
      )}
    </section>
  );
}
