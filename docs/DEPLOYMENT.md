# Deployment and installation

**Reference:** image `agent-office-3d:software-house-20261217.70`; code `139742c` + `.58`–`.70` fixes; tests 524/2. This guide is for the current fork. Historical deployment logs are in [deploy/DEPLOYMENT.md](../deploy/DEPLOYMENT.md). Local setup details are in [installation.md](installation.md).

## 1. Prerequisites

- Node.js **>= 20.19** for the app; the **test suite** (`npm test`, `npm run check`) requires Node **22.22.2+ or 24.15+**. The Dockerfile uses Node 24.
- npm, Git, and a browser with WebGL for the 3D UI.
- Optional original mode: Claude Code ≥ 2.1 for hooks. Optional AI Software House: OpenCode 1.19.6+, the host runner, NVIDIA API access, and a configured model.
- Linux host (reference AWS EC2) for the AI House: Nginx, Docker, systemd, `sudo`, OpenCode, the NVIDIA key, and `/workspace`.
- **No credentials are stored in this repository.** Use host files/secret mounts/env; never paste keys into prompts, docs or commits.

## 2. Local installation

```bash
git clone https://github.com/leandroslax/agent-office-slax.git agent-office-3d
cd agent-office-3d
npm ci
npm run setup
npm start
```

- Local service: `http://127.0.0.1:4317/#/office` (loopback only); configured in `~/.agent-office-3d/config.json`; override with `AGENT_OFFICE_PORT`.
- Demo: `http://127.0.0.1:4317/#/office?demo=1` (in-browser simulator, same engine).
- Original Claude Code mode requires hook installation (`npm run hooks:install`) and Claude Code; see [installation.md](installation.md) and [claude-code-integration.md](claude-code-integration.md).
- AI Software House locally additionally requires a reachable OpenCode host runner: set `OFFICE_WORKBENCH_URL`, `OFFICE_WORKBENCH_PASSWORD_FILE`, `OFFICE_WORKBENCH_ROOT`, `NVIDIA_MODEL` (optional) and the NVIDIA key. The Workbench/Software House gateways are disabled when those env vars are absent.
- Quality: `npm run check` (typecheck, lint, 524 tests, build).

## 3. Reference AWS EC2 topology

```mermaid
flowchart LR
  U[Browser] -->|HTTPS + app login| N[Nginx]
  N --> O[Office container :14521]
  O --> W[OpenCode host runner :14522]
  W --> Q[NVIDIA queue :4097]
  Q --> NV[NVIDIA API]
  O --> R[(host runtime ~/.agent-office-3d)]
  W --> D[(/opt/agent-office-host/data/opencode)]
  O --> P[(/workspace)]
  W --> P
```

- Office container: built with `Dockerfile --target runtime`; runs `node dist-server/server.mjs --host 127.0.0.1 --port 14521`; `network_mode: host`; `/workspace` and the host runtime mounted; Nginx is the public entrypoint. The reference compose applies `cap_drop: ALL`, `no-new-privileges`, memory/CPU/PID limits and log rotation.
- Host runner: `deploy/host-runner/agent-office-runner.service` (systemd) starts `runner-entry.mjs` (NVIDIA queue 4097 + OpenCode 14522) as `ubuntu`. OpenCode data is in `/opt/agent-office-host/data/opencode`; configuration is `/opt/agent-office-host/config/opencode/opencode.json`; `/workspace` holds the projects.
- Nginx serves the private Office at `office.slax.com.br` (in-app owner login/session; reference deployment shows the login page without a session). Published project sites are separate Nginx vhosts (e.g. `coffee.slax.com.br`, `test.slax.com.br`); their DNS/TLS remains owned by the operator/owners.
- The host runtime is `~/.agent-office-3d` on the host, mounted at `/app/runtime`; runtime files include `workbench.json`, `software-house.json`, `permissions.json`, `config.json`, `daily-ideas.json`, `agent-profiles.json`. Secrets (`nvidia.key`, OpenCode password) are read-only mounts/secrets; never commit them.

> **Release pin:** the repository's `compose.ec2.yaml` now pins image `.70`, and the reference deployment is `.70`. The previous `.57` drift from `.21` was fixed in `.58`; see [TECHNICAL_AUDIT.md](TECHNICAL_AUDIT.md#5-findings).

## 4. Environment variables

