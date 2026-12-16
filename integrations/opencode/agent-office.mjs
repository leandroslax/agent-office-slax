// OpenCode 1.x plugin. Installed as ~/.config/opencode/plugins/agent-office.js.
// It only sends lifecycle metadata to loopback. It never sends prompts, results or secrets.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const id = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value) ? value : undefined;
const tool = (value) => typeof value === 'string' && /^[A-Za-z0-9_.:-]{1,128}$/.test(value) ? value : undefined;

export async function AgentOfficePlugin({ directory }, options = {}) {
  const home = process.env.AGENT_OFFICE_HOME || path.join(os.homedir(), '.agent-office-3d');
  const configFile = options.configFile || path.join(home, 'config.json');
  const parents = new Map();
  const seen = new Set();
  let active = 0;

  function send(name, session, extra = {}) {
    if (process.env.AGENT_OFFICE_DISABLED === '1' || !id(session) || active >= 32) return;
    try {
      const cfg = JSON.parse(fs.readFileSync(configFile, 'utf8'));
      if (!/^[a-f0-9]{32,128}$/.test(cfg.token) || !Number.isInteger(cfg.port) || cfg.port < 1 || cfg.port > 65535) return;
      const parent = parents.get(session);
      const payload = { hook_event_name: name, session_id: parent || session, cwd: directory,
        ...(parent ? { agent_id: session, agent_type: 'OpenCode subagent' } : {}), ...extra };
      active++;
      // Fire and forget: a stopped office must never interrupt a coding agent.
      void fetch(`http://127.0.0.1:${cfg.port}/api/events/opencode`, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(1000),
        headers: { 'content-type': 'application/json', 'x-agent-office-token': cfg.token },
        body: JSON.stringify({ v: 1, source: 'hook', ts: Date.now(), payload }),
      }).then((r) => r.body?.cancel()).catch(() => {}).finally(() => { active--; });
    } catch { /* Telemetry is optional and never fails the host tool. */ }
  }

  function ensure(session) {
    if (!id(session) || seen.has(session)) return;
    if (seen.size >= 512) { const oldest = seen.values().next().value; seen.delete(oldest); parents.delete(oldest); }
    seen.add(session);
    send(parents.has(session) ? 'SubagentStart' : 'SessionStart', session);
  }

  return {
    event: async ({ event }) => {
      try {
        const p = event?.properties || {};
        const info = p.info || {};
        const session = id(p.sessionID) || id(p.part?.sessionID) || id(info.sessionID) || id(info.id);
        if (!session) return;
        if (event.type === 'session.created' || event.type === 'session.updated') {
          if (id(info.parentID)) { parents.set(session, info.parentID); ensure(info.parentID); }
          ensure(session);
        } else if (event.type === 'session.status') {
          ensure(session);
          if (p.status?.type === 'busy') send('UserPromptSubmit', session);
          if (p.status?.type === 'idle') send('Stop', session);
        } else if (event.type === 'session.idle') {
          ensure(session); send('Stop', session);
        } else if (event.type === 'session.deleted') {
          send(parents.has(session) ? 'SubagentStop' : 'SessionEnd', session);
          seen.delete(session); parents.delete(session);
        } else if (event.type === 'session.error') {
          ensure(session); send('StopFailure', session, { error_kind: 'provider_error' });
        } else if (event.type === 'permission.asked' || event.type === 'permission.updated') {
          ensure(session); send('PermissionRequest', session);
        } else if (event.type === 'permission.replied' && p.reply === 'reject') {
          ensure(session); send('PermissionDenied', session);
        } else if (event.type === 'session.compacted') {
          ensure(session); send('PreCompact', session);
        } else if (event.type === 'message.updated' && info.role === 'assistant' && tool(info.modelID?.replaceAll('/', ':'))) {
          ensure(session); send('Notification', session, { model: info.modelID.slice(0, 120), notification_type: 'model_info' });
        } else if (event.type === 'message.part.updated' && p.part?.type === 'tool' && p.part.state?.status === 'error' && tool(p.part.tool)) {
          ensure(session); send('PostToolUseFailure', session, { tool_name: p.part.tool, error_kind: 'tool_error' });
        }
      } catch { /* Never break OpenCode. */ }
    },
    'chat.message': async (input) => {
      ensure(input.sessionID);
      const model = tool(input.model?.modelID?.replaceAll('/', ':'));
      send('UserPromptSubmit', input.sessionID, model ? { model: input.model.modelID.slice(0, 120) } : {});
    },
    'tool.execute.before': async (input) => {
      ensure(input.sessionID);
      if (tool(input.tool)) send('PreToolUse', input.sessionID, { tool_name: input.tool, ...(id(input.callID) ? { tool_use_id: input.callID } : {}) });
    },
    'tool.execute.after': async (input) => {
      ensure(input.sessionID);
      if (tool(input.tool)) send('PostToolUse', input.sessionID, { tool_name: input.tool, ...(id(input.callID) ? { tool_use_id: input.callID } : {}) });
    },
  };
}
