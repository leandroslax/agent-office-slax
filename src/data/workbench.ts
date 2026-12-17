/**
 * Browser client for the Agent Office <-> OpenCode workbench.
 *
 * The service exposes a narrow gateway around the registered workbench OpenCode
 * sessions. GET data is same-origin and protected by the site's nginx login; mutations
 * additionally need the per-run chat token returned by GET /api/workbench.
 */
import { CHAT_TOKEN_HEADER } from '../../shared/chat.ts';
import type { WorkbenchApprovals, WorkbenchInfo, WorkPermissionPolicy } from '../../shared/workbench.ts';

let infoPromise: Promise<WorkbenchInfo> | null = null;

/** Workbench availability + token. Cached; transient HTTP/network failures are not cached. */
export function getWorkbenchInfo(force = false): Promise<WorkbenchInfo> {
  if (__DEPLOY_TARGET__ === 'pages') return Promise.resolve({ enabled: false });
  if (!infoPromise || force) {
    infoPromise = fetch('/api/workbench', { headers: { accept: 'application/json' }, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) {
          infoPromise = null;
          return { enabled: false };
        }
        return (await response.json()) as WorkbenchInfo;
      })
      .catch(() => {
        infoPromise = null;
        return { enabled: false };
      });
  }
  return infoPromise;
}

/** Test hook / recovery after a service restart replaced the per-run token. */
export function resetWorkbenchInfo(): void {
  infoPromise = null;
}

interface WorkbenchRequestOptions {
  method?: 'GET' | 'POST';
  token?: string;
  body?: unknown;
}

/** Call the local workbench gateway. Error messages already come localized from the service. */
export async function workbenchRequest<T>(route: string, options: WorkbenchRequestOptions = {}): Promise<T> {
  return request<T>(route, options, false);
}

async function request<T>(route: string, options: WorkbenchRequestOptions, retried: boolean): Promise<T> {
  const method = options.method ?? (options.body === undefined ? 'GET' : 'POST');
  const headers: Record<string, string> = { accept: 'application/json' };
  if (options.token) headers[CHAT_TOKEN_HEADER] = options.token;
  if (options.body !== undefined) headers['content-type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch('/api/workbench' + route, {
      method,
      cache: 'no-store',
      headers,
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });
  } catch {
    throw new Error('network');
  }

  let result: unknown;
  try {
    result = await response.json();
  } catch {
    result = undefined;
  }
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      resetWorkbenchInfo();
      // A service restart replaces the per-run token. Refresh it and retry the mutation once.
      if (!retried && options.token) {
        const fresh = await getWorkbenchInfo(true);
        if (fresh.enabled && fresh.token && fresh.token !== options.token) {
          return request<T>(route, { ...options, token: fresh.token }, true);
        }
      }
    }
    const message = result && typeof result === 'object' && 'error' in result
      ? String((result as { error?: unknown }).error || '')
      : '';
    throw new Error(message || 'request_failed');
  }
  return result as T;
}

export function getWorkbenchPermissions(): Promise<{ permissions: WorkPermissionPolicy }> {
  return workbenchRequest<{ permissions: WorkPermissionPolicy }>('/permissions');
}

export function updateWorkbenchPermissions(token: string, patch: { autonomous?: boolean; revoke?: string }): Promise<{ permissions: WorkPermissionPolicy }> {
  return workbenchRequest<{ permissions: WorkPermissionPolicy }>('/permissions', { token, body: patch });
}

export function getWorkbenchApprovals(): Promise<WorkbenchApprovals> {
  return workbenchRequest<WorkbenchApprovals>('/approvals');
}

export function setFullAccess(sessionId: string, token: string, enabled: boolean): Promise<{ ok: boolean }> {
  return workbenchRequest<{ ok: boolean }>(`/sessions/${encodeURIComponent(sessionId)}/access`, {
    token,
    body: { enabled },
  });
}

/**
 * Subscribe to authenticated change notifications for one workbench conversation.
 * The stream carries no prompt or answer text: it only wakes the client to fetch the
 * protected snapshot, where live answer text is merged by the service.
 */
export async function subscribeWorkbenchSession(
  sessionId: string,
  token: string,
  onChange: () => void,
  signal: AbortSignal,
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`/api/workbench/sessions/${encodeURIComponent(sessionId)}/stream`, {
      method: 'GET',
      cache: 'no-store',
      headers: { accept: 'text/event-stream', [CHAT_TOKEN_HEADER]: token },
      signal,
    });
  } catch (caught) {
    if ((caught as Error).name === 'AbortError') throw caught;
    throw new Error('network', { cause: caught });
  }
  if (!response.ok || !response.body || !(response.headers.get('content-type') || '').includes('text/event-stream')) {
    if (response.status === 401 || response.status === 403) resetWorkbenchInfo();
    throw new Error(response.status === 403 ? 'forbidden' : 'network');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      if (buffer.length > 65536) buffer = buffer.slice(-4096);
      let boundary: number;
      while ((boundary = buffer.indexOf('\n\n')) >= 0) {
        const event = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        if (event.split('\n').some((line) => line.startsWith('event: change'))) onChange();
      }
    }
  } finally {
    reader.releaseLock();
  }
}
