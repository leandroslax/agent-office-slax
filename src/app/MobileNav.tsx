import { useT } from '../i18n/index.ts';
import { IconBuilding, IconChat, IconHome, IconMenu, IconUsers } from './icons.tsx';

export type MobileTab = 'office' | 'agents' | 'company' | 'chat' | 'more';

interface Props {
  active: MobileTab;
  office: () => void;
  agents: () => void;
  company: () => void;
  chat: () => void;
  more: () => void;
  companyEnabled: boolean;
  chatEnabled: boolean;
}

/** App-like mobile tab bar. Hidden on >=1024px where the desktop top bar is used. */
export function MobileNav({ active, office, agents, company, chat, more, companyEnabled, chatEnabled }: Props) {
  const t = useT();
  const item = (tab: MobileTab, label: string, icon: React.ReactNode, onClick: () => void, disabled = false) => {
    const on = active === tab;
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-current={on ? 'page' : undefined}
        aria-label={label}
        className={`relative flex min-h-14 flex-col items-center justify-center gap-1 px-1 text-[10px] font-medium transition-colors disabled:opacity-35 ${on ? 'text-brand' : 'text-ink-400 hover:text-ink-100'}`}
      >
        {on && <span className="absolute top-0 h-0.5 w-7 rounded-b-full bg-brand" aria-hidden="true" />}
        <span aria-hidden="true">{icon}</span>
        <span className="truncate">{label}</span>
      </button>
    );
  };
  return (
    <nav
      aria-label={t('app.mobile.nav')}
      className="relative z-30 shrink-0 border-t border-ink-700 bg-ink-900/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_30px_-16px_rgba(15,23,42,0.35)] backdrop-blur lg:hidden"
    >
      <div className="grid grid-cols-5">
        {item('office', t('app.mobile.office'), <IconHome size={20} />, office)}
        {item('agents', t('app.mobile.agents'), <IconUsers size={20} />, agents)}
        {item('company', t('app.mobile.company'), <IconBuilding size={20} />, company, !companyEnabled)}
        {item('chat', t('app.mobile.chat'), <IconChat size={20} />, chat, !chatEnabled)}
        {item('more', t('app.mobile.more'), <IconMenu size={20} />, more)}
      </div>
    </nav>
  );
}
