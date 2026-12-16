// @vitest-environment jsdom
/**
 * End-to-end UI wiring for the OpenCode integration:
 *  - the agent "Talk" panel is a real workbench conversation (not the side chat);
 *  - permissions are actionable on the main screen and in the chat;
 *  - "Allow everything" toggles the root session's revocable full access.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentSnapshot } from '../../shared/protocol.ts';
import type { WorkApprovalSession, WorkbenchApprovals, WorkbenchInfo, WorkConversation, WorkPermission } from '../../shared/workbench.ts';
import { resetWorkbenchInfo } from '../data/workbench.ts';
import { useOfficeStore } from '../state/store.ts';
import { ChatPanel } from './ChatPanel.tsx';
import { OfficeApprovals } from './OfficeApprovals.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const token = 'a'.repeat(48);
const key = 'opencode:ses_1';
let container: HTMLDivElement;
let root: Root;
let fullAccess = false;
let requests: { path: string; method: string; body: unknown; headers: Headers }[];
let pendingPermission = true;

function agent(over: Partial<AgentSnapshot> = {}): AgentSnapshot {
  return {
    key, provider: 'opencode', kind: 'main', sessionId: 'ses_1', shortId: 'ses_1', name: 'Ada', color: '#77DD77',
    deskIndex: 0, state: 'idle' as AgentSnapshot['state'], stateSince: 0, createdAt: 0, lastEventAt: 0,
    toolCount: 0, errorCount: 0, recent: [], simulated: false, projectName: 'demo', ...over,
  };
}

const permission = (): WorkPermission => ({ id: 'perm_1', sessionID: 'ses_1', permission: 'bash', patterns: ['npm test'] });

function session() {
  return { id: 'ses_1', project: 'demo', title: 'Validação', createdAt: 1, ...(fullAccess ? { fullAccess: true } : {}) };
}

function conversation(withPermission = pendingPermission): WorkConversation {
  return {
    session: session(),
    status: 'idle',
    messages: [
      { id: 'msg_user', role: 'user', parts: [{ type: 'text', text: 'Qual o status?' }] },
      { id: 'msg_agent', role: 'assistant', parts: [{ type: 'text', text: 'Estou trabalhando no backend.' }] },
    ],
    permissions: withPermission ? [permission()] : [],
    questions: [],
    runs: [],
  };
}

function info(): WorkbenchInfo {
  return { enabled: true, token, model: 'nvidia/test', projects: [{ name: 'demo', createdAt: 1 }], sessions: [session()] };
}

function approvals(): WorkbenchApprovals {
  const entry: WorkApprovalSession = { session: session(), permissions: pendingPermission ? [permission()] : [], questions: [] };
  return { enabled: true, sessions: fullAccess || pendingPermission ? [entry] : [] };
}

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });

function installFetch() {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ path: url.pathname, method, body, headers: new Headers(init?.headers) });

    if (url.pathname === '/api/workbench') return json(info());
    if (url.pathname === '/api/workbench/approvals') return json(approvals());
    if (url.pathname === '/api/workbench/sessions/ses_1' && method === 'GET') return json(conversation());
    if (url.pathname === '/api/workbench/sessions/ses_1/access' && method === 'POST') {
      fullAccess = body?.enabled === true;
      return json({ ok: true, session: session() });
    }
    if (url.pathname === '/api/workbench/sessions/ses_1/messages' && method === 'POST') return json({ ok: true }, 202);
    if (url.pathname.startsWith('/api/workbench/sessions/ses_1/permissions/') && method === 'POST') return json({ ok: true });
    if (url.pathname === '/api/chat' || url.pathname.startsWith('/api/chat/')) {
      return json({ enabled: true, token: 'side-chat' });
    }
    return json({ error: 'not found' }, 404);
  }));
}

async function render(node: React.ReactNode) {
  await act(async () => { root.render(node); });
}

function button(text: string): HTMLButtonElement {
  const found = [...container.querySelectorAll('button')].find((element) => element.textContent?.includes(text));
  if (!found) throw new Error(`button "${text}" not found`);
  return found as HTMLButtonElement;
}

async function waitForText(text: string) {
  await act(async () => {
    await vi.waitFor(() => expect(container.textContent).toContain(text));
  });
}

async function waitForRequest(expected: (entry: { path: string; method: string; body: unknown }) => boolean) {
  await vi.waitFor(() => expect(requests.some(expected)).toBe(true));
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  fullAccess = false;
  pendingPermission = true;
  requests = [];
  const store = useOfficeStore.getState();
  store.clearAll();
  store.updateSettings({ locale: 'en' });
  store.setConnection({ mode: 'live', status: 'open', attempts: 0, providers: ['opencode'] });
  store.upsertAgent(agent());
  store.openChat(key);
  resetWorkbenchInfo();
  installFetch();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  resetWorkbenchInfo();
  vi.useRealTimers();
});

describe('OpenCode integration in the UI', () => {
  it('renders the real OpenCode conversation with permission actions instead of the side chat', async () => {
    await render(<ChatPanel onClose={() => {}} />);
    await waitForText('Estou trabalhando no backend.');
    expect(container.textContent).toContain('Real OpenCode conversation.');
    expect(container.textContent).toContain('npm test');
    expect(requests.some((entry) => entry.path.startsWith('/api/chat'))).toBe(false);

    await act(async () => { button('Allow everything').click(); });
    await waitForRequest((entry) => entry.path === '/api/workbench/sessions/ses_1/access' && entry.method === 'POST' && (entry.body as { enabled?: boolean })?.enabled === true);
    await waitForText('Full access active');
    const access = requests.find((entry) => entry.path === '/api/workbench/sessions/ses_1/access');
    expect(access?.headers.get('x-agent-office-chat')).toBe(token);
  });

  it('routes a workbench-managed agent conversation into the full workbench workspace', async () => {
    const openWorkbench = vi.fn();
    await render(<ChatPanel onClose={() => {}} onOpenWorkbench={openWorkbench} />);
    await vi.waitFor(() => expect(openWorkbench).toHaveBeenCalledWith('ses_1'));
  });

  it('sends a message to the same root session through /messages, never through the side chat', async () => {
    pendingPermission = false;
    await render(<ChatPanel onClose={() => {}} />);
    await waitForText('Estou trabalhando no backend.');
    await act(async () => {
      const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
      setter?.call(textarea, 'Qual o status agora?');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => { button('Send').click(); });
    await waitForRequest((entry) => entry.path === '/api/workbench/sessions/ses_1/messages' && entry.method === 'POST');
    const sent = requests.find((entry) => entry.path === '/api/workbench/sessions/ses_1/messages');
    expect(sent?.body).toEqual({ message: 'Qual o status agora?', agent: 'build' });
    expect(requests.some((entry) => entry.path.startsWith('/api/chat'))).toBe(false);
  });

  it('shows permission requests on the main screen and allows everything for the root session', async () => {
    await render(<OfficeApprovals enabled />);
    await waitForText('Permission request from Ada');
    expect(container.textContent).toContain('npm test');
    expect(button('Allow')).toBeTruthy();
    expect(button('Deny')).toBeTruthy();

    await act(async () => { button('Allow everything').click(); });
    await waitForRequest((entry) => entry.path === '/api/workbench/sessions/ses_1/access' && (entry.body as { enabled?: boolean })?.enabled === true);
    await waitForText('Full access active');
  });

  it('keeps full access visible without a pending request and revokes it from the main screen', async () => {
    fullAccess = true;
    pendingPermission = false;
    await render(<OfficeApprovals enabled />);
    await waitForText('Full access active');
    expect(container.textContent).toContain('Ada');
    await act(async () => { button('Revoke full access').click(); });
    await waitForRequest((entry) => entry.path === '/api/workbench/sessions/ses_1/access' && (entry.body as { enabled?: boolean })?.enabled === false);
    await act(async () => {
      await vi.waitFor(() => expect(container.textContent).not.toContain('Full access active'));
    });
  });
});
