import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AgentProfile } from '../shared/protocol.ts';
import type { OfficeEngine } from '../shared/engine.ts';
import { readBody } from './core/body.ts';
import { tokensEqual, headerValue } from './core/security.ts';
import { CHAT_TOKEN_HEADER } from '../shared/chat.ts';
import { cleanString } from './adapters/claude-code/normalize.ts';

export class Personalization {
  private profiles = new Map<string, AgentProfile>();
  constructor(private engine: OfficeEngine, private file: string, private token: string) {
    if (fs.existsSync(file)) {
      const values = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, AgentProfile>;
      for (const [key, value] of Object.entries(values)) {
        if (!this.validKey(key) || !this.validProfile(value)) throw new Error('Invalid agent personalization file');
        this.profiles.set(key, value); engine.setProfile(key, value);
      }
    }
  }
  private validKey(key: string) { return /^[a-z0-9-]+:[A-Za-z0-9_-]+(?::[A-Za-z0-9_-]+)?$/.test(key) && key.length <= 350; }
  private validProfile(value: unknown): value is AgentProfile {
    if (!value || typeof value !== 'object') return false;
    const p = value as AgentProfile;
    return typeof p.name === 'string' && !!p.name.trim() && p.name.length <= 60 && ['auto', 'male', 'female', 'neutral'].includes(p.gender);
  }
  private save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file + '.tmp', JSON.stringify(Object.fromEntries(this.profiles)), { mode: 0o600 });
    fs.renameSync(this.file + '.tmp', this.file);
  }
  async handle(req: IncomingMessage, res: ServerResponse, pathname: string, refresh: () => void) {
    const send = (status: number, value: unknown) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(value)); };
    if (pathname === '/api/personalization' && req.method === 'GET') { send(200, { enabled: true, token: this.token }); return; }
    if (req.method !== 'POST') { send(405, { error: 'Use POST.' }); return; }
    if (!tokensEqual(headerValue(req.headers[CHAT_TOKEN_HEADER]), this.token)) { send(403, { error: 'Atualize a página e tente novamente.' }); return; }
    if (headerValue(req.headers['content-type'])?.split(';')[0].trim().toLowerCase() !== 'application/json') { send(415, { error: 'Envie JSON.' }); return; }
    let key: string;
    try { key = decodeURIComponent(pathname.slice('/api/personalization/'.length)); } catch { send(400, { error: 'Identificador inválido.' }); return; }
    const agent = this.engine.getAgent(key);
    if (!this.validKey(key) || !agent || agent.simulated) { send(404, { error: 'Agente não encontrado.' }); return; }
    const result = await readBody(req, 4096);
    if (!result.ok) { send(413, { error: 'Pedido muito grande.' }); return; }
    try {
      const body = JSON.parse(result.body.toString('utf8')) as Record<string, unknown>;
      let profile: AgentProfile | null = null;
      if (body.reset !== true) {
        if (!this.validProfile(body)) { send(400, { error: 'Informe um nome de até 60 caracteres e uma aparência válida.' }); return; }
        const name = cleanString(body.name, 60);
        if (!name) { send(400, { error: 'Informe o nome do agente.' }); return; }
        profile = { name, gender: body.gender as AgentProfile['gender'] };
      }
      const previous = this.profiles.get(key);
      if (profile) this.profiles.set(key, profile); else this.profiles.delete(key);
      try { this.save(); } catch {
        if (previous) this.profiles.set(key, previous); else this.profiles.delete(key);
        send(500, { error: 'Não foi possível salvar a personalização.' }); return;
      }
      this.engine.setProfile(key, profile); refresh();
      send(200, { ok: true, agent: this.engine.getAgent(key) });
    } catch { send(400, { error: 'Pedido inválido.' }); }
  }
}
