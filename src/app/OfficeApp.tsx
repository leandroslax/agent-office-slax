/**
 * The 3D office application shell: top bar, demo banner, sidebar (agents / activity),
 * agent detail panel, camera controls, settings and the offline overlay.
 * The 3D scene itself lives in src/office/OfficeCanvas.tsx and reads everything from the store.
 */
import { useCallback, useEffect, useState } from 'react';
import { goToOffice, IS_PAGES_BUILD } from '../Router.tsx';
import { useDataSource } from '../data/useDataSource.ts';
import { useT } from '../i18n/index.ts';
import OfficeCanvas from '../office/OfficeCanvas.tsx';
import { useOfficeStore, type DataMode } from '../state/store.ts';
import { CameraControls } from './CameraControls.tsx';
import { ChatPanel } from './ChatPanel.tsx';
import { DetailPanel } from './DetailPanel.tsx';
import { EnterOfficeButton, FirstPersonHud } from './FirstPersonHud.tsx';
import { useFullscreen, useMediaQuery, useStaleLive } from './hooks.ts';
import { IconArrowUpRight } from './icons.tsx';
import { OfflineOverlay } from './OfflineOverlay.tsx';
import { OfficeApprovals } from './OfficeApprovals.tsx';
import { Sidebar } from './Sidebar.tsx';
import { TopBar, type OpenMenu } from './TopBar.tsx';
import { useKeyboardShortcuts } from './useKeyboardShortcuts.ts';
import { cx } from './ui.tsx';
import { DailyIdeasPanel } from './DailyIdeasPanel.tsx';
import { HomeOfficePanel } from './HomeOfficePanel.tsx';
import { getWorkbenchInfo, workbenchRequest } from '../data/workbench.ts';
import type { WorkSession } from '../../shared/workbench.ts';
import { SoftwareHousePanel } from './SoftwareHousePanel.tsx';
import { openAlexChat } from '../data/software-house.ts';
import { WorkbenchPanel } from './WorkbenchPanel.tsx';
import { MobileNav, type MobileTab } from './MobileNav.tsx';
import { MobileMoreSheet } from './MobileMoreSheet.tsx';

