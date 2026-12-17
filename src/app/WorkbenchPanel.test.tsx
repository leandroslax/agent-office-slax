// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { WorkbenchInfo, WorkConversation } from '../../shared/workbench.ts';
import { useOfficeStore } from '../state/store.ts';
import { WorkbenchPanel } from './WorkbenchPanel.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let calls: string[];

const info: WorkbenchInfo = {
  enabled: true,
  projects: [{ name: 'demo', createdAt: 1 }],
  sessions: [
    { id: 'ses_old', project: 'demo', title: 'Old thread', createdAt: 1 },
    { id: 'ses_new', project: 'demo', title: 'New thread', createdAt: 2 },
  ],
};
const conversation: WorkConversation = {
  session: { id: 'ses_new', project: 'demo', title: 'New thread', createdAt: 2 },
  status: 'idle',
  messages: [
    { id: 'm1', role: 'user', parts: [{ type: 'text', text: 'Crie uma página.' }] },
    { id: 'm2', role: 'assistant', parts: [{ type: 'text', text: 'Pronto **com sucesso**.\n\n```ts\nconst ok = true;\n```' }], createdAt: 1700000000000 },
  ],
  permissions: [],
  questions: [],
  runs: [],
};

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });

function installFetch() {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const path = new URL(String(input), 'http://localhost').pathname;
    calls.push(path);
    if (path === '/api/workbench') return json(info);
    if (path === '/api/workbench/sessions/ses_new') return json(conversation);
    return json({ error: 'not found' }, 404);
  }));
}

async function render(node: React.ReactNode) {
  await act(async () => { root.render(node); });
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  calls = [];
  useOfficeStore.getState().clearAll();
  useOfficeStore.getState().updateSettings({ locale: 'en' });
  localStorage.setItem('office-workbench-session', 'ses_old');
  installFetch();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it('opens the requested session, renders Markdown, and replaces the old isolation note', async () => {
  await render(<WorkbenchPanel onClose={() => {}} initialSessionId="ses_new" />);
  await vi.waitFor(() => expect(container.textContent).toContain('Pronto'));
  expect(calls).toContain('/api/workbench/sessions/ses_new');
  expect(container.querySelector('.chat-markdown strong')?.textContent).toBe('com sucesso');
  expect(container.querySelector('button[aria-label="Copy code"]')).toBeTruthy();
  expect(container.textContent).toContain('New thread');
  expect(container.textContent).not.toContain('Os projetos deste chat ficam separados');
  expect(container.textContent).toContain('The agent runs on the Linux host');
  expect(container.textContent).toContain('Projects live in /workspace');
});

it('searches the conversation history', async () => {
  await render(<WorkbenchPanel onClose={() => {}} />);
  await vi.waitFor(() => expect(container.textContent).toContain('New thread'));
  const search = container.querySelector('input[aria-label="Search conversations"]') as HTMLInputElement;
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    setter?.call(search, 'old');
    search.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await vi.waitFor(() => expect(container.textContent).toContain('Old thread'));
  await vi.waitFor(() => expect(container.textContent).not.toContain('New thread'));
});
