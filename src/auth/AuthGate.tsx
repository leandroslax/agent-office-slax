import { useEffect, useState, type ReactNode } from 'react';
import { useT } from '../i18n/index.ts';
import { LoginScreen } from './LoginScreen.tsx';

type GateState = 'checking' | 'login' | 'ready';

/** Public login → Office. The static SPA is public; every office API/WS is protected server-side. */
export function AuthGate({ children }: { children: ReactNode }) {
  const t = useT();
  const [state, setState] = useState<GateState>('checking');

  useEffect(() => {
    let active = true;
    fetch('/api/auth/session', { credentials: 'same-origin' })
      .then((response) => {
        if (!active) return;
        setState(response.status === 401 ? 'login' : 'ready');
      })
      .catch(() => { if (active) setState('login'); });
    return () => { active = false; };
  }, []);

  if (state === 'login') {
    return <LoginScreen onSuccess={() => {
      setState('ready');
      if (!window.location.hash || window.location.hash === '#/') window.location.hash = '#/office';
    }} />;
  }

  if (state === 'checking') {
    return (
      <div className="grid min-h-dvh place-items-center bg-[#f5f9ff] text-ink-400">
        <div className="flex flex-col items-center gap-3">
          <img src="/brand/slax-mark.png" alt="" className="h-14 w-14 animate-pulse object-contain" />
          <p className="text-sm">{t('login.checking')}</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
