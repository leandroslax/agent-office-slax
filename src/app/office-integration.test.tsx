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
import { OfficeIndicators } from './OfficeIndicators.tsx';
import { OfficeWarnings } from './OfficeWarnings.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const token = 'a'.repeat(48);
const key = 'opencode:ses_1';
let container: HTMLDivElement;
let root: Root;
let fullAccess = false;
let employeeSession = false;
let requests: { path: string; method: string; body: unknown; headers: Headers }[];
let pendingPermission = true;
let housePendingApproval = false;

function agent(over: Partial<AgentSnapshot> = {}): AgentSnapshot {
  return {
    key, provider: 'opencode', kind: 'main', sessionId: 'ses_1', shortId: 'ses_1', name: 'Ada', color: '#77DD77',
    deskIndex: 0, state: 'idle' as AgentSnapshot['state'], stateSince: 0, createdAt: 0, lastEventAt: 0,
    toolCount: 0, errorCount: 0, recent: [], simulated: false, projectName: 'demo', ...over,
  };
}

const permission = (): WorkPermission => ({ id: 'perm_1', sessionID: 'ses_1', permission: 'bash', patterns: ['npm test'] });

function session() {
  return { id: 'ses_1', project: 'demo', title: 'Validação', createdAt: 1, ...(fullAccess ? { fullAccess: true } : {}), ...(employeeSession ? { employee: true, hidden: true } : {}) };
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
    if (url.pathname === '/api/workbench/sessions/ses_1/agents/ses_child' && method === 'GET') return json({ ...conversation(), permissions: [], messages: [{ id: 'child_reply', role: 'assistant', parts: [{ type: 'text', text: 'Histórico exclusivo da Lili.' }] }] });
    if (url.pathname === '/api/workbench/sessions/ses_1/agents/ses_child/messages' && method === 'POST') return json({ ok: true }, 202);
    if (url.pathname === '/api/workbench/sessions/ses_1/access' && method === 'POST') {
      fullAccess = body?.enabled === true;
      return json({ ok: true, session: session() });
    }
    if (url.pathname === '/api/workbench/sessions/ses_1/messages' && method === 'POST') return json({ ok: true }, 202);
    if (url.pathname.startsWith('/api/workbench/sessions/ses_1/permissions/') && method === 'POST') return json({ ok: true });
    if (url.pathname === '/api/chat' || url.pathname.startsWith('/api/chat/')) {
      return json({ enabled: true, token: 'side-chat' });
    }
    if (url.pathname === '/api/software-house') return json({ enabled: true, state: { approvals: housePendingApproval ? [{ id: 'apr_1', action: 'Validar entrega revisada', reason: 'Revisão do topo pendente.', status: 'pending', requestedBy: 'alex', at: Date.now() }] : [] } });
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
  employeeSession = false;
  pendingPermission = true;
  housePendingApproval = false;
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
    expect(container.textContent).toContain('Direct conversation with Ada.');
    expect(container.textContent).toContain('npm test');
    expect(requests.some((entry) => entry.path.startsWith('/api/chat'))).toBe(false);

    await act(async () => { button('Allow everything').click(); });
    await waitForRequest((entry) => entry.path === '/api/workbench/sessions/ses_1/access' && entry.method === 'POST' && (entry.body as { enabled?: boolean })?.enabled === true);
    const access = requests.find((entry) => entry.path === '/api/workbench/sessions/ses_1/access');
    expect(access?.headers.get('x-agent-office-chat')).toBe(token);
  });

  it('keeps the selected agent conversation in an aside without opening a workbench dialog', async () => {
    await render(<ChatPanel onClose={() => {}} />);
    await waitForText('Direct conversation with Ada.');
    expect(container.querySelector('aside')).not.toBeNull();
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it('uses the selected subagent name, history and destination rather than the root conversation', async () => {
    const child = agent({ key: key + ':ses_child', kind: 'subagent', agentId: 'ses_child', name: 'Lili' });
    useOfficeStore.getState().upsertAgent(child);
    useOfficeStore.getState().openChat(child.key);
    await render(<ChatPanel onClose={() => {}} />);
    await waitForText('Histórico exclusivo da Lili.');
    expect(container.textContent).toContain('Direct conversation with Lili.');
    expect(container.textContent).not.toContain('Estou trabalhando no backend.');
    await act(async () => {
      const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set?.call(textarea, 'Ajuste o frontend.');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => { button('Send').click(); });
    await waitForRequest(entry => entry.path === '/api/workbench/sessions/ses_1/agents/ses_child/messages' && entry.method === 'POST');
    expect(requests.some(entry => entry.path === '/api/workbench/sessions/ses_1/messages')).toBe(false);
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
  });

  it('offers a direct Alex shortcut from a hidden Software House employee notice', async () => {
    employeeSession = true;
    let opened = false;
    await render(<ChatPanel onClose={() => {}} onOpenAlex={() => { opened = true; }} />);
    await waitForText('Perguntar ao Alex');
    await act(async () => { button('Perguntar ao Alex').click(); });
    expect(opened).toBe(true);
  });

  it('offers allow-everything to an employee without exposing a direct chat', async () => {
    employeeSession = true;
    await render(<OfficeApprovals enabled />);
    await waitForText('Permission request from Ada');
    expect(container.textContent).toContain('npm test');
    expect(button('Allow')).toBeTruthy();
    expect(button('Deny')).toBeTruthy();
    expect([...container.querySelectorAll('button')].some((element) => element.textContent?.trim() === 'Allow everything')).toBe(true);
    expect(container.textContent).not.toContain('Open chat');
  });

  it('expands a clickable indicator list and opens the agent detail', async () => {
    const store = useOfficeStore.getState();
    store.select(null);
    store.setFilters({ project: null, session: null, status: null, location: null });
    store.upsertAgent(agent({ key: 'c:in', sessionId: 'in', shortId: 'in', name: 'Inês', state: 'working', currentTask: 'Construir', managed: true, workplace: 'office' }));
    store.upsertAgent(agent({ key: 'c:out', sessionId: 'out', shortId: 'out', name: 'Otávio', state: 'available', managed: true, workplace: 'home' }));
    await render(<OfficeIndicators />);
    const total = container.querySelector<HTMLButtonElement>('button[data-indicator="total"]');
    expect(total?.textContent).toContain('3');
    const working = container.querySelector<HTMLButtonElement>('button[data-indicator="working"]');
    expect(working?.textContent).toContain('1');
    await act(async () => { working?.click(); });
    await waitForText('Inês');
    expect(container.textContent).not.toContain('Otávio');
    await act(async () => { button('Inês').click(); });
    expect(useOfficeStore.getState().selectedKey).toBe('c:in');
  });

  it('creates a persistent project grant from the permission card', async () => {
    pendingPermission = true;
    await render(<OfficeApprovals enabled />);
    await waitForText('Permission request from Ada');
    await act(async () => { button('Always allow this operation').click(); });
    await waitForRequest((entry) => entry.path === '/api/workbench/sessions/ses_1/permissions/perm_1' && (entry.body as { grant?: string })?.grant === 'operation');
  });

  it('shows the awaited task of another agent in the sidebar indicator and opens that agent', async () => {
    const store = useOfficeStore.getState();
    store.select(null);
    store.setFilters({ project: null, session: null, status: null, location: null });
    store.upsertAgent(agent({
      key: 'c:waiting', sessionId: 'waiting', shortId: 'waiting', name: 'Marina', managed: true, workplace: 'office', state: 'waiting',
      currentTask: 'Coordenar SVGs', stateReason: 'Aguardando Sofia — Design dos SVGs.',
      waitingFor: [{ taskId: 't_design', title: 'Design dos SVGs', status: 'waiting', assigneeId: 'sofia', assigneeName: 'Sofia', relation: 'child' }],
    }));
    store.upsertAgent(agent({
      key: 'c:blocking', sessionId: 'blocking', shortId: 'blocking', name: 'Sofia', managed: true, workplace: 'office', state: 'working',
      currentTask: 'Design dos SVGs',
      blocking: [{ taskId: 't_child', title: 'Criar 27 SVGs', status: 'in_progress', waitingAgentId: 'marina', waitingAgentName: 'Marina', relation: 'parent', parentTitle: 'Coordenar SVGs' }],
    }));
    await render(<OfficeIndicators />);
    const waiting = container.querySelector<HTMLButtonElement>('button[data-indicator="waiting"]');
    expect(waiting?.textContent).toContain('1');
    await act(async () => { waiting?.click(); });
    await waitForText('Design dos SVGs');
    await act(async () => { button('Sofia').click(); });
    expect(useOfficeStore.getState().selectedKey).toBe('c:blocking');
  });

  it('explains in the employee chat why the agent waits and opens the detail', async () => {
    employeeSession = true;
    const store = useOfficeStore.getState();
    store.upsertAgent(agent({
      key, sessionId: 'ses_1', shortId: 'ses_1', name: 'Ada', managed: true, workplace: 'office', state: 'waiting',
      stateReason: 'Aguardando Sofia — Design dos SVGs.',
      waitingFor: [{ taskId: 't_design', title: 'Design dos SVGs', status: 'waiting', assigneeId: 'sofia', assigneeName: 'Sofia', relation: 'child' }],
    }));
    store.openChat(key);
    const onClose = vi.fn();
    await render(<ChatPanel onClose={onClose} />);
    await waitForText('Situação: Aguardando Sofia');
    await waitForText('Sofia — Design dos SVGs');
    await act(async () => { button('Ver detalhes do agente').click(); });
    expect(onClose).toHaveBeenCalled();
  });

  it('lists any pending permission request in the top-bar Avisos and allows it once', async () => {
    fullAccess = false;
    pendingPermission = true;
    await render(<OfficeWarnings mode="live" />);
    await act(async () => {
      await vi.waitFor(() => expect(container.querySelector('button[aria-controls="office-warnings"]')).toBeTruthy());
    });
    await act(async () => { (container.querySelector('button[aria-controls="office-warnings"]') as HTMLButtonElement).click(); });
    await waitForText('Pending permission requests');
    expect(container.textContent).toContain('Ada');
    expect(container.textContent).toContain('npm test');
    await act(async () => { button('Allow').click(); });
    await waitForRequest((entry) => entry.path === '/api/workbench/sessions/ses_1/permissions/perm_1' && (entry.body as { reply?: string })?.reply === 'once');
  });

  it('shows pending owner decisions in Avisos next to permissions', async () => {
    fullAccess = false;
    pendingPermission = false;
    housePendingApproval = true;
    await render(<OfficeWarnings mode="live" />);
    await act(async () => {
      await vi.waitFor(() => expect(container.querySelector('button[aria-controls="office-warnings"]')).toBeTruthy());
    });
    await act(async () => { (container.querySelector('button[aria-controls="office-warnings"]') as HTMLButtonElement).click(); });
    await waitForText('Owner decisions');
    expect(container.textContent).toContain('Validar entrega revisada');
    expect(container.textContent).toContain('Revisão do topo pendente.');
  });

  it('keeps full access in the top-bar warnings area and revokes it there', async () => {
    fullAccess = true;
    pendingPermission = false;
    await render(<OfficeWarnings mode="live" />);
    await act(async () => {
      await vi.waitFor(() => expect(container.querySelector('button[aria-controls="office-warnings"]')).toBeTruthy());
    });
    await act(async () => { (container.querySelector('button[aria-controls="office-warnings"]') as HTMLButtonElement).click(); });
    await waitForText('Full access active');
    expect(container.textContent).toContain('Ada');
    await act(async () => { button('Revoke full access').click(); });
    await waitForRequest((entry) => entry.path === '/api/workbench/sessions/ses_1/access' && (entry.body as { enabled?: boolean })?.enabled === false);
    await act(async () => {
      await vi.waitFor(() => expect(container.textContent).not.toContain('Full access active'));
    });
  });
});
