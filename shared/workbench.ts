export interface WorkSession {
  id: string; project: string; title: string; createdAt: number;
  /** Auto-approve every permission requested by this root session and its subagents until revoked. */
  fullAccess?: boolean;
  agent?: string;
  /** Software House employee session: one persistent OpenCode session per company agent. */
  employee?: boolean;
  /** Hidden from the normal chat history; still monitored and approved by the main screen. */
  hidden?: boolean;
}
export interface WorkProject { name: string; createdAt: number; archivedAt?: number }
export interface WorkbenchInfo {
  enabled: boolean; token?: string; projects?: WorkProject[]; sessions?: WorkSession[]; model?: string;
}
export interface WorkPart { type: 'text' | 'tool'; id?: string; text?: string; tool?: string; status?: string; input?: string; output?: string; error?: string; label?: string }
export interface WorkRunState { id: string; label: string; status: string; attempt?: number; next?: number; message?: string }
export interface WorkMessage { id: string; role: 'user' | 'assistant'; parts: WorkPart[]; error?: string; createdAt?: number; completedAt?: number }
export type WorkPermissionGrantScope = 'operation' | 'project' | 'software-house';
export interface WorkPermissionGrant { id: string; scope: WorkPermissionGrantScope; permission?: string; patterns?: string[]; project?: string; createdAt: number; createdBy: 'owner'; note?: string }
export interface WorkPermissionPolicy { autonomous: boolean; grants: WorkPermissionGrant[] }
export interface WorkPermission { id: string; sessionID: string; permission: string; patterns: string[]; metadata?: Record<string, unknown>; sensitivity?: string }
export interface WorkQuestion {
  id: string; sessionID: string;
  questions: { question: string; header?: string; multiple?: boolean; options?: { label: string; description?: string }[] }[];
}
export interface WorkConversation {
  session: WorkSession; status: string; messages: WorkMessage[]; permissions: WorkPermission[]; questions: WorkQuestion[];
  runs?: WorkRunState[];
}
/** One root session with something the main screen may need to show or act on. */
export interface WorkApprovalSession {
  session: WorkSession;
  permissions: WorkPermission[];
  questions: WorkQuestion[];
}
export interface WorkbenchApprovals {
  enabled: boolean;
  sessions: WorkApprovalSession[];
}
