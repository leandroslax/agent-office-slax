# Slax AI Data Services — AI Software House

[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Image](https://img.shields.io/badge/reference%20image-.71-f6c177.svg)](deploy/DEPLOYMENT.md)
[![Tests](https://img.shields.io/badge/tests-525%20passed%20%C2%B7%202%20skipped-34d399.svg)](docs/TECHNICAL_AUDIT.md)
[![Node](https://img.shields.io/badge/Node-%E2%89%A520.19-339933.svg)](docs/installation.md)

**Slax AI Data Services** is a local-first 3D office for AI coding agents, with an optional **AI Software House** fork that turns it into a 23-agent virtual software company. The original hook-driven Claude Code office remains available; the fork adds an OpenCode/NVIDIA runtime, a persistent task board, hierarchy, approvals/audit, a Workbench/Central project hub, deployment flows and a 3D management experience.

> **English is the primary documentation language.** A Brazilian Portuguese version is available at [README.pt-BR.md](README.pt-BR.md); the detailed technical documents below are in English. The generated agent catalog is available in both languages: [AGENTS.md](docs/AGENTS.md) (English) and [AGENTES.md](docs/AGENTES.md) (Português).

## Access

Public entry: <https://office.slax.com.br>. The owner login uses user `leandro` and the owner secret already used by the Workbench, stored only on the host at `/home/ubuntu/.agent-office-3d/opencode-password` (never commit it). The old browser Basic Auth prompt was replaced by the in-app login/session. Optional extra accounts (for example a teammate) can be enabled from a host-only JSON file referenced by `OFFICE_UI_EXTRA_USERS_FILE`; each has its own password and shares the same single-tenant office data and permissions.

- **Reference accounts:** the current environment has `leandro` (owner) and `raphael` (shared teammate); each has an independent password and sees/operates the same office. The additional password lives only on the host at `/home/ubuntu/.agent-office-3d/raphael-password`.
- **Signing out:** desktop **Settings (gear) → Sair**; mobile **Mais → Sair**; also **Sair** in the top-bar menu at medium desktop widths. Logout clears the session cookie and the protected APIs return 401 again. Passwords are never stored in this repository.

## Current state (updated 2026-12-18)

- **Reference image:** `agent-office-3d:software-house-20261217.71`; code base `139742c` plus the `.58`–`.71` fixes.
- **Tests:** `npm run check` → **525 passed, 2 skipped** (42 files; typecheck, lint, build).
- **AI Software House:** **23** company agents in **6 departments** — not 24. `deploy/host-runner/opencode.json` has **30** definitions = 23 company + 7 legacy/central (`build`, `plan`, `projetos`, `frontend`, `backend`, `qa`, `devops`).
- **Runtime:** OpenCode 1.19.6 on the host, one NVIDIA model (`nvidia/nemotron-3-ultra-550b-a55b`, 262,144/16,384 context/output), local queue on `127.0.0.1:4097`, OpenCode API `14522`, Office `14521`, Nginx/TLS public entry + in-app owner login.
- **Autonomy (`.57`):** the 23 full-access employees get technical permissions auto-approved and technical questions auto-answered; the owner can revoke. Irreversible business decisions remain with the owner.
- **Release fixes (`.58`–`.71`):** `.58` stopped the specialist-routing loop; `.59` fixes auto-closeout and working-first lists; `.60` exposes concurrency 1–8 and configurable NVIDIA queue/fallback; `.61` makes office presence dynamic: **only working agents occupy the 10 desks**, working overflow is home, idle agents are home with occasional lounge visits (max 2, 6 min of every 20), and the permanent minimum team/leaders-on-site rule is removed. `.63` lets design/QA leads own decomposition instead of auto-routing to a single specialist, and requires managers to split independent parts (screens/modules/tests) into parallel branches; deploy/post-deploy safety routing remains. `.67` makes cancelled dependencies non-blocking: a waiting task whose dependency was cancelled is released automatically (with the cancelled dependency called out in its prompt) instead of parking its parent and the whole project. `.68` aligns task/project text to the official URL when a stale host is a close typo of it, and requeues a running task with the corrected prompt. `.69` lets managers cancel with a reason in one call, cancels blocked tasks already replaced by granular siblings, and withdraws stale owner-blocker requests. `.70` adds optional per-person accounts for the same single-tenant environment (independent passwords via `OFFICE_UI_EXTRA_USERS_FILE`). `.71` makes **Sair** available in Settings at every desktop width. `compose.ec2.yaml` pins `.71`. See [TECHNICAL_AUDIT.md](docs/TECHNICAL_AUDIT.md#9-post-audit-release-58).

## Table of contents

- [What this is](#what-this-is) · [Features](#features) · [Architecture](#architecture) · [Stack](#stack)
- [Multi-agent system](#multi-agent-system) · [Integrations](#integrations) · [Execution flow](#execution-flow)
- [Installation](#installation) · [Usage examples](#usage-examples) · [Security](#security)
- [Capabilities and limitations](#capabilities-and-limitations) · [Roadmap](#roadmap) · [Documentation](#documentation)
- [Tests](#tests) · [Contributing](#contributing) · [License](#license)

## What this is

**Slax AI Data Services (original layer)** — Claude Code (or another registered adapter) sends hook events to a local Node service; the same events drive a 3D office, sidebar, detail panel and activity view. It runs on `127.0.0.1:4317`; the hook-monitoring harness calls no model itself (the optional agent chat can use Claude Code/NVIDIA). A demo mode uses an in-browser simulator against the same engine. The original architecture is preserved in [docs/original-architecture.md](docs/original-architecture.md).

**AI Software House fork (this repository)** — a company layer on top of the same office:

- **23 named agents** in an explicit hierarchy (Alex → Marina → Rafael/Sofia/Bruno → specialists) with roles, limits, individual instructions and persistent OpenCode sessions.
- **Projects and tasks** with phases, dependencies, acceptance criteria, review, evidence, tests, artifacts, decisions, approvals and audit events.
- **Workbench/Central** for OpenCode projects and the 6-role planning hub; the owner's company channel is **Alex**.
- **OpenCode/NVIDIA** execution on the host, with permission/question governance, autonomous mode and a phase-owner routing policy.
- **3D office + dashboard** with real state, agent labels/bubbles, owner decisions in the side panel/chat/Avisos, a task board, resource/usage views and delivery panels.
- **Web delivery guards:** deploy routing to DevOps, deploy before post-deploy, published-build verification, URL inference, duplicate deploy cancellation, archived-project filtering and owner delivery.

It is **not** a multi-tenant SaaS, a database-backed platform, or a hardened production orchestrator for arbitrary complex software (see [Capabilities](#capabilities-and-limitations)).

## Features

- 23-agent roster with hierarchy, direct-manager rules, reviewer model and phase ownership (`SH_PHASES`).
- Persistent OpenCode sessions; one session per company agent; Workbench/Central sessions separate.
- Task lifecycle: backlog/ready/in_progress/waiting/review/blocked/done/cancelled; dependencies, checkpoints, retries/backoff, timeout, stale-session recovery, manager review/escalation and owner decisions.
- Phase routing: lead task → specialist child (`.53`); deploy → Felipe (`.51/.52`); post-deploy → Renata only after deploy (`.54`); URL inference; duplicate deploy cleanup.
- **Autonomy `.57`:** technical permissions/questions automatically handled for full-access employees; manual decision card still available in the agent panel (`.55`) and agent chat (`.56`).
- **Avisos** for owner decisions/approvals; 3D speech bubbles; clickable indicators; 3D agent click opens detail/decision.
- Workbench/Central project registry, OpenCode chat/streaming, permission grants, question/approval cards and read-only side chat.
- Evidence, tests, artifacts, decisions, approvals, token/usage metrics, delivery record and site verification.
- File-based persistence; Docker deployment; host-runner systemd service; safe prompt/MCP activation with rollback.
- Original Claude Code hook office, demo simulation, first-person 3D, adapter stubs and upstream features remain.

## Architecture

```mermaid
flowchart TB
  U[Owner / browser] --> N[Nginx · TLS + app login]
  N --> O[Office :14521<br/>React 3D + Node API + WS]
  O --> A[Workbench gateway<br/>/api/workbench]
  O --> S[Software House orchestrator<br/>/api/software-house]
  O --> M[softwarehouse MCP · 15 tools]
  A --> OC[OpenCode host runner :14522<br/>agent-office-runner.service]
  M --> OC
  OC --> Q[NVIDIA local queue :4097]
  Q --> NV[NVIDIA API]
  OC --> P[/workspace projects/]
  O --> R[host runtime ~/.agent-office-3d<br/>JSON state]
  O --> P
  S --> R
  C[Claude Code hooks · legacy mode] --> O
```

- **Frontend:** React 19, Vite 8, Tailwind 4, Three.js/R3F/Drei, Zustand, react-markdown.
- **Backend:** Node HTTP + `ws`, provider adapters, `OfficeEngine`, chat adapters, Workbench gateway, Software House orchestrator, MCP bridge, static UI/landing.
- **OpenCode/NVIDIA:** host systemd runner, config generated by `npm run software-house:config`, local NVIDIA queue, sessions/permissions/questions/SSE.
- **Persistence:** JSON files (`workbench.json`, `software-house.json`, `permissions.json`, `config.json`, `daily-ideas.json`, `agent-profiles.json`); **no database** for the Agent Office; OpenCode has its own host data directory.
- **3D:** procedural 10-desk office, characters, labels/bubbles, camera/first-person, state driven by engine/store.

Deep dive: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · OpenCode: [docs/OPENCODE.md](docs/OPENCODE.md) · NVIDIA: [docs/AI_PROVIDERS.md](docs/AI_PROVIDERS.md) · agent layer: [docs/AGENT-ARCHITECTURE.md](docs/AGENT-ARCHITECTURE.md).

## Stack

| Layer | Technology / source |
| --- | --- |
| UI | React 19, TypeScript 6, Zustand 5, react-markdown, Tailwind CSS 4, Vite 8 |
| 3D | Three.js 0.187, @react-three/fiber 9, @react-three/drei 10, postprocessing 6 |
| Local service | Node HTTP, `ws`, esbuild-bundled `dist-server/server.mjs`; default `127.0.0.1:4317` |
| Providers/agents | OpenCode 1.19.6 host runner; NVIDIA OpenAI-compatible provider; Claude Code hooks (legacy); MCP stdio bridge |
| AI House | `server/software-house.ts`; `server/workbench.ts`; 23-agent catalog; phases; JSON state |
| Persistence | JSON files on host; OpenCode data dir; no SQL/Redis in Agent Office |
| Tests/build | Vitest 5, jsdom, ESLint 10, `tsc`, Vite, esbuild; 42 test files / 525 pass / 2 skip |
| Deployment | Docker (`Dockerfile`/`Dockerfile.runner`), compose, systemd, Nginx, AWS EC2 reference |

## Multi-agent system

**23 agents / 6 departments** (real count from `shared/software-house.json`). `deploy/host-runner/opencode.json` contains 30 definitions because it preserves 7 legacy/central profiles. Full 23 profiles, responsibilities, skills/limits, managers, teams, access flags, model/tools/permissions and phase ownership: **[docs/AGENTS.md](docs/AGENTS.md)** (English) and **[docs/AGENTES.md](docs/AGENTES.md)** (Português).

```mermaid
flowchart TB
  Owner[Owner] --> Alex[Alex · Executive Director]
  Alex --> Marina[Marina · Project Manager]
  Marina --> Rafael[Rafael · Tech Lead]
  Marina --> Sofia[Sofia · Head of Product & Design]
  Marina --> Bruno[Bruno · Head of Quality & Operations]
  Rafael --> Eng[Victor · Lucas · Gabriel · Eduardo · Pedro · Daniel · Helena]
  Sofia --> Prod[Camila · Isabela · Julia · Beatriz · Clara]
  Bruno --> Ops[Thiago · Felipe · André · Gustavo · Marcelo · Renata]
```

- **How work arrives:** owner → Alex → project/planning task → Marina → lead tasks → phase-owner specialist child; lead reviews; QA/review/security validate; deploy → Felipe; post-deploy → Renata; Alex delivers.
- **How agents interpret/divide work:** each task prompt carries project, phase, acceptance, dependencies, children, evidence and the base protocol; agents act through their own OpenCode session and record checkpoints/evidence. There is no peer-to-peer chat; shared state is the board/files/events.
- **Model/tools/permissions:** one configured NVIDIA model for all 23; OpenCode native tools + 15 `softwarehouse` MCP; role write/shell/web flags; `.57` full access/autonomy; business decisions stay with the owner. Sessions are independent; subagents are native within a root.
- **Concurrency/dependencies:** dependency-gated dispatch, one in-progress task per assignee, global concurrency default 2 (adaptive), review/escalation, retries/backoff/checkpoint, stale-session watchdog and owner/manager unblock.
- **Known limits:** no per-agent model (only an optional queue-level fallback), no vector/shared semantic memory, no direct peer messaging, no per-task sandbox/branch/file lock.

## Integrations

- **OpenCode:** host runner (API 14522) with persistent sessions, native tools, 30 definitions, permissions/questions, SSE and basic auth; Workbench gateway. Details: [docs/OPENCODE.md](docs/OPENCODE.md).
- **NVIDIA:** provider `nvidia`, model ID `nvidia/nemotron-3-ultra-550b-a55b`, context/output 262,144/16,384, local queue :4097, default **1 request at a time** (`NVIDIA_QUEUE_CONCURRENCY` 1–8, default 1), 2 s gap, timeout 300 s, retries, optional `NVIDIA_FALLBACK_MODEL` (default off). Details: [docs/AI_PROVIDERS.md](docs/AI_PROVIDERS.md).
- **MCP:** the `softwarehouse` MCP (15 tools) is generated/installed by the safe prompt installer; task status, evidence, approvals, artifacts and usage flow through it.
- **Workbench/Central:** OpenCode projects and 6-role planning sessions; separate from the 23-agent company and the owner/Alex channel.
- **Claude Code:** original hook-driven office and read-only observation chat remain; the AI House uses OpenCode/NVIDIA.
- **Git/GitHub:** no built-in integration; agents use shell/host credentials. No enforced branch/worktree/PR workflow ([CAPABILITIES](docs/CAPABILITIES.md)).

## Execution flow

```mermaid
sequenceDiagram
  participant O as Owner
  participant A as Alex
  participant M as Marina
  participant S as Phase specialist
  participant W as Workbench/OpenCode
  participant SH as SoftwareHouse
  O->>A: request (Perguntar ao Alex)
  A->>SH: create project + planning task
  A->>M: delegate planning task
  M->>SH: create lead/phase tasks + dependencies
  SH->>S: dispatch ready task (specialist child)
  S->>W: prompt/execute tools
  W-->>SH: state, evidence, permissions/questions
  S->>SH: complete_task + evidence
  SH->>M: review task
  M->>SH: approve_task
  SH->>A: project ready / delivery
  A->>O: final report + URL
```

A ready task can become `in_progress`; agents complete with evidence, then a reviewer approves. Failures retry with backoff/checkpoint; blocked children escalate; stale sessions are aborted/re-dispatched; deploy is routed to Felipe and verified against the published build. Publisher/owner decisions remain auditable in JSON state/events.

## Installation

Quick local (see [installation.md](docs/installation.md) for original hooks/Claude Code):

```bash
git clone https://github.com/leandroslax/agent-office-slax.git agent-office-3d
cd agent-office-3d
npm ci
npm run setup
npm start          # http://127.0.0.1:4317/#/office
```

Requirements: Node ≥20.19 (tests: 22.22.2+/24.15+), npm, Git; browser with WebGL. The AI Software House additionally requires OpenCode 1.19.6+, the host runner, NVIDIA access and the env vars (`OFFICE_WORKBENCH_URL`, `OFFICE_WORKBENCH_PASSWORD_FILE`, `OFFICE_WORKBENCH_ROOT`, `NVIDIA_MODEL`, key file). The Workbench/Software House gateways are disabled without them.

Reference AWS EC2 (details in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) / [deploy/DEPLOYMENT.md](deploy/DEPLOYMENT.md)):

```bash
# office container / host runner already installed per deploy/DEPLOYMENT.md
sudo docker compose -f compose.ec2.yaml up -d --no-build office
npm run software-house:config
# wait for idle, then safe activation (requires sudo):
sudo python3 scripts/apply-team-when-idle.py
```

No credentials are included in this repository. The repository `compose.ec2.yaml` image pin is `.65` (synced with the reference release; the `.57` drift was fixed in this release).

## Usage examples

**Ask the company for a project:** open **Perguntar ao Alex**, send the brief. Alex creates the project, starts the clock and assigns Marina. Use [STATUS.md](docs/STATUS.md) to see the reference Arkanoid case (`test.slax.com.br`).

**Manage work:** **Software House** → Tarefas (board, retry, abort, delivery), Aprovações (owner decisions), Recursos (settings, deploy authorization, autonomous mode, attempts/timeout).

**Answer an agent decision:** click the 3D agent (or **Conversar**) → **Decisão necessária**; or use **Avisos**. With `.57`, technical questions/permissions of full-access employees resolve automatically; business decisions remain.

**Local demo:** `http://127.0.0.1:4317/#/office?demo=1` (simulator; no model/API key).

**Inspect agent roles/limits:** [docs/AGENTS.md](docs/AGENTS.md); Portuguese generated catalog: [docs/AGENTES.md](docs/AGENTES.md).

## Security

Trust model: single trusted owner/host. Nginx TLS + app login + loopback + per-run tokens; but the AI House agents run on the host as `ubuntu` with full technical access in `.57`; no per-agent sandbox; prompt-injection and secret exposure risk; no DB; no per-task file lock; Git credentials inherited from host; no immutable audit. See [docs/SECURITY.md](docs/SECURITY.md) for the full analysis and mitigations. Do not expose `:14521`, `:14522` or `:4097` directly; do not use full access on untrusted repositories.

## Capabilities and limitations

**[docs/CAPABILITIES.md](docs/CAPABILITIES.md)** contains the full matrix (implemented/tested, partial, configuration-dependent, not implemented), the complex reference scenario (Postiz, MoneyPrinterTurbo, yt-dlp, Whisper, FFmpeg, social APIs, AI, Docker, Postgres, Redis, EC2) and the verdict: *not ready for fully autonomous production delivery; usable with supervision and additional hardening*.

Highlights:

| Capability | Status |
| --- | --- |
| Small/medium web app: design → build → QA → deploy | Implemented and tested (Aurora, Arkanoid, Service Desk evidence) |
| Deploy to Linux/EC2/Nginx | Implemented and tested |
| Permissions/questions autonomy `.57` | Implemented and tested |
| Git clone/commit/push | Configuration-dependent via shell; no GitHub governance |
| Multiple projects | Partial: shared host/agents, default concurrency 2 |
| Production monitoring, DB/Redis, durable queue | Not built into Agent Office |
| Per-agent models | Not implemented; optional queue-level fallback is configurable (default off) |

Key limitations: one NVIDIA model/queue and provider timeouts; no per-agent/pre-project sandbox; no file locks/worktrees/branches; JSON state (no DB transactions); no built-in GitHub/CI; no production observability; a 24-agent roster does not exist.

## Roadmap

The original product roadmap is in [ROADMAP.md](ROADMAP.md). Recommended next steps from this audit (not committed features):

1. Reproducible release/deployment (sync compose pin; automated checks).
2. Per-project/task isolation, least-privilege credentials and secret manager.
3. Branch/worktree + PR/CI review and file locks; mandatory tests for delivered projects.
4. Validate/activate a fallback model and per-agent quotas after a load test; observability and budget limits.
5. Durable DB/queue/backups if the platform must run multiple projects/operators; media/worker/GPU and Postgres/Redis support before the complex scenario.
6. Broader browser/load/security/migration/disaster-recovery tests.

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — full architecture, components, communication, persistence, processes, 3D, Mermaid.
- [docs/AGENTS.md](docs/AGENTS.md) — 23 English profiles and coordination.
- [docs/AGENTES.md](docs/AGENTES.md) — Portuguese generated catalog (23 profiles, full responsibilities).
- [docs/AGENT-ARCHITECTURE.md](docs/AGENT-ARCHITECTURE.md) — agent layers, phases, permissions, autonomy (PT).
- [docs/OPENCODE.md](docs/OPENCODE.md) — initialization, sessions, tools, permissions, concurrency, errors, Git.
- [docs/AI_PROVIDERS.md](docs/AI_PROVIDERS.md) — NVIDIA/model/config/limits/retries/fallback.
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — local/EC2, env, services, update, backup, troubleshooting.
- [docs/SECURITY.md](docs/SECURITY.md) — trust model, risks, concurrency, audit, mitigations.
- [docs/CAPABILITIES.md](docs/CAPABILITIES.md) — capability matrix + complex scenario assessment.
- [docs/TECHNICAL_AUDIT.md](docs/TECHNICAL_AUDIT.md) — this audit: counts, evidence, findings, tests, recommendations.
- [docs/STATUS.md](docs/STATUS.md) — current reference status (`.71`, tests, Arkanoid snapshot).
- [docs/original-architecture.md](docs/original-architecture.md) — original hook-driven architecture (preserved).
- [docs/installation.md](docs/installation.md), [docs/agent-chat.md](docs/agent-chat.md), [docs/nvidia-opencode.md](docs/nvidia-opencode.md), [docs/team.md](docs/team.md), [docs/software-house.md](docs/software-house.md), [docs/software-house-report.md](docs/software-house-report.md), [docs/OPERATIONS.md](docs/OPERATIONS.md), [deploy/DEPLOYMENT.md](deploy/DEPLOYMENT.md).

## Tests

```bash
npm run check     # typecheck + lint + tests + build
npm test          # Vitest
```

Latest result: **525 passed, 2 skipped**, 42 test files (the `.57` audit baseline was 524/40). See [TECHNICAL_AUDIT.md](docs/TECHNICAL_AUDIT.md#3-test-result).

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) and run `npm run check` before proposing changes. For AI-assisted changes, preserve evidence, review scope/limits and do not commit secrets/state files. The AI Software House uses the same repository; operational state belongs on the host, not in Git.

## License

MIT — see [LICENSE](LICENSE) and [ATTRIBUTIONS.md](ATTRIBUTIONS.md) for upstream copyright notices. Maintained by [leandroslax](https://github.com/leandroslax) at [leandroslax/agent-office-slax](https://github.com/leandroslax/agent-office-slax). See [ATTRIBUTIONS.md](ATTRIBUTIONS.md).
