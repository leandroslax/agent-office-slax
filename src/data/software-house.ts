/**
 * Browser client for the AI Software House operations gateway.
 * Reads are same-origin; mutations use the per-run workbench chat token.
 */
import { CHAT_TOKEN_HEADER } from '../../shared/chat.ts';
import type { SoftwareHouseView, SHApproval, SHProject, SHSettings, SHTask } from '../../shared/software-house.ts';
import type { WorkSession } from '../../shared/workbench.ts';
import { getWorkbenchInfo } from './workbench.ts';

export { alexStateContext } from '../../shared/software-house.ts';

export interface SoftwareHouseInfo {
  enabled: boolean;
  state?: SoftwareHouseView['state'];
  agentStatuses?: SoftwareHouseView['agentStatuses'];
  metrics?: SoftwareHouseView['metrics'];
}

export async function fetchSoftwareHouse(signal?: AbortSignal): Promise<SoftwareHouseInfo> {
  if (__DEPLOY_TARGET__ === 'pages') return { enabled: false };
  const response = await fetch('/api/software-house', { headers: { accept: 'application/json' }, cache: 'no-store', ...(signal ? { signal } : {}) });
  if (!response.ok) throw new Error('Não foi possível consultar a Software House.');
  return (await response.json()) as SoftwareHouseInfo;
}

async function mutation<T>(route: string, body: unknown, retried = false): Promise<T> {
  const info = await getWorkbenchInfo(true);
  if (!info.enabled || !info.token) throw new Error('A Software House não está configurada nesta instância.');
  const response = await fetch('/api/software-house' + route, {
    method: 'POST', cache: 'no-store',
    headers: { accept: 'application/json', 'content-type': 'application/json', [CHAT_TOKEN_HEADER]: info.token },
    body: JSON.stringify(body),
  });
  let result: unknown;
  try { result = await response.json(); } catch { result = undefined; }
  if (response.status === 403 && !retried) return mutation<T>(route, body, true);
  if (!response.ok) {
    const message = result && typeof result === 'object' && 'error' in result ? String((result as { error?: unknown }).error || '') : '';
    throw new Error(message || 'Não foi possível salvar a operação.');
  }
  return result as T;
}

export function openAlexChat(): Promise<WorkSession> {
  return mutation<WorkSession>('/chat', {});
}

export function decideSoftwareHouseApproval(id: string, decision: 'approved' | 'rejected', note = ''): Promise<SHApproval> {
  return mutation<SHApproval>(`/approvals/${encodeURIComponent(id)}`, { decision, note });
}

export function updateSoftwareHouseSettings(settings: Partial<Pick<SHSettings, 'pauseDispatch' | 'enabled' | 'maxConcurrent' | 'maxAttempts' | 'taskTimeoutMs' | 'autoDeploy' | 'minimumTeam'>>): Promise<{ settings: SHSettings }> {
  return mutation<{ settings: SHSettings }>('/settings', settings);
}

export function abortSoftwareHouseTask(id: string): Promise<{ ok: boolean }> {
  return mutation<{ ok: boolean }>(`/tasks/${encodeURIComponent(id)}/abort`, {});
}

export function deliverSoftwareHouseProject(id: string): Promise<SHProject> {
  return mutation<SHProject>(`/projects/${encodeURIComponent(id)}/deliver`, {});
}

export function archiveSoftwareHouseProject(id: string): Promise<SHProject> {
  return mutation<SHProject>(`/projects/${encodeURIComponent(id)}/archive`, {});
}

export function retrySoftwareHouseTask(id: string): Promise<SHTask> {
  return mutation<SHTask>(`/tasks/${encodeURIComponent(id)}/retry`, {});
}
