import type { ProviderAdapter } from '../types.ts';
import { normalizeClaudeCode } from '../claude-code/normalize.ts';

// The OpenCode plugin emits the same minimal lifecycle vocabulary as the hook bridge.
// Reuse the existing strict validation; never accept raw provider messages or tool arguments.
export const opencodeAdapter: ProviderAdapter = {
  id: 'opencode',
  displayName: 'OpenCode',
  implemented: true,
  normalize: (body, receivedAt) => normalizeClaudeCode(body, receivedAt).map((event) => ({ ...event, provider: 'opencode' })),
};
