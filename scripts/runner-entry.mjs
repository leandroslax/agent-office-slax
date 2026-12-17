import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { createNvidiaQueue } from './nvidia-queue.mjs';
const password = fs.readFileSync('/run/secrets/opencode-password', 'utf8').trim();
if (password.length < 24) throw new Error('Missing protected OpenCode server password');
const queue = await createNvidiaQueue({ key: fs.readFileSync('/run/secrets/nvidia.key', 'utf8').trim(), concurrency: Number(process.env.NVIDIA_QUEUE_CONCURRENCY || 1), fallbackModel: process.env.NVIDIA_FALLBACK_MODEL || '' });
const processRun = spawn('opencode', ['serve', '--hostname', '0.0.0.0', '--port', '4096', '--log-level', 'WARN'], {
  env: { ...process.env, OPENCODE_SERVER_PASSWORD: password, OPENCODE_SERVER_USERNAME: 'opencode' },
  stdio: 'inherit',
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => processRun.kill(signal));
processRun.on('exit', code => { void queue.close().finally(() => process.exit(code ?? 1)); });
processRun.on('error', () => { void queue.close().finally(() => process.exit(1)); });