export default function OfficeApp({ mode }: { mode: DataMode }) {
  useDataSource(mode);
  const t = useT();
  const locale = useOfficeStore((s) => s.settings.locale);
  const theme = useOfficeStore((s) => s.settings.theme);
  const sidebarSetting = useOfficeStore((s) => s.settings.sidebarOpen);
  const updateSettings = useOfficeStore((s) => s.updateSettings);
  const selectedKey = useOfficeStore((s) => s.selectedKey);
  const chatOpen = useOfficeStore((s) => (s.chatKey ? !!s.agents[s.chatKey] : false));
  const hasSelection = useOfficeStore((s) => (s.selectedKey ? !!s.agents[s.selectedKey] : false));
  const status = useOfficeStore((s) => s.connection.status);
  const agentCount = useOfficeStore((s) => Object.keys(s.agents).length);
  const stale = useStaleLive();
  const overview = useOfficeStore((s) => s.viewMode === 'overview');

  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [offlineDismissed, setOfflineDismissed] = useState(false);
  const fullscreen = useFullscreen();
  const [workbenchEnabled, setWorkbenchEnabled] = useState(false);
  const [ideasOpen, setIdeasOpen] = useState(false);
  const [softwareHouseOpen, setSoftwareHouseOpen] = useState(false);
  const [workbenchOpen, setWorkbenchOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [coordinationError, setCoordinationError] = useState('');
  const [workbenchSession, setWorkbenchSession] = useState<string | null>(null);
  useEffect(() => {
    if (mode !== 'live') return;
    const controller = new AbortController();
    let initialized = false;
    const load = () => { void fetch('/api/workbench', { signal: controller.signal }).then(r => r.json()).then(v => {
      setWorkbenchEnabled(v.enabled === true);
      if (!v.enabled) return;
      const store = useOfficeStore.getState();
      const projects = v.projects as { name: string; archivedAt?: number }[];
      store.setArchivedProjects((projects || []).filter(p => p.archivedAt).map(p => p.name));
      if (!initialized) {
        initialized = true;
        const active = (projects || []).filter(p => !p.archivedAt);
        const latest = [...(v.sessions || [])].reverse().find(s => !s.hidden && active.some(p => p.name === s.project));
        if (!store.filters.project) store.setFilters({ project: latest?.project || active[0]?.name || null, session: null });
      }
    }).catch(() => {}); };
    load(); const timer = setInterval(load, 10000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [mode]);

  const sidebarOpen = isDesktop ? sidebarSetting : drawerOpen;
  const toggleSidebar = useCallback(() => {
    if (isDesktop) updateSettings({ sidebarOpen: !useOfficeStore.getState().settings.sidebarOpen });
    else setDrawerOpen((o) => !o);
  }, [isDesktop, updateSettings]);

  const closeDetail = useCallback(() => {
    const s = useOfficeStore.getState();
    s.follow(null);
    s.select(null);
  }, []);

  const closeChat = useCallback(() => useOfficeStore.getState().closeChat(), []);
  const closeWorkbench = useCallback(() => {
    setWorkbenchOpen(false);
    setWorkbenchSession(null);
  }, []);
  const openWorkbench = useCallback((sessionId: string | null = null) => {
    const store = useOfficeStore.getState();
    if (store.chatKey) store.closeChat();
    setWorkbenchSession(sessionId);
    setWorkbenchOpen(true);
  }, []);

  const openCoordination = useCallback(async () => {
    setCoordinationError('');
    try {
      const info = await getWorkbenchInfo(true);
      const session = await workbenchRequest<WorkSession>('/coordination', { token: info.token, body: {} });
      openWorkbench(session.id);
    } catch (e) { setCoordinationError((e as Error).message || 'Não foi possível abrir a Central.'); }
  }, [openWorkbench]);

  const openSoftwareHouseChat = useCallback((sessionId: string) => {
    setSoftwareHouseOpen(false);
    openWorkbench(sessionId);
  }, [openWorkbench]);

  const openAlex = useCallback(async () => {
    setCoordinationError('');
    try {
      const session = await openAlexChat();
      setSoftwareHouseOpen(false);
      openWorkbench(session.id);
    } catch (e) { setCoordinationError((e as Error).message || 'Não foi possível abrir o chat com Alex.'); }
  }, [openWorkbench]);

  const onEscape = useCallback(() => {
    if (moreOpen) { setMoreOpen(false); return; }
    if (softwareHouseOpen) { setSoftwareHouseOpen(false); return; }
    if (ideasOpen) { setIdeasOpen(false); return; }
    if (workbenchOpen) return closeWorkbench();
    const st = useOfficeStore.getState();
    if (st.chatKey) return st.closeChat();
    if (st.viewMode !== 'overview') return st.setView('overview');
    if (openMenu) return setOpenMenu(null);
    if (!isDesktop && drawerOpen) return setDrawerOpen(false);
    closeDetail();
  }, [openMenu, isDesktop, drawerOpen, closeDetail, softwareHouseOpen, workbenchOpen, closeWorkbench, ideasOpen, moreOpen]);

  useKeyboardShortcuts({ toggleSidebar, toggleFullscreen: fullscreen.toggle, onEscape });

  // Re-show the offline card whenever the connection comes back and drops again.
  useEffect(() => {
    if (status === 'open') setOfflineDismissed(false);
  }, [status]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const prev = document.title;
    document.title = `${t('brand.name')} — ${mode === 'demo' ? t('app.mode.demo') : t('app.mode.live')}`;
    return () => {
      document.title = prev;
    };
  }, [mode, t]);

  const closeAllPanels = useCallback(() => {
    closeDetail();
    closeChat();
    closeWorkbench();
    setSoftwareHouseOpen(false);
    setIdeasOpen(false);
    setDrawerOpen(false);
    setMoreOpen(false);
    useOfficeStore.getState().setView('overview');
  }, [closeDetail, closeChat, closeWorkbench]);
  const openMobileAgents = useCallback(() => {
    closeDetail(); closeChat(); closeWorkbench();
    setSoftwareHouseOpen(false); setIdeasOpen(false); setMoreOpen(false);
    setDrawerOpen(true);
  }, [closeDetail, closeChat, closeWorkbench]);
  const openMobileCompany = useCallback(() => {
    if (!workbenchEnabled) return;
    closeDetail(); closeChat(); setWorkbenchOpen(false); setIdeasOpen(false); setDrawerOpen(false); setMoreOpen(false);
    setSoftwareHouseOpen(true);
  }, [workbenchEnabled, closeDetail, closeChat]);
  const openMobileChat = useCallback(() => {
    if (!workbenchEnabled) return;
    closeDetail(); setSoftwareHouseOpen(false); setIdeasOpen(false); setDrawerOpen(false); setMoreOpen(false);
    openWorkbench();
  }, [workbenchEnabled, closeDetail, openWorkbench]);
  const mobileActive: MobileTab = moreOpen ? 'more' : softwareHouseOpen ? 'company' : workbenchOpen ? 'chat' : drawerOpen ? 'agents' : 'office';

  const showOffline = mode === 'live' && (status === 'offline' || status === 'reconnecting') && agentCount === 0 && !offlineDismissed;

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-ink-950 text-ink-100">
      {mode === 'demo' && <DemoBanner />}
      {coordinationError && <p role="alert" className="bg-ink-900 px-4 py-2 text-sm text-state-waiting">{coordinationError}</p>}
      <TopBar
        mode={mode}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={toggleSidebar}
        openMenu={openMenu}
        setOpenMenu={setOpenMenu}
        fullscreen={fullscreen}
        onOpenCoordination={workbenchEnabled ? () => { void openCoordination(); } : undefined}
        onOpenSoftwareHouse={workbenchEnabled ? () => setSoftwareHouseOpen(true) : undefined}
        onOpenAlex={workbenchEnabled ? () => { void openAlex(); } : undefined}
        onOpenIdeas={workbenchEnabled ? () => setIdeasOpen(true) : undefined}
        onOpenWorkbench={workbenchEnabled ? () => openWorkbench() : undefined}
      />

      <div className="relative flex min-h-0 flex-1">
        <Sidebar mode={mode} open={sidebarOpen} docked={isDesktop} onClose={() => setDrawerOpen(false)} />

        <main className="relative min-w-0 flex-1 overflow-hidden" aria-label={t('app.office.label')}>
          <OfficeCanvas variant="app" className="absolute inset-0 h-full w-full" />

          {mode === 'demo' && (
            <span
              className="pointer-events-none absolute top-3 left-3 rounded border border-dashed border-state-waiting/60 bg-ink-950/70 px-1.5 py-0.5 font-mono text-[10px] tracking-wide text-state-waiting uppercase"
              aria-hidden="true"
            >
              {t('app.demo.watermark')}
            </span>
          )}

          {stale && (
            <span
              role="status"
              className="pointer-events-none absolute top-3 left-3 z-10 inline-flex items-center gap-1.5 rounded border border-state-error/60 bg-ink-950/80 px-1.5 py-0.5 font-mono text-[10px] tracking-wide text-state-error uppercase"
              title={t('app.stale.title')}
            >
              <span className="inline-flex size-1.5 rounded-full bg-state-error" aria-hidden="true" />
              {t('app.stale.chip')}
              <span className="sr-only">: {t('app.stale.title')}</span>
            </span>
          )}

          {showOffline && <OfflineOverlay onDismiss={() => setOfflineDismissed(true)} />}

          <OfficeApprovals enabled={workbenchEnabled && mode === 'live'} />
          {mode === 'live' && <HomeOfficePanel />}

          {overview && (
            <CameraControls
              className={cx(
                'absolute right-3 bottom-3 z-10',
                // keep clear of the overlay detail panel on tablets; hide behind the bottom sheet on phones
                (hasSelection || chatOpen) && 'max-sm:hidden sm:right-[352px] xl:right-3',
              )}
            />
          )}

          {overview && <EnterOfficeButton className="absolute bottom-3 left-3 z-10 max-sm:hidden" />}
          <FirstPersonHud />
        </main>

        {chatOpen ? <ChatPanel onClose={closeChat} onOpenSoftwareHouse={() => { closeChat(); setSoftwareHouseOpen(true); }} onOpenAlex={() => { closeChat(); void openAlex(); }} /> : selectedKey && <DetailPanel onClose={closeDetail} />}
        {ideasOpen && <DailyIdeasPanel onClose={() => setIdeasOpen(false)} />}
        {softwareHouseOpen && <SoftwareHousePanel onClose={() => setSoftwareHouseOpen(false)} onOpenChat={openSoftwareHouseChat} />}
        {workbenchOpen && <WorkbenchPanel initialSessionId={workbenchSession} onClose={closeWorkbench} />}
      </div>
      <MobileNav
        active={mobileActive}
        office={closeAllPanels}
        agents={openMobileAgents}
        company={openMobileCompany}
        chat={openMobileChat}
        more={() => setMoreOpen(true)}
        companyEnabled={workbenchEnabled}
        chatEnabled={workbenchEnabled}
      />
      <MobileMoreSheet
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        mode={mode}
        fullscreen={fullscreen}
        onOpenCoordination={workbenchEnabled ? () => { setMoreOpen(false); void openCoordination(); } : undefined}
        onOpenAlex={workbenchEnabled ? () => { setMoreOpen(false); void openAlex(); } : undefined}
        onOpenIdeas={workbenchEnabled ? () => { setMoreOpen(false); setIdeasOpen(true); } : undefined}
        onOpenSoftwareHouse={workbenchEnabled ? () => { setMoreOpen(false); setSoftwareHouseOpen(true); } : undefined}
        onOpenWorkbench={workbenchEnabled ? () => { setMoreOpen(false); openWorkbench(); } : undefined}
      />
    </div>
  );
}

function DemoBanner() {
  const t = useT();
  // Rendered on every viewport size and never covered: the sidebar drawer is positioned inside
  // the office area (below the top bar) and the phone detail sheet is anchored to the bottom.
  return (
    <div
      role="status"
      className="flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-0.5 bg-state-waiting px-3 py-1 text-center font-mono text-[11px] font-semibold tracking-wider text-ink-950 uppercase"
    >
      <span>{t('demo.badge')}</span>
      <span className="hidden font-normal tracking-normal normal-case opacity-80 md:inline">{t('app.demo.explain')}</span>
      {IS_PAGES_BUILD && (
        <a
          href="#install"
          onClick={(e) => {
            e.preventDefault();
            goToOffice('live');
          }}
          className="inline-flex shrink-0 items-center gap-1 rounded border border-ink-950/40 px-1.5 py-px font-normal tracking-normal normal-case hover:bg-ink-950/10"
        >
          {t('app.demo.getLive')}
          <IconArrowUpRight size={12} />
        </a>
      )}
    </div>
  );
}
