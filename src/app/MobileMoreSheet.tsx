import { useEffect } from 'react';
import type { DataMode } from '../state/store.ts';
import { useOfficeStore } from '../state/store.ts';
import { useT } from '../i18n/index.ts';
import { IS_PAGES_BUILD, goToOffice } from '../Router.tsx';
import { IconClose } from './icons.tsx';
import { LogoMark } from './icons.tsx';
import { Segmented } from './ui.tsx';

interface Props {
  open: boolean;
  onClose: () => void;
  mode: DataMode;
  fullscreen: { supported: boolean; active: boolean; toggle: () => void };
  onOpenCoordination?: () => void;
  onOpenAlex?: () => void;
  onOpenIdeas?: () => void;
  onOpenSoftwareHouse?: () => void;
  onOpenWorkbench?: () => void;
}

/** The "Mais" sheet: every top-bar action available on phones, plus theme/language/logout. */
export function MobileMoreSheet({ open, onClose, mode, fullscreen, onOpenCoordination, onOpenAlex, onOpenIdeas, onOpenSoftwareHouse, onOpenWorkbench }: Props) {
  const t = useT();
  const locale = useOfficeStore((s) => s.settings.locale);
  const theme = useOfficeStore((s) => s.settings.theme);
  const updateSettings = useOfficeStore((s) => s.updateSettings);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const logout = async () => {
    try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }); } catch { /* reload clears the view */ }
    window.location.reload();
  };
  const run = (action?: () => void) => { onClose(); action?.(); };

  return (
    <div className="fixed inset-0 z-[100] lg:hidden" role="dialog" aria-modal="true" aria-label={t('app.mobile.more')} onClick={onClose}>
      <div className="absolute inset-0 bg-ink-950/60 backdrop-blur-[3px]" />
      <div className="absolute inset-x-0 bottom-0 max-h-[90dvh] overflow-y-auto rounded-t-[1.75rem] border-t border-ink-700 bg-ink-900 px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl shadow-ink-300/40" onClick={(event) => event.stopPropagation()}>
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-ink-600" aria-hidden="true" />
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <LogoMark size={32} />
            <span className="truncate text-sm font-semibold text-ink-100">{t('brand.name')}</span>
          </div>
          <button type="button" onClick={onClose} aria-label={t('app.close')} className="rounded-full p-2 text-ink-400 hover:bg-ink-800 hover:text-ink-100">
            <IconClose size={18} />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {onOpenCoordination && mode === 'live' && <button type="button" onClick={() => run(onOpenCoordination)} className="rounded-xl border border-brand-400/30 bg-brand-400/5 px-3 py-3 text-left text-sm font-semibold text-brand-700">Central de projetos</button>}
          {onOpenAlex && mode === 'live' && <button type="button" onClick={() => run(onOpenAlex)} className="brand-bg-gradient rounded-xl px-3 py-3 text-left text-sm font-semibold text-white">Perguntar ao Alex</button>}
          {onOpenIdeas && mode === 'live' && <button type="button" onClick={() => run(onOpenIdeas)} className="rounded-xl border border-brand-orange/25 bg-brand-orange/5 px-3 py-3 text-left text-sm font-semibold text-brand-orange">{locale === 'pt-BR' ? 'Ideia do dia' : 'Daily idea'}</button>}
          {onOpenWorkbench && mode === 'live' && <button type="button" onClick={() => run(onOpenWorkbench)} className="rounded-xl border border-brand-cyan/25 bg-brand-cyan/5 px-3 py-3 text-left text-sm font-semibold text-brand-600">{locale === 'pt-BR' ? 'Chat de trabalho' : 'Work chat'}</button>}
          {onOpenSoftwareHouse && mode === 'live' && <button type="button" onClick={() => run(onOpenSoftwareHouse)} className="rounded-xl border border-brand-pink/25 bg-brand-pink/5 px-3 py-3 text-left text-sm font-semibold text-brand-pink">Software House</button>}
        </div>
        <div className="mt-4 space-y-3 border-t border-ink-700 pt-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-ink-300">{t('app.mode.label')}</span>
            <Segmented label={t('app.mode.label')} value={mode} onChange={(m) => { onClose(); if (m !== mode) goToOffice(m); }} options={[
              { value: 'live', label: t('app.mode.live'), disabled: IS_PAGES_BUILD },
              { value: 'demo', label: t('app.mode.demo') },
            ]} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-ink-300">{t('app.language')}</span>
            <Segmented label={t('app.language')} value={locale} onChange={(value) => updateSettings({ locale: value as 'en' | 'pt-BR' })} options={[{ value: 'en', label: 'EN', title: 'English' }, { value: 'pt-BR', label: 'PT-BR', title: 'Português (BR)' }]} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-ink-300">{t('app.settings.theme')}</span>
            <Segmented label={t('app.settings.theme')} value={theme} onChange={(value) => updateSettings({ theme: value === 'dark' ? 'dark' : 'light' })} options={[{ value: 'light', label: t('app.settings.theme.light') }, { value: 'dark', label: t('app.settings.theme.dark') }]} />
          </div>
          {fullscreen.supported && (
            <button type="button" onClick={() => { onClose(); fullscreen.toggle(); }} className="flex w-full items-center justify-between rounded-xl border border-ink-700 px-3 py-2.5 text-left text-sm text-ink-300 hover:bg-ink-800">
              {fullscreen.active ? t('app.fullscreen.exit') : t('app.fullscreen.enter')}
            </button>
          )}
          <button type="button" onClick={() => { void logout(); }} className="flex w-full items-center justify-between rounded-xl border border-state-error/20 px-3 py-2.5 text-left text-sm text-state-error hover:bg-state-error/5">
            Sair
          </button>
        </div>
      </div>
    </div>
  );
}
