import { useEffect, useMemo, useRef, useState } from 'react';
import { goToOffice, IS_PAGES_BUILD } from '../Router.tsx';
import { useT } from '../i18n/index.ts';
import { matchesFilters, useOfficeStore, type DataMode, type Locale } from '../state/store.ts';
import { isActive, secondsUntil } from './format.ts';
import { useNow, useOutsideClick, useRestoreFocus } from './hooks.ts';
import { IconArrowUpRight, IconClose, IconCollapse, IconExpand, IconMenu, IconSettings, IconSidebar, LogoMark } from './icons.tsx';
import { SettingsPopover } from './SettingsPopover.tsx';
import { OfficeWarnings } from './OfficeWarnings.tsx';
import { cx, IconButton, Segmented } from './ui.tsx';

export type OpenMenu = 'settings' | 'liveInfo' | null;

interface TopBarProps {
  mode: DataMode;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  openMenu: OpenMenu;
  setOpenMenu: (m: OpenMenu) => void;
  fullscreen: { supported: boolean; active: boolean; toggle: () => void };
  onOpenWorkbench?: () => void;
  onOpenIdeas?: () => void;
  onOpenCoordination?: () => void;
  onOpenSoftwareHouse?: () => void;
  onOpenAlex?: () => void;
}

export function TopBar({ mode, sidebarOpen, onToggleSidebar, openMenu, setOpenMenu, fullscreen, onOpenWorkbench, onOpenIdeas, onOpenCoordination, onOpenSoftwareHouse, onOpenAlex }: TopBarProps) {
  const t = useT();
  const locale = useOfficeStore((s) => s.settings.locale);
  const theme = useOfficeStore((s) => s.settings.theme);
  const updateSettings = useOfficeStore((s) => s.updateSettings);
  const settingsBtn = useRef<HTMLDivElement>(null);
  const settingsPanel = useRef<HTMLDivElement>(null);
  const modeWrap = useRef<HTMLDivElement>(null);
  const liveInfoPanel = useRef<HTMLDivElement>(null);
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => {
    if (!navOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setNavOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navOpen]);

  const logout = async () => {
    try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }); } catch { /* reload still clears the view */ }
    window.location.reload();
  };
  const closeThen = (action?: () => void) => { setNavOpen(false); action?.(); };

  useOutsideClick([settingsBtn, settingsPanel], openMenu === 'settings', () => setOpenMenu(null));
  useOutsideClick([modeWrap, liveInfoPanel], openMenu === 'liveInfo', () => setOpenMenu(null));

  const onMode = (m: DataMode) => {
    if (m === mode) return;
    if (m === 'live' && IS_PAGES_BUILD) {
      setOpenMenu(openMenu === 'liveInfo' ? null : 'liveInfo');
      return;
    }
    goToOffice(m);
  };

  return (
    <header className="relative z-50 flex h-14 shrink-0 items-center gap-2 border-b border-ink-700 bg-ink-950 px-2 sm:gap-3 sm:px-3">
      <IconButton
        className="hidden lg:grid"
        label={sidebarOpen ? t('app.sidebar.hide') : t('app.sidebar.show')}
        shortcut="["
        onClick={onToggleSidebar}
        active={sidebarOpen}
        expanded={sidebarOpen}
        controls="office-sidebar"
      >
        <IconSidebar />
      </IconButton>

      <a
        href="#/office"
        onClick={(e) => {
          e.preventDefault();
          goToOffice();
          setNavOpen(false);
        }}
        className="flex min-w-0 items-center gap-2 rounded-md px-1 py-1"
        aria-label={t('app.backToSite')}
        title={t('app.backToSite')}
      >
        <LogoMark />
        <span className="hidden truncate text-sm font-semibold tracking-tight text-ink-100 sm:inline">{t('brand.name')}</span>
      </a>

      <ConnectionIndicator mode={mode} />

      <div className="min-w-0 flex-1" />

      <AgentCounter />
      {onOpenCoordination && mode === 'live' && <button onClick={onOpenCoordination} aria-label="Central de projetos" className="hidden xl:inline-flex shrink-0 rounded-lg border border-brand-400/50 px-2 py-2 text-xs font-semibold text-brand-300"><span className="sm:hidden">Central</span><span className="hidden sm:inline">Central de projetos</span></button>}
      {onOpenSoftwareHouse && mode === 'live' && <button onClick={onOpenSoftwareHouse} aria-label="Abrir AI Software House" className="hidden xl:inline-flex shrink-0 rounded-lg border border-brand-400/60 bg-brand-400/10 px-2 py-2 text-xs font-semibold text-brand-200"><span className="sm:hidden">Empresa</span><span className="hidden sm:inline">Software House</span></button>}
      {onOpenAlex && mode === 'live' && <button onClick={onOpenAlex} aria-label="Perguntar ao Alex" title="Perguntar ao Alex: status, prioridades ou uma nova entrega" className="hidden xl:inline-flex shrink-0 rounded-lg border border-brand bg-brand px-2 py-2 text-xs font-semibold text-ink-950"><span className="hidden xl:inline">Perguntar ao Alex</span><span className="xl:hidden">Alex</span></button>}
      {onOpenIdeas && mode === 'live' && <button onClick={onOpenIdeas} className="hidden xl:inline-flex rounded-lg border border-ink-600 px-3 py-2 text-xs text-brand-300">{locale === 'pt-BR' ? 'Ideia do dia' : 'Daily idea'}</button>}
      {onOpenWorkbench && mode === 'live' && <button onClick={onOpenWorkbench} className="hidden xl:inline-flex rounded-lg border border-brand-400/40 bg-brand-400/10 px-3 py-2 text-xs font-semibold text-brand-300">{locale === 'pt-BR' ? 'Chat de trabalho' : 'Work chat'}</button>}

      <div ref={modeWrap} className="hidden xl:block">
        <Segmented
          label={t('app.mode.label')}
          value={mode}
          onChange={onMode}
          describedBy={IS_PAGES_BUILD ? 'office-live-unavailable' : undefined}
          options={[
            // On GitHub Pages live mode cannot be selected: the option is announced as
            // unavailable and a click opens the explanation below instead.
            { value: 'live', label: t('app.mode.live'), title: IS_PAGES_BUILD ? t('app.mode.liveUnavailable') : t('app.mode.liveTitle'), disabled: IS_PAGES_BUILD },
            { value: 'demo', label: t('app.mode.demo'), title: t('app.mode.demoTitle') },
          ]}
        />
        {IS_PAGES_BUILD && (
          <span id="office-live-unavailable" className="sr-only">
            {t('app.mode.liveUnavailable')}
          </span>
        )}
      </div>
      {openMenu === 'liveInfo' && (
        // Anchored to the header (like the settings popover) so it never overflows narrow phones.
        <div ref={liveInfoPanel} className="absolute right-2 top-full z-50 mt-2 sm:right-3">
          <LiveInfoDialog onClose={() => setOpenMenu(null)} />
        </div>
      )}

      <div className="hidden xl:block">
        <Segmented<Locale>
          label={t('app.language')}
          value={locale}
          onChange={(l) => updateSettings({ locale: l })}
          options={[
            { value: 'en', label: 'EN', title: 'English' },
            { value: 'pt-BR', label: 'PT-BR', title: 'Português (BR)' },
          ]}
        />
      </div>

      {fullscreen.supported && (
        <IconButton
          className="hidden xl:grid"
          label={fullscreen.active ? t('app.fullscreen.exit') : t('app.fullscreen.enter')}
          shortcut="Shift+F"
          onClick={fullscreen.toggle}
          pressed={fullscreen.active}
        >
          {fullscreen.active ? <IconCollapse /> : <IconExpand />}
        </IconButton>
      )}

      <OfficeWarnings mode={mode} />

      <div ref={settingsBtn}>
        <IconButton
          label={t('app.settings.title')}
          onClick={() => setOpenMenu(openMenu === 'settings' ? null : 'settings')}
          active={openMenu === 'settings'}
          expanded={openMenu === 'settings'}
          controls="office-settings"
        >
          <IconSettings />
        </IconButton>
      </div>
      <button
        type="button"
        onClick={() => setNavOpen(true)}
        aria-label="Abrir menu"
        title="Menu"
        className="hidden h-9 w-9 items-center justify-center rounded-lg border border-ink-700 bg-ink-900/70 text-ink-300 hover:bg-brand-400/10 hover:text-brand-600 lg:inline-flex xl:hidden"
      >
        <IconMenu size={18} />
      </button>
      {openMenu === 'settings' && (
        <div ref={settingsPanel} className="absolute right-2 top-full z-50 mt-2 sm:right-3">
          <SettingsPopover onClose={() => setOpenMenu(null)} />
        </div>
      )}

      {navOpen && (
        <div className="fixed inset-0 z-[80] xl:hidden" role="dialog" aria-modal="true" aria-label="Menu do escritório" onClick={() => setNavOpen(false)}>
          <div className="absolute inset-0 bg-ink-950/55 backdrop-blur-[2px]" />
          <div className="absolute inset-x-0 bottom-0 max-h-[90dvh] overflow-y-auto rounded-t-[1.75rem] border-t border-ink-700 bg-ink-900 p-4 shadow-2xl shadow-ink-300/40" onClick={(event) => event.stopPropagation()}>
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-ink-600" aria-hidden="true" />
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                <LogoMark size={32} />
                <span className="truncate text-sm font-semibold text-ink-100">{t('brand.name')}</span>
              </div>
              <button type="button" onClick={() => setNavOpen(false)} aria-label={t('app.close')} className="rounded-full p-2 text-ink-400 hover:bg-ink-800 hover:text-ink-100">
                <IconClose size={18} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {onOpenCoordination && mode === 'live' && <button type="button" onClick={() => closeThen(onOpenCoordination)} className="rounded-xl border border-brand-400/30 bg-brand-400/5 px-3 py-3 text-left text-sm font-semibold text-brand-700">Central de projetos</button>}
              {onOpenSoftwareHouse && mode === 'live' && <button type="button" onClick={() => closeThen(onOpenSoftwareHouse)} className="rounded-xl border border-brand-pink/25 bg-brand-pink/5 px-3 py-3 text-left text-sm font-semibold text-brand-pink">Software House</button>}
              {onOpenAlex && mode === 'live' && <button type="button" onClick={() => closeThen(onOpenAlex)} className="brand-bg-gradient rounded-xl px-3 py-3 text-left text-sm font-semibold text-white">Perguntar ao Alex</button>}
              {onOpenIdeas && mode === 'live' && <button type="button" onClick={() => closeThen(onOpenIdeas)} className="rounded-xl border border-brand-orange/25 bg-brand-orange/5 px-3 py-3 text-left text-sm font-semibold text-brand-orange">{locale === 'pt-BR' ? 'Ideia do dia' : 'Daily idea'}</button>}
              {onOpenWorkbench && mode === 'live' && <button type="button" onClick={() => closeThen(onOpenWorkbench)} className="rounded-xl border border-brand-cyan/25 bg-brand-cyan/5 px-3 py-3 text-left text-sm font-semibold text-brand-600">{locale === 'pt-BR' ? 'Chat de trabalho' : 'Work chat'}</button>}
            </div>
            <div className="mt-4 space-y-3 border-t border-ink-700 pt-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-ink-300">{t('app.mode.label')}</span>
                <Segmented label={t('app.mode.label')} value={mode} onChange={(m) => { closeThen(); onMode(m); }} options={[
                  { value: 'live', label: t('app.mode.live'), title: IS_PAGES_BUILD ? t('app.mode.liveUnavailable') : t('app.mode.liveTitle'), disabled: IS_PAGES_BUILD },
                  { value: 'demo', label: t('app.mode.demo'), title: t('app.mode.demoTitle') },
                ]} />
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-ink-300">{t('app.language')}</span>
                <Segmented<Locale> label={t('app.language')} value={locale} onChange={(l) => updateSettings({ locale: l })} options={[{ value: 'en', label: 'EN', title: 'English' }, { value: 'pt-BR', label: 'PT-BR', title: 'Português (BR)' }]} />
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-ink-300">{t('app.settings.theme')}</span>
                <Segmented<'light' | 'dark'>
                  label={t('app.settings.theme')}
                  value={theme}
                  onChange={(theme) => updateSettings({ theme })}
                  options={[{ value: 'light', label: t('app.settings.theme.light') }, { value: 'dark', label: t('app.settings.theme.dark') }]}
                />
              </div>
              {fullscreen.supported && (
                <button type="button" onClick={() => { setNavOpen(false); fullscreen.toggle(); }} className="flex w-full items-center justify-between rounded-xl border border-ink-700 px-3 py-2.5 text-left text-sm text-ink-300 hover:bg-ink-800">
                  {fullscreen.active ? t('app.fullscreen.exit') : t('app.fullscreen.enter')}
                </button>
              )}
              <button type="button" onClick={() => { void logout(); }} className="flex w-full items-center justify-between rounded-xl border border-state-error/20 px-3 py-2.5 text-left text-sm text-state-error hover:bg-state-error/5">
                Sair
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

function LiveInfoDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  // Focus moves in on open and back to the Live option on close.
  useRestoreFocus(true);
  useEffect(() => {
    root.current?.querySelector<HTMLElement>('button')?.focus();
  }, []);
  return (
    <div
      ref={root}
      role="dialog"
      aria-label={t('app.mode.liveUnavailableTitle')}
      className="w-[min(18rem,calc(100vw-1rem))] rounded-lg border border-ink-700 bg-ink-900 p-4 shadow-2xl shadow-black/60"
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <p className="font-mono text-xs text-brand">&gt; {t('app.mode.liveUnavailableTitle')}</p>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('app.close')}
          className="-mt-1 -mr-1 rounded p-1 text-ink-300 hover:text-ink-100"
        >
          <IconClose size={14} />
        </button>
      </div>
      <p className="text-sm text-ink-200">{t('app.mode.liveUnavailable')}</p>
      <button
        type="button"
        onClick={() => { goToOffice('live'); onClose(); }}
        className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-brand/50 px-2.5 py-1.5 text-sm text-brand hover:bg-brand/10"
      >
        {t('app.mode.getStarted')}
        <IconArrowUpRight size={14} />
      </button>
    </div>
  );
}

function ConnectionIndicator({ mode }: { mode: DataMode }) {
  const t = useT();
  const connection = useOfficeStore((s) => s.connection);
  const now = useNow(1000);

  if (mode === 'demo') {
    return (
      <span
        className="inline-flex shrink-0 items-center gap-1.5 rounded border border-dashed border-state-waiting/60 px-1.5 py-1 font-mono text-[11px] text-state-waiting"
        title={t('demo.badge')}
      >
        [{t('app.conn.demoTag')}]<span className="hidden lg:inline">{t('app.conn.simulated')}</span>
      </span>
    );
  }

  const secs = secondsUntil(connection.nextRetryAt, now);
  let dot = 'bg-state-waiting';
  let label: string;
  /** Status word only (no countdown): the only text inside the live region. */
  let status: string;
  let pulse = false;
  switch (connection.status) {
    case 'open':
      dot = 'bg-brand';
      label = status = t('app.conn.connected');
      pulse = true;
      break;
    case 'reconnecting':
      status = t('app.conn.reconnecting');
      label = connection.nextRetryAt ? t('app.conn.reconnectingIn', { s: secs }) : status;
      break;
    case 'offline':
      dot = 'bg-state-error';
      status = t('app.conn.offline');
      label = connection.nextRetryAt ? t('app.conn.offlineRetry', { s: secs }) : status;
      break;
    default:
      label = status = t('app.conn.connecting');
      pulse = true;
  }

  return (
    <span
      className="inline-flex min-w-0 shrink items-center gap-1.5 rounded border border-ink-700 px-1.5 py-1 font-mono text-[11px] text-ink-200"
      title={connection.serverVersion ? `${label} · v${connection.serverVersion}` : label}
    >
      <span className="relative inline-flex size-2 shrink-0" aria-hidden="true">
        {pulse && <span className={cx('absolute inset-0 animate-ping rounded-full opacity-50', dot)} />}
        <span className={cx('relative inline-flex size-2 rounded-full', dot)} />
      </span>
      {connection.status === 'open' && (
        <span className="text-brand" aria-hidden="true">
          [{t('app.conn.liveTag')}]
        </span>
      )}
      {/* The countdown changes every second, so it stays out of the live region. */}
      <span className={cx('truncate', connection.status === 'open' && 'hidden md:inline')} aria-hidden="true">
        {label}
      </span>
      <span role="status" className="sr-only">
        {status}
      </span>
    </span>
  );
}

function AgentCounter() {
  const t = useT();
  const agents = useOfficeStore((s) => s.agents);
  const filters = useOfficeStore(s => s.filters);
  const archived = useOfficeStore(s => s.archivedProjects);
  const { active, total, home } = useMemo(() => {
    const list = Object.values(agents).filter(a => !archived.includes(a.projectName || '') && matchesFilters(a, filters));
    return { active: list.filter((a) => isActive(a.state)).length, total: list.length, home: list.filter((a) => a.workplace === 'home').length };
  }, [agents, filters, archived]);
  const full = `${t('app.counter', { active, total })}${home ? ` · ${t('app.homeOfficeCount', { count: home })}` : ''}`;
  return (
    <span className="shrink-0 font-mono text-[11px] text-ink-300" title={full} aria-label={full}>
      <span className="hidden md:inline">{full}</span>
      <span className="md:hidden" aria-hidden="true">
        <span className="text-brand">{active}</span>/{total}
      </span>
    </span>
  );
}
