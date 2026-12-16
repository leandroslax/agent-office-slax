import { useState } from 'react';
import type { AgentProfile, AgentSnapshot } from '../../shared/protocol.ts';
import { useOfficeStore } from '../state/store.ts';

export function AgentProfileForm({ agent }: { agent: AgentSnapshot }) {
  const pt = useOfficeStore(s => s.settings.locale === 'pt-BR');
  const [open, setOpen] = useState(false), [name, setName] = useState(agent.name);
  const [gender, setGender] = useState<AgentProfile['gender']>(agent.avatarGender || 'auto');
  const [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const save = async (reset = false) => {
    setBusy(true); setMessage('');
    try {
      const info = await (await fetch('/api/personalization', { cache: 'no-store' })).json();
      const response = await fetch('/api/personalization/' + encodeURIComponent(agent.key), { method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-agent-office-chat': info.token },
        body: JSON.stringify(reset ? { reset: true } : { name, gender }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível salvar.');
      setName(result.agent.name); setGender(result.agent.avatarGender || 'auto');
      setMessage(pt ? 'Personalização salva.' : 'Personalization saved.');
    } catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  };
  if (agent.simulated) return null;
  const field = 'mt-1 w-full rounded border border-ink-600 bg-ink-950 px-2 py-2 text-sm';
  return <section className="mb-4 rounded-lg border border-ink-700 p-3" onKeyDown={e => e.stopPropagation()}>
    <button className="text-sm text-brand-300" onClick={() => { setOpen(!open); setName(agent.name); setGender(agent.avatarGender || 'auto'); setMessage(''); }}>{pt ? 'Editar nome e personagem' : 'Edit name and character'}</button>
    {open && <form className="mt-3 space-y-3" onSubmit={e => { e.preventDefault(); void save(); }}>
      <label className="block text-xs text-ink-300">{pt ? 'Nome do agente' : 'Agent name'}<input className={field} value={name} onChange={e => setName(e.target.value)} maxLength={60} required disabled={busy} /></label>
      <label className="block text-xs text-ink-300">{pt ? 'Sexo do personagem (aparência)' : 'Character gender (appearance)'}<select className={field} value={gender} onChange={e => setGender(e.target.value as AgentProfile['gender'])} disabled={busy}><option value="auto">{pt ? 'Automático' : 'Automatic'}</option><option value="female">{pt ? 'Feminino' : 'Female'}</option><option value="male">{pt ? 'Masculino' : 'Male'}</option><option value="neutral">{pt ? 'Neutro' : 'Neutral'}</option></select></label>
      <p className="text-xs text-ink-400">{pt ? 'Salvo para este identificador de agente. Uma nova sessão pode criar outro personagem.' : 'Saved for this agent ID. A new session may create a different character.'}</p>
      <div className="flex gap-2"><button disabled={busy} className="rounded bg-brand-400 px-3 py-2 text-xs font-semibold text-ink-950">{busy ? (pt ? 'Salvando…' : 'Saving…') : (pt ? 'Salvar personagem' : 'Save character')}</button><button type="button" disabled={busy} className="rounded border border-ink-600 px-3 py-2 text-xs" onClick={() => { void save(true); }}>{pt ? 'Usar padrão' : 'Reset'}</button></div>
      {message && <p role="status" className="text-xs text-ink-200">{message}</p>}
    </form>}
  </section>;
}
