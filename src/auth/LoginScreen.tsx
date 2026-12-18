import { useState, type FormEvent } from 'react';
import { useT } from '../i18n/index.ts';
import { useOfficeStore } from '../state/store.ts';

const field = 'w-full rounded-xl border border-ink-700 bg-white px-3.5 py-3 text-sm text-ink-100 shadow-sm outline-none transition placeholder:text-ink-500 focus:border-brand-400 focus:ring-4 focus:ring-brand-cyan/15 disabled:opacity-60';

export function LoginScreen({ onSuccess }: { onSuccess: () => void }) {
  const t = useT();
  const locale = useOfficeStore((s) => s.settings.locale);
  const [username, setUsername] = useState('leandro');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!username.trim() || !password || loading) return;
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ username: username.trim(), password }),
      });
      if (!response.ok) {
        setError(t('login.error'));
        return;
      }
      onSuccess();
    } catch {
      setError(t('login.error'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-dvh overflow-hidden bg-[#f5f9ff] text-ink-100">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -top-40 -left-28 h-[30rem] w-[30rem] rounded-full bg-brand-cyan/20 blur-3xl" />
        <div className="absolute top-1/3 -right-32 h-[28rem] w-[28rem] rounded-full bg-brand-pink/15 blur-3xl" />
        <div className="absolute -bottom-52 left-1/3 h-[30rem] w-[30rem] rounded-full bg-brand-orange/10 blur-3xl" />
        <div className="absolute top-10 left-1/2 h-72 w-72 rounded-full bg-brand-green/10 blur-3xl" />
      </div>

      <main className="relative mx-auto grid min-h-dvh w-full max-w-6xl items-center gap-5 px-5 py-5 sm:gap-8 sm:px-8 sm:py-8 lg:grid-cols-[1.08fr_.92fr] lg:gap-12 lg:py-12">
        <section className="flex min-w-0 flex-col items-center text-center lg:items-start lg:text-left">
          <img
            src="/brand/slax-ai-data-services.png"
            alt="Slax AI Data Services"
            className="w-[min(14rem,58vw)] drop-shadow-[0_18px_30px_rgba(2,132,199,0.16)] sm:w-[min(24rem,65vw)] lg:w-[min(29rem,100%)]"
          />
          <p className="mt-1.5 inline-flex items-center gap-2 rounded-full border border-brand-400/20 bg-white/70 px-3 py-1 font-mono text-[10px] font-semibold tracking-[0.22em] text-brand uppercase shadow-sm backdrop-blur sm:mt-2">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-cyan" aria-hidden="true" />
            {t('login.eyebrow')}
          </p>
          <h1 className="mt-3 max-w-2xl text-balance text-xl leading-tight font-semibold tracking-tight text-ink-100 sm:mt-5 sm:text-3xl lg:text-[2.65rem] lg:leading-[1.08]">
            {t('brand.slogan')}
          </h1>
          <p className="mt-4 hidden max-w-xl text-pretty text-sm leading-relaxed text-ink-400 sm:block sm:text-[0.95rem]">
            {locale === 'pt-BR'
              ? 'Agentes de IA trabalhando no seu escritório, com projetos, tarefas, conversas, aprovações e entregas em um só lugar.'
              : 'AI agents working in your office, with projects, tasks, conversations, approvals and deliveries in one place.'}
          </p>
          <ul className="mt-6 hidden w-full max-w-xl gap-2 text-left text-xs text-ink-300 sm:grid sm:grid-cols-3 lg:gap-3">
            {(['login.feature.agents', 'login.feature.data', 'login.feature.control'] as const).map((key, index) => (
              <li key={key} className="flex items-start gap-2 rounded-xl border border-white/70 bg-white/65 px-3 py-2.5 shadow-sm backdrop-blur">
                <span className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${['bg-brand-cyan', 'bg-brand-pink', 'bg-brand-orange'][index]}`} aria-hidden="true" />
                <span>{t(key)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto w-full min-w-0 max-w-md">
          <div className="rounded-[1.75rem] border border-white/80 bg-white/90 p-5 shadow-[0_28px_70px_-30px_rgba(15,23,42,0.38)] backdrop-blur-xl sm:p-7">
            <div className="flex items-center gap-3">
              <img src="/brand/slax-mark.png" alt="" className="h-10 w-10 object-contain" />
              <div>
                <p className="text-sm font-semibold text-ink-100">{t('brand.name')}</p>
                <p className="text-[11px] text-ink-400">{t('login.restricted')}</p>
              </div>
            </div>
            <div className="mt-6">
              <h2 className="text-xl font-semibold tracking-tight text-ink-100 sm:text-2xl">{t('login.title')}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-400">{t('login.subtitle')}</p>
            </div>
            <form onSubmit={(event) => { void submit(event); }} className="mt-5 space-y-3.5">
              <div>
                <label htmlFor="login-user" className="mb-1.5 block text-xs font-medium text-ink-300">{t('login.user')}</label>
                <input id="login-user" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={(event) => setUsername(event.target.value)} className={field} disabled={loading} />
              </div>
              <div>
                <label htmlFor="login-pass" className="mb-1.5 block text-xs font-medium text-ink-300">{t('login.password')}</label>
                <input id="login-pass" name="password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className={field} disabled={loading} autoFocus />
              </div>
              {error && <p role="alert" className="rounded-lg border border-state-error/25 bg-state-error/5 px-3 py-2 text-xs text-state-error">{error}</p>}
              <button
                type="submit"
                disabled={loading || !username.trim() || !password}
                className="brand-bg-gradient mt-1 inline-flex w-full items-center justify-center rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-brand-cyan/20 transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? t('login.submitting') : t('login.submit')}
              </button>
            </form>
            <p className="mt-4 text-center text-[11px] leading-relaxed text-ink-400">{t('brand.slogan')}</p>
          </div>
        </section>
      </main>
    </div>
  );
}
