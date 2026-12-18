/**
 * Slax AI Data Services owner session.
 *
 * One owner password (the existing Workbench/OpenCode secret by default) issues a
 * short-lived HttpOnly session cookie. The SPA login page is public; every other
 * Office API and the WebSocket require either the cookie or the per-run agent chat
 * token (used by the local Software House MCP bridge).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readBody } from './core/body.ts';
import { headerValue, tokensEqual } from './core/security.ts';

export const AUTH_COOKIE = 'slax_session';
export const AUTH_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const AUTH_BODY_MAX = 8 * 1024;
const AUTH_ROUTES = new Set(['/api/auth/login', '/api/auth/session', '/api/auth/logout']);

export interface OfficeAuthOptions {
  user: string;
  password: string;
  sessionTtlMs?: number;
}

function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  if (res.headersSent) { res.end(); return; }
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
}

function parseCookies(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of (header || '').split(';')) {
    const index = part.indexOf('=');
    if (index < 1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key) result[key] = decodeURIComponent(value);
  }
  return result;
}

function isJson(req: IncomingMessage): boolean {
  return (headerValue(req.headers['content-type']) || '').toLowerCase().startsWith('application/json');
}

export class OfficeAuth {
  private readonly sessions = new Map<string, number>();
  private readonly ttl: number;
  readonly user: string;
  private readonly password: string;

  constructor(options: OfficeAuthOptions) {
    this.user = options.user.trim() || 'leandro';
    this.password = options.password;
    this.ttl = options.sessionTtlMs ?? AUTH_SESSION_TTL_MS;
  }

  get enabled(): boolean { return this.password.length >= 8; }

  isAuthRoute(pathname: string): boolean { return AUTH_ROUTES.has(pathname); }

  isPublic(pathname: string): boolean {
    return pathname === '/api/health' || this.isAuthRoute(pathname);
  }

  hasSession(req: IncomingMessage): boolean {
    const token = parseCookies(req.headers.cookie)[AUTH_COOKIE];
    if (!token) return false;
    const expires = this.sessions.get(token);
    if (!expires) return false;
    if (expires <= Date.now()) { this.sessions.delete(token); return false; }
    return true;
  }

  /** The local Software House/Workers use the per-run chat token, not a browser cookie. */
  hasChatToken(req: IncomingMessage, chatToken: string): boolean {
    const provided = headerValue(req.headers['x-agent-office-chat']);
    return Boolean(provided && tokensEqual(provided, chatToken));
  }

  private secure(req: IncomingMessage): boolean {
    const forwarded = headerValue(req.headers['x-forwarded-proto']);
    return forwarded === 'https' || Boolean((req.socket as { encrypted?: boolean }).encrypted);
  }

  private cookie(req: IncomingMessage, token: string, maxAgeMs: number): string {
    return `${AUTH_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(maxAgeMs / 1000)}${this.secure(req) ? '; Secure' : ''}`;
  }

  async handle(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
    if (!this.enabled) return false;
    if (pathname === '/api/auth/session') {
      if (req.method !== 'GET' && req.method !== 'HEAD') { send(res, 405, { error: 'method_not_allowed' }, { Allow: 'GET, HEAD' }); return true; }
      if (!this.hasSession(req)) { send(res, 401, { authenticated: false }); return true; }
      send(res, 200, { authenticated: true, user: this.user });
      return true;
    }
    if (pathname === '/api/auth/login') {
      if (req.method !== 'POST') { send(res, 405, { error: 'method_not_allowed' }, { Allow: 'POST' }); return true; }
      if (!isJson(req)) { send(res, 415, { error: 'unsupported_media_type' }); return true; }
      const body = await readBody(req, AUTH_BODY_MAX);
      if (!body.ok) { send(res, body.reason === 'too_large' ? 413 : 400, { error: body.reason }); return true; }
      let input: { username?: unknown; password?: unknown };
      try { input = JSON.parse(body.body.toString('utf8')); } catch { send(res, 400, { error: 'invalid_json' }); return true; }
      const username = typeof input?.username === 'string' ? input.username.trim() : '';
      const password = typeof input?.password === 'string' ? input.password : '';
      const valid = tokensEqual(username, this.user) && tokensEqual(password, this.password);
      if (!valid) { await new Promise((resolve) => setTimeout(resolve, 350)); send(res, 401, { error: 'invalid_credentials' }); return true; }
      const token = crypto.randomBytes(32).toString('base64url');
      const now = Date.now();
      for (const [key, expires] of this.sessions) if (expires <= now) this.sessions.delete(key);
      this.sessions.set(token, now + this.ttl);
      send(res, 200, { ok: true, user: this.user }, { 'Set-Cookie': this.cookie(req, token, this.ttl) });
      return true;
    }
    if (pathname === '/api/auth/logout') {
      if (req.method !== 'POST') { send(res, 405, { error: 'method_not_allowed' }, { Allow: 'POST' }); return true; }
      const token = parseCookies(req.headers.cookie)[AUTH_COOKIE];
      if (token) this.sessions.delete(token);
      send(res, 200, { ok: true }, { 'Set-Cookie': this.cookie(req, '', 0) });
      return true;
    }
    return false;
  }
}

/** Production auth is enabled when the owner password file is available. */
export function configuredAuth(): OfficeAuth | null {
  const file = process.env.OFFICE_UI_PASSWORD_FILE || process.env.OFFICE_WORKBENCH_PASSWORD_FILE;
  if (!file) return null;
  try {
    const password = fs.readFileSync(file, 'utf8').trim();
    if (password.length < 8) return null;
    return new OfficeAuth({ user: process.env.OFFICE_UI_USER || 'leandro', password });
  } catch { return null; }
}
