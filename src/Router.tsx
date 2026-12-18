/**
 * Hash router for the office entry. The public login screen is rendered by AuthGate;
 * after authentication the office app is the only screen.
 */
import { lazy, Suspense, useEffect, useState } from 'react';
import { translate } from './i18n/index.ts';
import { useOfficeStore, type DataMode } from './state/store.ts';

const OfficeApp = lazy(() => import('./app/OfficeApp.tsx'));

export interface Route {
  mode: DataMode;
}

export const IS_PAGES_BUILD = __DEPLOY_TARGET__ === 'pages';

export function parseHash(hash: string): Route {
  const h = hash.replace(/^#/, '');
  const query = h.startsWith('/office') ? (h.split('?')[1] ?? '') : '';
  const params = new URLSearchParams(query);
  const forcedDemo = params.get('demo') === '1' || params.get('mode') === 'demo';
  return { mode: IS_PAGES_BUILD || forcedDemo ? 'demo' : 'live' };
}

export function goToOffice(mode: DataMode = IS_PAGES_BUILD ? 'demo' : 'live'): void {
  window.location.hash = mode === 'demo' ? '#/office?demo=1' : '#/office';
}

function Splash() {
  const locale = useOfficeStore((s) => s.settings.locale);
  return (
    <div className="grid h-dvh place-items-center bg-ink-950 text-ink-300">
      <span className="flex items-center gap-2 font-mono text-sm">
        <img src="/brand/slax-mark.png" alt="" className="h-7 w-7 object-contain" />
        <span className="text-brand">&gt;</span> {translate(locale, 'app.splash.loading')}<span className="animate-pulse">_</span>
      </span>
    </div>
  );
}

export function Router() {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));

  useEffect(() => {
    const onHash = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  return (
    <Suspense fallback={<Splash />}>
      <OfficeApp key={route.mode} mode={route.mode} />
    </Suspense>
  );
}
