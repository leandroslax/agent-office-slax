/**
 * Browser client for the AI Software House operations gateway.
 * Reads are same-origin; mutations use the per-run workbench chat token.
 */
import { CHAT_TOKEN_HEADER } from '../../shared/chat.ts';
import type { SoftwareHouseView, SHApproval, SHSettings } from '../../shared/software-house.ts';
import { shAgent } from '../../shared/software-house.ts';
import type { WorkSession } from '../../shared/workbench.ts';
import { getWorkbenchInfo } from './workbench.ts';

export interface SoftwareHouseInfo {
  enabled: boolean;
  state?: SoftwareHouseView['state'];
  agentStatuses?: SoftwareHouseView['agentStatuses'];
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

export function updateSoftwareHouseSettings(settings: Partial<Pick<SHSettings, 'pauseDispatch' | 'enabled' | 'maxConcurrent'>>): Promise<{ settings: SHSettings }> {
  return mutation<{ settings: SHSettings }>('/settings', settings);
}

export function abortSoftwareHouseTask(id: string): Promise<{ ok: boolean }> {
  return mutation<{ ok: boolean }>(`/tasks/${encodeURIComponent(id)}/abort`, {});
}

/**
 * Compact live snapshot injected into Alex's system prompt on every owner message.
 * The persistent session otherwise tends to repeat an old answer instead of calling
 * softwarehouse_get_state again.
 */
export function alexStateContext(info: SoftwareHouseInfo, now = Date.now()): string {
  const state = info.state;
  if (!state) return '';
  const open = state.tasks.filter((task) => !['done', 'cancelled'].includes(task.status));
  const recent = state.tasks.filter((task) => ['done', 'cancelled'].includes(task.status))
    .sort((a, b) => (b.completedAt || b.updatedAt) - (a.completedAt || a.updatedAt)).slice(0, 8);
  const pending = state.approvals.filter((approval) => approval.status === 'pending');
  const decided = state.approvals.filter((approval) => approval.status !== 'pending').slice(-6);
  const active = (info.agentStatuses || []).filter((status) => ['working', 'planning', 'reviewing', 'testing', 'meeting'].includes(status.state));
  const tasks = (list: typeof state.tasks) => list.slice(0, 30).map((task) => `- ${task.id}: ${task.title} — ${task.status}; responsável ${shAgent(task.assigneeId)?.name || task.assigneeId}${task.reviewerId ? `; revisor ${shAgent(task.reviewerId)?.name || task.reviewerId}` : ''}${task.lastError ? `; erro: ${task.lastError}` : ''}`).join('\n') || '- nenhuma';
  return [
    `[SNAPSHOT OPERACIONAL — ${new Date(now).toISOString()}]`,
    'Fonte: API atual da AI Software House. Este snapshot é a verdade do estado agora. NÃO reutilize números, revisores ou status de mensagens anteriores. Se precisar de detalhe, chame softwarehouse_get_state nesta resposta; se não conseguir, diga que não consultou.',
    `Projetos: ${state.projects.map((project) => `${project.name} (${project.status})`).join(', ') || 'nenhum'}`,
    `Tarefas abertas (${open.length}):`, tasks(open),
    `Últimas entregas concluídas:`, tasks(recent),
    `Aprovações pendentes (${pending.length}): ${pending.map((approval) => `${approval.id} — ${approval.action} (${approval.status})`).join('; ') || 'nenhuma'}`,
    `Aprovações decididas (recentes): ${decided.map((approval) => `${approval.id} — ${approval.action}: ${approval.status}${approval.decidedBy ? ` por ${approval.decidedBy}` : ''}`).join('; ') || 'nenhuma'}`,
    `Agentes ativos agora (${active.length}): ${active.map((status) => `${shAgent(status.agentId)?.name || status.agentId} (${status.state}${status.workplace === 'home' ? ', home office' : ''})`).join(', ') || 'nenhum'}`,
    'Últimos eventos:',
    state.events.slice(-8).map((event) => `- ${event.type}: ${event.message}`).join('\n') || '- nenhum',
  ].join('\n').slice(0, 7000);
}
