# Architecture — Slax AI Data Services

**Audited:** 2026-12-17 · **Reference image:** `.63` · **Reference code:** `139742c` + `.58`–`.65` fixes · **Tests:** 517 passed / 2 skipped

This document describes the implementation found in the source tree: the original hook-driven Slax AI Data Services, the optional AI Software House layer, the OpenCode/NVIDIA runtime, persistence, real-time events, process management and the 3D visualisation. The Portuguese architecture of the 23-agent layer is in [AGENT-ARCHITECTURE.md](AGENT-ARCHITECTURE.md); the generated agent catalog is [AGENTES.md](AGENTES.md).

> **Current agent count:** `shared/software-house.json` contains **23** AI Software House agents. `deploy/host-runner/opencode.json` contains **30** agent definitions: those 23 plus 7 legacy/central profiles (`build`, `plan`, `projetos`, `frontend`, `backend`, `qa`, `devops`). There is no fixed 24-agent roster in the code. See [TECHNICAL_AUDIT.md](TECHNICAL_AUDIT.md#agent-count-audit).

## 1. System context

```mermaid
flowchart TB
  User["Owner / browser"] --> Nginx["Nginx · office.slax.com.br<br/>TLS + app login"]
  Nginx --> Office["Office container<br/>Node service :14521<br/>React 3D UI + REST + WebSocket"]
  Office --> WS["/ws real-time snapshot"]
  Office --> WB["Workbench gateway<br/>/api/workbench"]
  Office --> SH["Software House orchestrator<br/>/api/software-house"]
  Office --> MCP["softwarehouse MCP<br/>15 tools"]
  WB --> OC["OpenCode host runner<br/>:14522 · agent-office-runner.service"]
  MCP --> OC
  OC --> Queue["NVIDIA inference queue<br/>:4097"]
  Queue --> NV["NVIDIA API<br/>integrate.api.nvidia.com"]
  OC --> WS["OpenCode projects & sessions<br/>/workspace"]
  Office --> Files["Runtime JSON files<br/>/app/runtime (host ~/.agent-office-3d)"]
  SH --> Files
  WB --> Files
  Office --> FS["Projects volume<br/>/workspace"]
  OC --> FS
  Nginx --> Site["Published project sites<br/>coffee.slax.com.br, test.slax.com.br, ..."]
  claude["Claude Code (legacy office mode)"] --> Office
```

- The **Office container** is the only public entry point (Nginx terminates TLS; the Office app enforces the owner session); Node listens on loopback. The EC2 reference deployment uses host networking, port `14521`, `/workspace` mounted read-write and the host runtime directory mounted at `/app/runtime` (`compose.ec2.yaml`, `Dockerfile`).
- The **OpenCode host runner** is a systemd service (`agent-office-runner.service`) running as `ubuntu` outside the office container, with the NVIDIA queue at `127.0.0.1:4097` and OpenCode API at `127.0.0.1:14522` (`deploy/host-runner/README.md`, `runner-entry.mjs`).
- The **original office** still runs through Claude Code hook events (`/api/events/claude-code`), the local WebSocket hub and the same `OfficeEngine`. The detailed original diagram is preserved in [original-architecture.md](original-architecture.md); summary in §2.

## 2. Original Slax AI Data Services (hook-driven mode)

`Claude Code` → hook script (`integrations/claude-code/hook.mjs`) → `POST /api/events/claude-code` → provider adapter → `OfficeEngine` → WebSocket `/ws` → `zustand` store → React/Three scene. The demo mode replaces the hook/service half with an in-browser simulator feeding the same `OfficeEngine`; the UI is the same.

| Component | Path | Responsibility |
| --- | --- | --- |
| Hook | `integrations/claude-code/hook.mjs` | Whitelists/sanitises session/tool events; posts with a short timeout; never blocks the terminal. |
| Local service | `server/app.ts`, `server/index.ts`, `server/core/*` | HTTP + ws, static UI, security, ingest, state, chat, Workbench/Software House gateways. |
| Adapters | `server/adapters/*` | Claude Code (implemented), OpenCode, registered/provided stubs. The AI house uses OpenCode sessions directly. |
| Engine | `shared/engine.ts` | Deterministic agent state machine, desks, activity, snapshot and subscriptions. |
| UI | `src/app/*`, `src/office/*` | Panels, sidebar, detail, settings, 3D office, characters, labels/bubbles, camera/first person. |
| Persistence | JSON files, host runtime | See §5. |

Events, hooks and real time: Claude Code hooks are POSTed; engine transitions are pushed on `/ws`; the Workbench has its own SSE/streaming for OpenCode messages; the Software House panel polls/uses REST and the Workbench gateway. The 3D and the panels read the same store/engine snapshot.

## 3. AI Software House layer

```mermaid
flowchart LR
  Owner["Owner"] -->|"Perguntar ao Alex"| Alex["Alex · executive"]
  Alex -->|"create_project + planning task"| Marina["Marina · project manager"]
  Marina -->|"lead tasks"| Leads["Rafael / Sofia / Bruno"]
  Leads -->|"auto specialist child"| Specialist["Phase owner specialist"]
  Specialist -->|"evidence / checkpoint"| Review["Lead review + QA + owner criteria"]
  Review -->|"approve_task"| Delivery["Alex delivery"]
  SH["SoftwareHouse scheduler"] -->|"dispatch, retries, timeouts, routing"| OC["OpenCode employee sessions"]
  OC -->|"state, permissions, questions"| SH
  SH -->|"projects/tasks/events/approvals"| Files["software-house.json"]
  Broker["Workbench gateway"] --> OC
  Broker --> Files2["workbench.json + permissions.json"]
```

- **Orchestrator:** `server/software-house.ts`. It owns project/task state, the scheduler tick (default 2.5 s), dependency checks, dispatch, checkpoint/retry/backoff, review escalation, owner decisions, stale-session recovery, phase routing, deploy verification and delivery.
- **Workbench gateway:** `server/workbench.ts`; a local-only gateway to the OpenCode host runner. It owns project/session registry, persistent employee sessions, permissions/questions, full access/autonomous mode, streaming and project chat.
- **Agent definitions:** `shared/software-house.json` (catalog) and the generated `deploy/host-runner/opencode.json` (agent prompts). The 23 agents and their roles/phases are in [AGENTES.md](AGENTES.md) / [AGENTS.md](AGENTS.md).
- **Company hierarchy:** Alex → Marina → Rafael/Sofia/Bruno → specialists. The direct manager/reviewer model is in `shared/software-house.ts` (`shAgent`, `shReports`, `SH_MANAGEMENT_IDS`, phase data).
- **Owner channel:** the owner talks to Alex through the Software House chat (`POST /api/software-house/chat`, `software-house.alexSnapshot()`); other employees are hidden work sessions.
- **Autonomy (`.57`):** employee full-access sessions auto-approve technical permissions and auto-answer technical questions; the owner can revoke full access/autonomous mode. Business decisions remain recorded as approvals/events. Details: [AI_PROVIDERS.md](AI_PROVIDERS.md), [SECURITY.md](SECURITY.md).

## 4. Task lifecycle and routing

```mermaid
flowchart TD
  A[created] --> B{requires approval?}
  B -- yes / pending --> W[waiting]
  B -- no --> Rq{dependencies done?}
  Rq -- yes --> R[ready]
  Rq -- no --> W
  W -->|approval + deps| R
  R -->|dispatch| P[in_progress]
  P -->|complete_task| V[review]
  V -->|approve_task| D[done]
  V -->|reject / changes| R
  P -->|blocked / timeout / provider| Bl[blocked]
  Bl -->|owner/manager retry| R
  P -->|watchdog abort / stale| R
  P -->|cancel/supersede| C[cancelled]
  D --> M[parent advances / delivery]
```

- **Phases:** `intake`, `requirements`, `scope`, `backlog`, `architecture`, `design`, `build`, `integration`, `review`, `test`, `security`, `deploy`, `postdeploy`, `docs`, `delivery` (`SH_PHASES`).
- **Role routing:** `ensureSpecialistRouting()` (`.53`) sends a lead's task to the phase-owner specialist as a child; `ensureDeployRouting()` (`.51/.52`) routes deploy to DevOps, deduplicates retries, infers a missing project URL; `ensureDeployBeforePostdeploy()` (`.54`) forces deploy before post-deploy. The lead stays as reviewer.
- **Concurrency:** `settings.maxConcurrent` (default 2) and adaptive `effectiveConcurrency` reduce parallelism after recent provider failures; one task per assignee (only an in-progress task blocks another task of the same agent). The Workbench additionally enforces its own non-employee concurrency limits.
- **Checkpoints/retries:** `update_task.checkpoint`, retry backoff, bounded attempts, `recoverStaleBusySessions`, `recoverStuckManagerReviews`, `escalateBlockedChildren`, `reconcileOwnerReviewDecisions` (`server/software-house.ts`).
- **Delivery:** `buildDelivery` + `verifyPublishedBuild` compare the local `dist/index.html`/assets to the published URL; HTTP 200 of an old build is not publication. Auto-closeout and deploy-required guards are in `ensureWebPipeline`.
- **Review:** `submitManagerReview`, bounded review nudges (3), escalation to the next manager/Alex, owner approval when the top reviewer cannot conclude. `softwarehouse_approve_task` is only accepted from the reviewer.
- **Same-file concurrency:** the platform has **no per-task file lock, worktree or branch isolation**; this is an explicit risk (see [SECURITY.md](SECURITY.md#concurrency-and-data-integrity)).

## 5. Persistence (files, no database)

The platform uses **JSON files on the host, not a database**; there is no SQL/Postgres/Redis in the Agent Office application. Project code lives in `/workspace/software-house/projects/<name>` (AI House) and `/workspace/<project>` (Workbench/Central).

| File (host runtime, `~/.agent-office-3d`; container `/app/runtime`) | Written by | Contains |
| --- | --- | --- |
| `config.json` | setup/local service | `version`, `host`, `port`, local token |
| `workbench.json` | `server/workbench.ts` | Workbench projects, sessions, native agents, fullAccess flags |
| `permissions.json` | `server/workbench.ts` | Autonomous mode, persistent grants |
| `software-house.json` | `server/software-house.ts` | Projects, tasks, approvals, decisions, events, tests, artifacts |
| `daily-ideas.json` | `server/daily-ideas.ts` | Daily ideas/research state |
| `agent-profiles.json` | `server/personalization.ts` | Agent name/appearance personalization |
| `nvidia.key` / `opencode-password` (host secrets) | host/setup | NVIDIA key / OpenCode basic-auth password; never in git |

OpenCode itself persists sessions and history under `/opt/agent-office-host/data/opencode` (host). The Workbench and Software House files are written with file I/O; there is no transactional database and no built-in multi-node replication. Backups are host filesystem/image/safe-installer backups (see [DEPLOYMENT.md](DEPLOYMENT.md)). The 3D/UI does not write project code; OpenCode agents do.

## 6. OpenCode/NVIDIA runtime

- **OpenCode** runs as `agent-office-runner.service` on the host. It is initialized from `/opt/agent-office-host/config/opencode/opencode.json` (generated from `deploy/host-runner/opencode.json` by `npm run software-house:config`). It exposes the API on `127.0.0.1:14522` with Basic Auth; the Workbench uses `OFFICE_WORKBENCH_URL` and `OFFICE_WORKBENCH_PASSWORD_FILE`.
- **Sessions:** the 23 employees have one persistent OpenCode session each (created by `ensureEmployeeSession` in `server/workbench.ts`); Alex's session is the owner chat. Subagents are native children of a root. The 7 legacy/central definitions have their own sessions; **different employee agents do not share a session**. Shared data is the task board/state/files, not LLM context.
- **Tools:** OpenCode's native toolset (`bash`, `read`, edit/write, search, etc.) plus the 15-tool `softwarehouse` MCP. The native `task` tool is disabled for the Software House; the orchestrator assigns work. The base prompt and per-agent instructions are in `deploy/host-runner/software-house-base.md` and `shared/software-house.json`.
- **Permissions/questions:** OpenCode asks; the Workbench proxies permission/question replies; the `.57` policy auto-approves/answers for full-access employees. The owner can still revoke.
- **Concurrency:** Workbench limits non-employee work; Software House limits total in-progress tasks; the NVIDIA queue defaults to one request at a time (configurable concurrency; optional fallback).
- **Failure handling:** provider errors/timeouts are recorded; retry/backoff; stale busy sessions are aborted/re-dispatched; the runner-maintenance marker blocks prompts during safe config updates. GitHub/Git is **not** a dedicated integration: agents use the shell and host credentials; there is no enforced branch/worktree/PR workflow. More: [OPENCODE.md](OPENCODE.md).

## 7. NVIDIA provider

- AI House path: OpenCode (`providerID: nvidia`) → local queue `http://127.0.0.1:4097/v1` → NVIDIA API. The configured model ID is **`nvidia/nemotron-3-ultra-550b-a55b`** (provider `nvidia`; host global selector `nvidia/nvidia/nemotron-3-ultra-550b-a55b`), with 262,144-token context and 16,384-token output in the host config.
- The queue serialises inference, applies a minimum gap, retries 429/502/503/504 and enforces a 300-second timeout. The direct side-chat (`server/chat/nvidia.ts`) uses the NVIDIA API directly with its own retries; it is not the AI House runtime. Details and limitations: [AI_PROVIDERS.md](AI_PROVIDERS.md).

## 8. 3D visualisation and data flow

`src/office/` renders a procedural 10-desk office (Three.js/R3F) and characters driven by `OfficeEngine` snapshots. `src/app/` contains the dashboard, task board, agent detail, Avisos, Workbench/Central panels, chat and decision cards. Clicks on a character select the agent; the side panel reads `store`/`softwareHouse`/`workbench` state and can answer/approve; bubbles read the owner-alert store or chat text. The office shows real agent state and workplace; `.63` lets design/QA leads decompose into parallel children (one per independent part) instead of auto-routing to one specialist; `.61` gives the 10 desks to working agents, keeps working overflow home, and lets up to two idle agents visit the lounge occasionally (6 min of every 20); no minimum team/forced managers.

## 9. Deployment topology

```mermaid
flowchart LR
  L["Browser"] -->|HTTPS + app login| N["Nginx"]
  N -->|proxy| O["office container :14521"]
  O -->|REST /api/workbench| W["host runner :14522"]
  O -->|REST /api/software-house| S["softwarehouse state + MCP"]
  W --> Q["NVIDIA queue :4097"]
  Q --> NV["NVIDIA API"]
  O --> Vol["/workspace (projects)"]
  W --> Vol
  O --> Run["/app/runtime -> host ~/.agent-office-3d"]
  S --> Run
  W --> Data["/opt/agent-office-host/data/opencode"]
```

The repository's `compose.ec2.yaml` now pins `.65`, matching the reference EC2 deployment (the previous `.57` drift from `.21` was fixed in `.58`). See [TECHNICAL_AUDIT.md](TECHNICAL_AUDIT.md#5-findings). Local mode uses `http://127.0.0.1:4317` (`scripts/lib/paths.mjs`), not the EC2 port.

## 10. Security and limitations

The system is designed for a trusted owner/host: it has loopback bindings, per-run tokens and Nginx TLS + app login, but the AI House agents run commands **on the host as `ubuntu`** (and, under `.57`, with technical permissions auto-approved). There is no per-agent filesystem/network sandbox, no database, no built-in GitHub integration, no per-agent model, and no durable multi-node queue. Read [SECURITY.md](SECURITY.md) and [CAPABILITIES.md](CAPABILITIES.md) before giving it production credentials or concurrent complex projects.

## Evidence

`package.json`, `server/app.ts`, `server/index.ts`, `server/workbench.ts`, `server/software-house.ts`, `shared/software-house.ts`, `shared/software-house.json`, `shared/engine.ts`, `src/app/*`, `src/office/*`, `deploy/host-runner/*`, `compose.ec2.yaml`, `Dockerfile`, `tests/*.test.ts`, `docs/software-house.md`, `docs/installation.md`.