| Variable | Purpose | Notes |
| --- | --- | --- |
| `AGENT_OFFICE_HOME` | Runtime/data directory | Default `~/.agent-office-3d`; container `/app/runtime` |
| `AGENT_OFFICE_PORT` | Local service port | Default 4317; container command uses 14521 |
| `NVIDIA_MODEL` | Model selector for Workbench/direct chat | Fallback in Workbench: `nvidia/nemotron-3-ultra-550b-a55b`; host config is authoritative for OpenCode |
| `NVIDIA_QUEUE_CONCURRENCY` | Bounded NVIDIA queue concurrency | Default **1** (host runner); 1–8; validate provider capacity before raising |
| `NVIDIA_FALLBACK_MODEL` | Optional queue fallback model | Default **off**; must be accepted by the NVIDIA API; no fallback configured in reference |
| `NVIDIA_API_KEY` / `NVIDIA_API_KEY_FILE` | NVIDIA credential for direct side chat/scripts | Never commit; host secret |
| `OFFICE_WORKBENCH_URL` | OpenCode host runner URL | `http://127.0.0.1:14522` in the reference compose |
| `OFFICE_WORKBENCH_PASSWORD_FILE` | OpenCode Basic Auth password file | File on host; never in git |
| `OFFICE_WORKBENCH_ROOT` | Workbench projects root | `/workspace` |
| `OFFICE_UI_PASSWORD_FILE` | Owner login password file | Reference `/run/secrets/opencode-password` (fallback: `OFFICE_WORKBENCH_PASSWORD_FILE`) |
| `OFFICE_UI_USER` | Primary login username | Default `leandro` |
| `OFFICE_UI_EXTRA_USERS_FILE` | Optional shared-environment accounts | Host JSON file; entries use `user` plus `passwordFile` (or `password`); never commit |
| `OFFICE_DAILY_IDEAS` | Enable daily ideas | `1` in the reference compose |
| `AGENT_OFFICE_NO_OPEN`, `AGENT_OFFICE_SKIP_CLAUDE_CHECK` | Local scripts/dev conveniences | Not required for the container |
| `CLAUDE_CONFIG_DIR` | Claude Code settings dir (legacy mode) | Optional |

The host runner additionally consumes its protected NVIDIA key file (`runner-entry.mjs`) and the OpenCode password; use your own secret store/permissions. The compose file in the repo is an operational reference, not a secret store.

Additional shared-environment accounts are listed in a host-only JSON file, for example:

```json
[{"user": "raphael", "passwordFile": "/app/runtime/raphael-password"}]
```

Each entry gets its own password file (or an inline `password`) and shares the same single-tenant office data/permissions as the owner. Set `OFFICE_UI_EXTRA_USERS_FILE` to that JSON file; paths are resolved inside the Office container. There are no per-user roles or data isolation.

## 5. Updating and activating agent prompts

1. Pull/build the new image; deploy with `docker compose -f compose.ec2.yaml up -d --no-build office` after pinning the intended image.
2. Regenerate prompts: `npm run software-house:config`.
3. Activate on the host when idle: `sudo python3 scripts/apply-team-when-idle.py` (or `--check-only`). The installer waits for zero sessions/questions/research/tasks, backs up the previous config, restarts the runner, verifies agents and rolls back on failure. It requires root; the `.47` fix refuses a non-root run instead of looping in maintenance.
4. Verify `/api/health`, the Office UI, the OpenCode agent list, and the active runtime model. Do not interrupt active sessions; the installer waits or use its safe idle check.
5. Rollback: switch the compose image tag (keep the previous image available) and `docker compose up -d --no-build office`; for the runner restore the installer backup and restart the service. State/runtime files are not deleted.

## 6. Backup and recovery

- Host runtime: back up `~/.agent-office-3d` (state, permissions, tokens/secrets — protect the backup). OpenCode history: `/opt/agent-office-host/data/opencode`. Projects: `/workspace` and `/home/ubuntu/projects` (published sites). Image rollback: previous `agent-office-3d` tags. Safe installer: `/opt/agent-office-3d/backups/software-house-*`.
- No database means no SQL transaction/restore; file-level backups are the mechanism. State corruption is a risk; keep copies and validate JSON before restoring.
- The source repository has a local Mac backup (`agent-office-3d-...bundle`/source zip), but operational state/secrets are not in git.

## 7. Troubleshooting

| Symptom | Check |
| --- | --- |
| Office `/api/health` | HTTP 200; container healthy; image tag; `/workspace`/runtime mounts. |
| `401` from Workbench `:14522` | Password file vs OpenCode password; Basic Auth; `OFFICE_WORKBENCH_URL`. |
| “OpenCode is being updated” / prompts blocked | `runner-maintenance` marker; run the safe installer with `sudo`; wait for idle; check its log. |
| `provider_error` / 300s timeouts | NVIDIA queue/provider; model health; `NVIDIA_MODEL`; queue at `:4097`; use a smaller/stable model or restore provider capacity. Provider retries do not switch models automatically. |
| Task `in_progress` with zero tools | Stale-session watchdog; provider wait; check agent diagnostics/`lastError`; retry/abort from Software House. |
| Project not published | Nginx vhost/DNS/TLS; deploy task state; `verifyPublishedBuild`; HTTP 200 of an old build is not publication. |
| Permission/question loop | Full-access/autonomy policy `.57`; permission grants; Workbench questions; owner revoke/allow. |
| Office UI unreachable | Nginx config/app login; DNS; port 14521; container logs; safe installer. |

Do not perform destructive recovery (drop volumes, delete state, force restart hosts) as a first step. See [SECURITY.md](SECURITY.md) and [docs/OPERATIONS.md](OPERATIONS.md).
