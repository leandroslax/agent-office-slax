// Host runner for the Agent Office workbench.
// OpenCode runs as the ubuntu Linux user, with the NVIDIA queue on loopback.
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { createNvidiaQueue } from '../../scripts/nvidia-queue.mjs';

const password = fs.readFileSync('/home/ubuntu/.agent-office-3d/opencode-password', 'utf8').trim();
if (password.length < 24) throw new Error('Missing protected OpenCode server password');
const nvidiaKey = fs.readFileSync('/home/ubuntu/.config/opencode/nvidia.key', 'utf8').trim();
if (!nvidiaKey) throw new Error('Missing NVIDIA key');

const queue = await createNvidiaQueue({ key: nvidiaKey, concurrency: Number(process.env.NVIDIA_QUEUE_CONCURRENCY || 1), fallbackModel: process.env.NVIDIA_FALLBACK_MODEL || '' });
const child = spawn('/home/ubuntu/.opencode/bin/opencode', [
  'serve', '--hostname', '127.0.0.1', '--port', '14522', '--log-level', 'WARN',
], {
  env: {
    ...process.env,
    OPENCODE_SERVER_USERNAME: 'opencode',
    OPENCODE_SERVER_PASSWORD: password,
    OPENCODE_DISABLE_AUTOUPDATE: 'true',
  },
  stdio: 'inherit',
});

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', (code) => { void queue.close().finally(() => process.exit(code ?? 1)); });
child.on('error', (error) => { console.error(error); void queue.close().finally(() => process.exit(1)); });
