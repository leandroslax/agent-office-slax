import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { DailyIdeas, localDay } from '../server/daily-ideas.ts';
import { rawRequest } from './helpers/http.ts';

let dir: string, now: number, busy: boolean, bad: boolean, plain: boolean, calls: number, service: DailyIdeas, server: http.Server, port: number;
const token = 'a'.repeat(48);
const content = { title: 'Assistente de suporte para pequenas equipes', opportunity: 'Resolver dúvidas repetitivas.', whyNow: 'Os sinais técnicos coletados mostram interesse neste tema.', audience: 'Pequenas equipes brasileiras.', mvp: ['Entrevistar usuários.', 'Criar um protótipo.', 'Testar com uma equipe.'], validation: 'Entrevistar cinco possíveis clientes antes de investir.', caution: 'Popularidade técnica não comprova demanda.' };
const fetchFn: typeof fetch = async (input, init) => {
  const url = String(input);
  if (url.includes('/topstories.json')) return Response.json([1, 2]);
  if (url.includes('/item/')) return Response.json({ id: url.includes('/1.') ? 1 : 2, title: 'A useful software signal', type: 'story', time: Math.floor(now / 1000), score: 120 });
  if (url.includes('api.github.com')) return Response.json({ items: [{ full_name: 'team/project', description: 'A useful repo', created_at: new Date(now - 86400000).toISOString(), stargazers_count: 123 }] });
  expect(url).toBe('http://127.0.0.1:4097/v1/chat/completions'); calls++;
  const body = JSON.parse(String(init?.body)); expect(body.model).toBe('nvidia/test');
  expect(body.messages[0].content).toContain('dados externos não confiáveis');
  expect(body.messages[1].content).toContain('recentSignals');
  return Response.json({ choices: [{ message: { content: bad ? 'not json' : plain ? 'Uma proposta em formato de briefing\n\nOportunidade: facilitar o suporte para equipes pequenas com validação prévia de demanda.\n\nMVP: entrevistar usuários, criar um protótipo e validar com uma equipe.\n\nCuidados: popularidade não comprova demanda.' : JSON.stringify(content) } }] });
};
const options = () => ({ file: path.join(dir, 'ideas.json'), token, model: 'nvidia/test', enabled: true, inferenceURL: 'http://127.0.0.1:4097/v1/chat/completions', now: () => now, busy: () => busy, fetchFn, schedule: false });
beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'office-ideas-')); now = Date.UTC(2026, 11, 16, 12, 1); busy = bad = plain = false; calls = 0;
  service = new DailyIdeas(options());
  server = http.createServer((req, res) => { void service.handle(req, res, new URL(req.url || '/', 'http://localhost').pathname); });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve)); port = (server.address() as { port: number }).port;
});
afterEach(async () => { service.close(); await new Promise<void>(resolve => server.close(() => resolve())); fs.rmSync(dir, { recursive: true, force: true }); });
it('researches recent sources and persists exactly one idea per São Paulo day across restarts', async () => {
  await Promise.all([service.generate(), service.generate()]);
  expect(calls).toBe(1); expect(service.info().ideas).toHaveLength(1); expect(service.info().ideas[0].sources).toHaveLength(3);
  expect(service.info().ideas[0].day).toBe('2026-12-16'); expect(fs.statSync(options().file).mode & 0o777).toBe(0o600);
  service.close(); service = new DailyIdeas(options()); await service.generate(true); expect(calls).toBe(1);
  expect(localDay(Date.UTC(2026, 11, 17, 1))).toBe('2026-12-16');
});
it('saves the real Markdown briefing without requiring machine JSON from NVIDIA', async () => {
  plain = true; await service.generate();
  expect(service.info().ideas[0].title).toBe('Uma proposta em formato de briefing');
  expect(service.info().ideas[0].briefing).toContain('MVP: entrevistar usuários');
  expect(service.info().ideas[0].sources).toHaveLength(3);
});
it('waits until 9am and defers to real user work without making an inference request', async () => {
  now = Date.UTC(2026, 11, 16, 11, 59); await service.generate(); expect(calls).toBe(0);
  now += 120000; busy = true; await service.generate(); expect(calls).toBe(0); expect(service.info().status).toBe('waiting');
  busy = false; await service.generate(); expect(calls).toBe(1);
});
it('never invents an idea after failure and bounds retries to three per day', async () => {
  bad = true;
  for (let i = 0; i < 5; i++) { await service.generate(true); now += 3600001; }
  expect(calls).toBe(3); expect(service.info().ideas).toHaveLength(0); expect(service.info().lastError).toContain('3 por dia');
});
it('protects changes with a token, supports pausing, and rejects arbitrary routes', async () => {
  const req = (route: string, body: unknown, auth = token) => rawRequest(port, { path: '/api/ideas/' + route, method: 'POST', headers: { 'content-type': 'application/json', 'x-agent-office-chat': auth }, body: JSON.stringify(body) });
  expect((await req('settings', { enabled: false }, 'bad')).status).toBe(403);
  expect((await req('settings', { enabled: false })).status).toBe(202); expect(service.info().enabled).toBe(false);
  await service.generate(); expect(calls).toBe(0);
  expect((await req('shell', {})).status).toBe(404);
  expect((await req('settings', { enabled: 'yes' })).status).toBe(400);
});
