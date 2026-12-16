/**
 * Browser client for the Agent Office <-> OpenCode workbench.
 *
 * The service exposes a narrow gateway around a dedicated OpenCode container. GET data is
 * same-origin and protected by the site's nginx login; mutations additionally need the
 * per-run chat token returned by GET /api/workbench.
 */
import { CHAT_TOKEN_HEADER } from '../../shared/chat.ts';
import type { WorkbenchApprovals, WorkbenchInfo } from '../../shared/workbench.ts';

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

export function getWorkbenchApprovals(): Promise<WorkbenchApprovals> {
  return workbenchRequest<WorkbenchApprovals>('/approvals');
}

export function setFullAccess(sessionId: string, token: string, enabled: boolean): Promise<{ ok: boolean }> {
  return workbenchRequest<{ ok: boolean }>(`/sessions/${encodeURIComponent(sessionId)}/access`, {
    token,
    body: { enabled },
  });
}
