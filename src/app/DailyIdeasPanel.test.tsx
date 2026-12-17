// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { DailyIdeasPanel } from './DailyIdeasPanel.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
it('shows the saved research with its sources and protects scheduling changes with the API token', async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url, init) => {
    calls.push({ url: String(url), init });
    return Response.json({ enabled: init?.method === 'POST' ? false : true, time: '09:00', timezone: 'America/Sao_Paulo', status: 'idle', token: 'private-token', ideas: [{ day: '2026-12-16', createdAt: 1797422400000, title: 'Uma proposta pesquisada', opportunity: 'Proposta para avaliar', whyNow: 'Sinal recente', audience: 'Uma equipe', mvp: ['Entrevistar', 'Prototipar', 'Validar'], validation: 'Conversar com usuários', caution: 'Interesse técnico não prova demanda', sources: [{ title: 'Fonte recente', url: 'https://github.com/team/project', signal: '123 estrelas', publishedAt: '2026-12-16' }] }] });
  }));
  const container = document.createElement('div'); document.body.appendChild(container); const root = createRoot(container);
  try {
    await act(async () => { root.render(<DailyIdeasPanel onClose={() => {}} />); });
    expect(container.textContent).toContain('Uma proposta pesquisada');
    expect(container.querySelector('a')?.href).toBe('https://github.com/team/project');
    expect(container.textContent).toContain('Nenhum projeto é criado ou executado automaticamente.');
    await act(async () => { (container.querySelector('input[type="checkbox"]') as HTMLInputElement).click(); });
    const request = calls.find(c => c.url === '/api/ideas/settings');
    expect(request?.init?.body).toBe(JSON.stringify({ enabled: false }));
    expect(new Headers(request?.init?.headers).get('x-agent-office-chat')).toBe('private-token');
  } finally { act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); }
});
