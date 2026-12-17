<div align="center">

<img src="public/favicon.svg" alt="Agent Office 3D logo" width="88" height="88" />

# Agent Office 3D

**Your AI agents. Your virtual office.**

Watch your AI coding agents work as characters in a 3D office, in real time —
driven by real Claude Code hook events, entirely on your own machine.

[![License: MIT](https://img.shields.io/badge/license-MIT-77DD77.svg)](LICENSE)
[![Node >= 20.19](https://img.shields.io/badge/node-%3E%3D20.19-77DD77?logo=node.js&logoColor=white)](https://nodejs.org/)
[![CI](https://github.com/leandroslax/agent-office-slax/actions/workflows/ci.yml/badge.svg)](https://github.com/leandroslax/agent-office-slax/actions/workflows/ci.yml)
[![Live demo](https://img.shields.io/badge/demo-GitHub%20Pages-77DD77)](https://vitormenoli.github.io/agent-office-3d/)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-77DD77.svg)](CONTRIBUTING.md)
[![Fork: AI Software House](https://img.shields.io/badge/fork-AI%20Software%20House-f6c177.svg)](https://github.com/leandroslax/agent-office-slax)

**English** · [Português (BR)](README.pt-BR.md)

**This fork:** [leandroslax/agent-office-slax](https://github.com/leandroslax/agent-office-slax) · [AI Software House](#ai-software-house-fork) · [Fork deployment](https://office.slax.com.br)

[Upstream demo](https://vitormenoli.github.io/agent-office-3d/) ·
[Fork deployment](https://office.slax.com.br) ·
[Quick start](#quick-start) ·
[Claude Code integration](docs/claude-code-integration.md) ·
[Troubleshooting](docs/troubleshooting.md)

</div>

---

> **AI Software House fork.** This fork adds a 23-agent virtual software company on top of the same 3D office: OpenCode/NVIDIA orchestration, approval and audit, home office, project separation, automatic deploy and real waiting reasons. The original Claude Code office, hooks, first-person view and demo remain intact. See [AI Software House](#ai-software-house-fork), the [catalog of the 23 agents](docs/AGENTES.md), the [current state](docs/STATUS.md) and the [technical report](docs/software-house-report.md).

![The Agent Office 3D office in demo mode with several Claude Code agents and a subagent](docs/screenshots/office.png)

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/agent-panel.png" alt="Agent detail panel with state, current tool and recent activity" /></td>
    <td width="50%"><img src="docs/screenshots/landing.png" alt="Agent Office 3D landing page" /></td>
  </tr>
</table>

<p align="center"><img src="docs/screenshots/live-claude-code.jpg" alt="Live mode with a real Claude Code session and three subagents" /><br /><sub><b>Live mode, real data:</b> a real Claude Code 2.1.336 session (main agent + 3 parallel <code>Explore</code> subagents) captured during testing — Portuguese UI.</sub></p>

## AI Software House (fork)

<p align="center"><img src="deploy/team-live.png" alt="AI Software House dashboard with the 23-agent company, projects, tasks and approvals" /><br /><sub><b>AI Software House:</b> the 23-agent company, task board, approvals and operational dashboard running in the 3D office.</sub></p>

This fork turns the office into a **virtual software company**. The original hook-driven Claude Code office remains available; the AI Software House is an additional layer with its own roster, task board, approvals, dashboard and OpenCode/NVIDIA runtime. The legacy **Central de projetos** and its 6-role team are preserved as a separate planning hub.

### Company and roles

- **23 named agents in 6 departments:** Diretoria executiva (Alex), Gerenciamento de projetos (Marina), Produto e design (Sofia), Engenharia de software (Rafael), Qualidade e segurança (Bruno) and Infraestrutura e operações.
- **Hierarchy:** Alex → Marina → Rafael/Sofia/Bruno → specialists. Each agent has a fixed role, limits, individual instructions and a direct manager.
- **Alex** is the owner's single channel (`Perguntar ao Alex`); the other 22 work sessions are hidden from the normal history but are monitored in the office. Every agent has a persistent OpenCode session.
- Technical roles can edit code; design/documentation/QA roles do not edit production code. The direct manager validates; specialists cannot mark their own work as done.
- See the [catalog of the 23 agents](docs/AGENTES.md) (role, manager, team, responsibilities, skills, limits and phase ownership), the [current state](docs/STATUS.md), the [architecture](docs/AGENT-ARCHITECTURE.md), [docs/team.md](docs/team.md), [docs/software-house.md](docs/software-house.md) and the [report](docs/software-house-report.md).

### Office, home office and 3D

- **Permanent minimum team:** 1 coordinator + 2 configurable analysts (default Marina, Camila and Isabela) always stay in the office, even when idle or without projects. The other 20 start in **home office** and can choose the office with `softwarehouse_set_workplace`; the office has 10 desks. Unavailable members are substituted automatically from the same eligible pools.
- **Location and state are independent:** the 3D represents the physical office and is **not filtered by status, location, project or selection**. The minimum team is always visible, even when idle/blocked; home-office agents work normally without moving. Filters still apply to lists, indicators and Home Office and never change location or state.
- The **Home Office** panel lists the 20. The **location filter** combines with the **status filter**; the `Todos` filter does not bring home-office agents into the 3D.
- **Clickable left-panel indicators:** Total, Working, Idle, Waiting, Blocked, Available, In office and Home office, fed by real WebSocket data. Each expands name, role, department, location, state, project, task, time in state and wait/block reason; clicking a name opens the individual panel. The sidebar shows the minimum team's names/roles in the office and explains that original Claude Code agents may rest/leave when idle.
- **Real wait relations (`.25`):** for every waiting/blocked agent the system exposes **which tasks of which agents it is waiting for** (children, dependencies, approval or review) and, on the other agent, **who is waiting for its task** and which task is in progress. The 3D label shows the awaited agent (e.g. “Waiting for Sofia”); clicking the label opens the detail (chat remains in the **Conversar** button). The indicator list and the **Waiting for** / **Awaited by** sections show title, status and the other agent as a link to open its panel. Example: Marina waits for Sofia's design task, which waits for Beatriz's SVGs; Beatriz sees her task in progress and that Sofia is waiting for it.
- The **23-agent company is always counted** in lists/indicators regardless of the displayed project; the current project's original Claude Code agents are added when present. In `Central de projetos` with 3 original agents, the total is 26 = 23 + 3; in the Software House view it is 23. Original agents appear in the 3D only while active (original behavior) and may rest/leave when idle; the AI Software House minimum team remains. The `Central de projetos` meta stays out of `Todos`; `Central de projetos` and `Software House` remain hidden from the created-projects list.
- The **Avisos** button in the top bar holds the full-access notices with a counter; pending permission cards stay on screen because they require an immediate decision.

### Workflow, approvals and audit

- Task board with hierarchy, dependencies, concurrency limit, per-task timeout, retries, loop prevention, child tasks and review escalation.
- Every delivery needs **evidence**: files, commands, tests, URLs or artifacts. Tests are recorded with `softwarehouse_record_test`; artifacts with `softwarehouse_record_artifact`.
- Publication/deploy tasks require approval. This fork adds a **standing owner deploy authorization** (`autoDeploy`, default on): the approval is recorded automatically with the owner as decision-maker and an audit note, and the team proceeds to deploy after tests. It can be disabled in **Software House → Configurações**.
- The only external directory allowed for a deploy is the publication target registered in the project (`repo`/`url`); all other directories remain blocked.
- **Waiting reasons are real:** the generic `software-house.permission` label was replaced by blocked task, child tasks, pending/rejected approval, dependencies, review, or provider error. The reason appears in the detail panel, sidebar and Home Office.
- The review handoff no longer aborts an active review turn (`.21`); the top reviewer (Alex) keeps receiving validation after the three-nudge cap so a review cannot stall forever.
- **Permissions, autonomy and owner decisions:** the permission card offers Allow once, Always allow this operation, All authorized operations of this project, All authorized operations of the Software House, Allow everything (full access) and Deny. Persistent grants live in `permissions.json` on the host and can be revoked in the dashboard. Since `.57`, **Autonomous Mode is on** and the 23 Software House agents have full access: technical permissions (including `sudo`, `/etc/nginx`, vhost, DNS, SSL and deploy) are auto-approved and technical questions are auto-answered. Irreversible business decisions remain with the owner; the owner can revoke access. See [STATUS](docs/STATUS.md) and [architecture](docs/AGENT-ARCHITECTURE.md).
- **Operational recovery:** exponential backoff (30s → 60s → 120s…, capped at 10 min), per-task checkpoint, resume in the same persistent session, recovery of interrupted tasks after restart, duplicate prevention, urgency/critical-path priority, adaptive concurrency (reduces on recent provider failures), redistribution to an available peer and handling of NVIDIA/OpenCode failures.
- **Blocked-child escalation (`.26`):** when a child task is blocked (e.g. timeout after using all attempts), the system prompts the direct manager with the task, reason and options (reopen with checkpoint, split, cancel/recreate or redistribute) instead of leaving the whole chain parked. The owner can tune **Attempts** and **Timeout** in Software House → Resources; very large tasks should be split.
- **Standing agent autonomy (`.57`):** with full access, the 23 Software House agents get technical permissions (including sensitive deploy/infra) auto-approved and technical questions auto-answered; the base prompt stops asking for permission. Irreversible business decisions remain recorded.
- **Decision also in the agent chat (`.56`):** the Software House agent chat now shows the decision card for questions/permissions; answering via the card resolves the pending input and clears Avisos/bubble. A normal chat message does not answer the `question` tool.
- **Decision in the agent panel (`.55`):** clicking the 3D agent opens its side panel with the pending decision — OpenCode permission, question with options and owner approval — with action buttons right there.
- **Deploy → post-deploy sequencing (`.54`):** post-publication validation is routed only after the deploy is done; the deploy guard no longer mistakes Renata (post-deploy) for Felipe's deploy path; restores the deploy when post-deploy was triggered too early.
- **Specialist per phase (`.53`):** a lead receives the task and the phase owner specialist becomes its child automatically (QA→Thiago, deploy→Felipe, postdeploy→Renata, design→Julia, docs→Clara, etc.), with the lead as reviewer; fixed “approval already decided” when creating a child of an auto-approved deploy; DNS/vhost/SSL blockers become an owner decision in Avisos + bubble.
- **Inferred URL and duplicate deploys (`.52`):** the guard infers the URL from title/brief when a project was created without `url`, acts even without the field, and cancels duplicate attempts when a DevOps path is already active.
- **Deploy routed to DevOps (`.51`):** a deploy task assigned to a lead automatically creates the DevOps child for Felipe, with the lead as reviewer; duplicate attempts are cancelled. Fixes Marina waiting on two Bruno deploys while Felipe was available.
- **Archived project tasks hidden (`.50`):** the Tasks board ignores tasks of archived projects; a “Show archived project tasks” checkbox exists. Previously archiving hid the project in Resources but its tasks stayed on the board.
- **Leadership on site (`.49`):** while any project is active/paused — or a manager is working on a request, such as Alex reading the owner's prompt — Alex and every lead (Marina, Rafael, Sofia, Bruno) stay in the office, within the 10 desks.
- **Live state in the office (`.48`):** the main screen now also shows “Working” while the OpenCode session is busy even without a task on the board (e.g. Alex reading the owner's request), eliminating “Available on screen / Working in chat”.
- **Safe installer requires sudo (`.47`):** the prompt/MCP installer now refuses to run without root instead of looping in maintenance, preventing a stuck “OpenCode is being updated” warning.
- **Archive Software House project (`.46`):** “Archive project” on completed projects; it leaves the list while delivery/site remain. Software House projects are not OpenCode/Central projects.
- **Web architecture and alerts (`.45`):** web playbook in the base prompt; guard that auto-creates deploy and registers final delivery after a verified build; permission/question/decision alerts in Avisos and in the agent speech bubble.
- **Verified publication (`.44`):** `published` now requires the URL to serve the same assets as the local `dist`; HTTP 200 from an old site does not count. Prompt requires copying the build and checking the published asset.
- **Completed-project card (`.43`):** with no open tasks the board shows “Project completed — no pending tasks” with done/closed counts; delivery also aborts waiting sessions so no residual “Waiting” agent remains.
- **Owner delivery and proportional QA (`.42`):** “Concluir entrega” closes the project, cancels open tasks, verifies the URL and records QA as pending; QA guidance is now proportional (build/assets/URL/acceptance, no Playwright/screenshots/accessibility beyond the request).
- **Real progress (`.41`):** agents report 0–100 via `update_task` (progress); without a report, leaves use a state estimate: in progress 50%, review 90%, done 100%. A running QA no longer stays at 0%.
- **Card progress (`.40`):** each task shows a progress bar and percentage; parents use completed children (e.g. 1/4 → 25%) and leaves use 100% done / 0% in progress.
- **More attempts (`.39`):** the Attempts selector goes from 1 to 10; resuming a blocked task sets its limit to the highest of task limit, attempt+1 and the configured value (previously it only added +1).
- **Resume a blocked task (`.38`):** the owner can resume a blocked task in Software House → Tasks; it gains one extra attempt, leaves the block and unblocks its parent. The UI previously only offered abort.
- **Owner decision applied to the review (`.37`):** approving “Validar entrega revisada” now concludes the review task (rejecting returns it to the assignee); the project reviewer, such as Alex, is included in the office team.
- **Owner chat with the manager (`.36`):** the orchestrator no longer aborts the manager's review session when the review is paused awaiting the owner's decision, so Alex's chat replies no longer turn into “Aborted”.
- **Per-project office team (`.35`):** each active project brings its coordinator/manager, at least 2 analysts and its open-task agents into the office; the global floor (1 coordinator + 2 analysts) remains. The total varies from 3 to 10 people with the workload, the rest working from home.
- **Real context in the detail panel (`.34`):** the agent panel now shows the current work or review with project, path, assignee/reviewer, phase, children, evidence and summary; the legacy message mentioning “original Claude Code agents” was removed. The Software House team uses OpenCode/NVIDIA.
- **Stability audit (`.33`):** watchdogs for busy sessions without an active task (abort a stuck turn and release `ready` tasks without interrupting a wait for an owner permission), top-reviewer limit (Alex) with an owner decision in **Avisos** and Approvals, plus the earlier guards for loops, timeouts, permissions and dependencies.
- **Manager review loop (`.32`):** when child tasks finish, the manager is reactivated to review/complete, but at most 3 cycles. Then the parent goes to the next manager's review (e.g. Marina → Alex), instead of being re-dispatched forever until timeout. Already-blocked tasks whose children are all done are recovered to that review automatically.
- **Lounge with TV/PS5 (`.31`):** a TV with a PS5 console was added in front of the sofa; both sofa seats became console spots. **Available/idle** agents may choose to play, just like ping-pong and the arcade, and hold a controller; the furniture participates in collision/navigation. The screen faces the sofa (the default camera sees the back; rotate the camera to see the game).
- **Avisos with pending permissions (`.30`):** the top-bar **Avisos** button counts and lists **every pending permission request**, from any session/agent; the menu shows agent, tool, commands, sensitivity reason and Allow once/Deny actions, alongside the full-access notices. The complete scoped “always” options remain on the permission card.
- **Local checks and visibility (`.29`):** `curl`/`wget` to `localhost`, `127.0.0.1` or `[::1]` are not treated as an external request and no longer park the agent. Truly pending sensitive permissions of full-access sessions now appear in the approvals list (they were hidden), with the reason and decision options.
- **Approved retry releases the parent (`.28`):** if a manager redoes the work in an approved/done retry task, the superseded blocked original is automatically cancelled instead of holding the parent task. The system records the event and keeps the history.
- **Legacy labels (`.27`):** tasks already persisted with “Gestor aguardando as tarefas-filhas.”/“Aguardando tarefas-filhas.” now show the real reason (agent and task), without hiding the relation.
- **Click and reason (`.26`):** clicking the character or the agent label opens the **detail** (chat remains in the Conversar button). The employee chat panel shows the **Situação** and awaited tasks, with **Ver detalhes do agente**. The **Working** indicator now includes planning, review, testing and meeting (consistent with the top bar's “3 active”).
- **Real monitoring:** inference queue, running/awaiting tasks, average runtime, retries, provider failures, interrupted sessions, block reasons, last activity and tokens by agent/project in the dashboard.
- **Automatic delivery:** completing a project records summary, participating agents, absolute directory, repository, URL, ports, containers, tests, verified deploy status and pending items. The summary is available in the project panel and Alex's snapshot; a project can only be completed when all tasks are done/cancelled, never merely because sessions ended.
- Audit events, decisions, approval decisions and token consumption are visible in the **Software House** dashboard. Tokens, credentials and operational state live only on the host, not in git.

### OpenCode and NVIDIA

- The AI Software House uses the **OpenCode host runner** (`agent-office-runner.service`) with 23 custom agents and a **15-tool `softwarehouse` MCP** (including `update_task.checkpoint`).
- Native `task` delegation is disabled because OpenCode 1.19.6 does not support nested delegation; the orchestration layer assigns and dispatches tasks instead.
- Inference uses the configured **NVIDIA** model (shared inference queue). The host runner config is generated by `npm run software-house:config`; the safe installer `scripts/apply-team-when-idle.py` applies it when prior work is idle.
- The fork's deployment is at [office.slax.com.br](https://office.slax.com.br) (behind Basic Auth). [deploy/DEPLOYMENT.md](deploy/DEPLOYMENT.md) documents the EC2 deployment, images and rollback.

### Projects and examples

Projects worked in this fork include **Service Desk SLAX**, **Site Legal**, **Aurora Coffee** and **Arkanoid de Teste** (`test.slax.com.br`). Their operational state is on the host and is not committed. The AI Software House creates and tracks its own projects through Alex; the Workbench/Central can track the user's created projects. Neither list includes the other's internal meta entries.

### Current state

- Release: `agent-office-3d:software-house-20261217.57`.
- `npm run check`: **524 passing tests, 2 skipped** at the `.57` baseline, including dedicated tests for orchestration, permissions/autonomous mode, recovery/backoff/checkpoint, minimum team, location/state filters, clickable indicators, delivery and deploy authorization.
- Known limits: the AI Software House needs the OpenCode/NVIDIA runner and host state; it is not a static browser demo. Deploy automation can be disabled by the owner; the deployment target must be registered per project. The fork is public at [leandroslax/agent-office-slax](https://github.com/leandroslax/agent-office-slax).

## What's new in v0.2

- **Walk into the office.** Press **F** (or *Enter the office*) and you become a character
  (labeled **YOU**): walk with **WASD**, look with the mouse, run with **Shift**. Walls, desks and
  furniture block you.
- **See as the agent.** Next to an agent, press **V**: the camera moves into its eyes and its
  monitor shows what it is doing right now — task, tool, file name (only with `shareFileNames`)
  and its activity log. **V** again brings you back.
- **Talk to an agent** *(opt-in)*. Next to an agent, press **E**: ask what it is doing and the
  answer types out in a balloon over its head and in the chat panel; the agent turns to face you.
  Who answers is a **read-only copy of the agent's Claude Code session, with the same memory** —
  nothing you say reaches the agent in the terminal. Off by default, see
  [docs/agent-chat.md](docs/agent-chat.md).
- **"Next versions" board** on the office wall: Codex and Antigravity support, other agents, more
  maps (futuristic office, house, spaceship) and floors/rooms by project. See [ROADMAP.md](ROADMAP.md).

Every move between the overview, first person and the agent's eyes is a smooth 0.5 s transition.

## Why

A terminal is great for one agent. When you run several Claude Code sessions, each spawning
subagents, it gets hard to know who is working, who finished and — most importantly — who is
**waiting for you**. Agent Office 3D turns every session and subagent into a character in a cozy
isometric office, so you can tell at a glance.

- **The original office is free and open source** (MIT) and uses **no AI tokens** — it only reads hook events (the optional agent chat is the one exception, and it is off by default). The fork's optional **AI Software House** uses the OpenCode/NVIDIA model, so that workflow consumes tokens; see [AI Software House](#ai-software-house-fork).
- **Local-first.** No telemetry, no cloud, no account. Nothing leaves your machine.
- **Never slows Claude Code down.** Hooks are async, always exit `0` and never print anything.

## Features

- **Real-time from real hooks** — sessions, prompts, tool calls, permission prompts, notifications,
  subagents and failures, streamed over a local WebSocket.
- **A character per agent and subagent** — each session gets a desk and a color; subagents join
  linked to their parent, with their task title, and leave when they finish.
- **Honest states** — `available`, `working`, `waiting`, `done`, `error`, `disconnected`,
  `unknown`. Errors only come from real failure events; silence becomes `unknown`, never `error`.
- **Many sessions and projects** — filter by project or session, see who needs attention first.
- **Camera controls** — orbit, zoom, pan, focus a character, follow it around.
- **First person** — walk among your agents, look through their eyes at their live monitor, and
  (opt-in) talk to a read-only copy of them.
- **Demo mode** — a fully client-side simulator, always labeled
  **“DEMO MODE — SIMULATED DATA”**. The hosted site runs demo mode only.
- **English and Português (BR)** across the whole interface.
- **Provider-agnostic core** — a small adapter interface; Codex, OpenCode, Gemini CLI and
  OpenClaw adapters are on the roadmap.
- **AI Software House (fork)** — 23 named agents in six departments with hierarchy, task board, evidence and manager validation, approval/audit, home office, project separation, automatic deploy and real waiting reasons. See [AI Software House](#ai-software-house-fork).

## Quick start

Requirements: **Node.js >= 20.19**, **Git**, and **Claude Code >= 2.1** for live mode
(demo mode needs nothing but a browser with WebGL). The optional AI Software House additionally needs **OpenCode 1.19.6+**, the host runner and the NVIDIA model; see below. Running the test suite (`npm test`,
`npm run check`) needs **Node.js 22.22.2+ or 24.15+**.

```bash
# this fork is public
# upstream: https://github.com/vitormenoli/agent-office-3d
git clone https://github.com/leandroslax/agent-office-slax.git agent-office-3d
cd agent-office-3d
npm install
npm run setup
npm start
```

Then open a **new** Claude Code session in any project (`claude`). Your agent walks into the office.

> **Windows:** everything works in PowerShell, Windows Terminal and Git Bash. If PowerShell says
> `npm.ps1 cannot be loaded because running scripts is disabled`, use `npm.cmd` instead
> (`npm.cmd run setup`). See [docs/installation.md](docs/installation.md).

### Updating from v0.1

Stop the service (Ctrl+C), then, inside the `agent-office-3d` folder:

```bash
git pull
npm install
npm start -- --rebuild
```

`--rebuild` makes sure the new version is built. Your hooks and `config.json` stay as they are.

### What `npm run setup` does

1. Checks your Node.js version (>= 20.19).
2. Builds the app and the local service.
3. Creates `~/.agent-office-3d/config.json` with a **random local token** (never printed).
4. Detects Claude Code and **asks** where to install the hooks:
   - **All projects** — your user settings, `~/.claude/settings.json`
   - **One project** — `<project>/.claude/settings.local.json` (personal settings, normally
     git-ignored; the installer does not edit `.gitignore`, so check `git status` if the file is new)
   - **Skip** — install later with `npm run hooks:install`, or only use demo mode
5. **Backs up** the settings file to `~/.agent-office-3d/backups/` before changing anything, and
   only adds entries marked `--agent-office-3d`. Your other settings and hooks keep their values
   and order (the file is rewritten as 2-space JSON, so custom whitespace is normalized).

Non-interactive: `npm run setup -- --yes --scope project --project ../my-app`.

### AI Software House (fork)

The AI Software House needs the OpenCode host runner and the NVIDIA model. The 23 agents, the `softwarehouse` MCP, the 15-tool operations layer and the safe activation are documented in [docs/software-house.md](docs/software-house.md), [docs/nvidia-opencode.md](docs/nvidia-opencode.md) and [deploy/DEPLOYMENT.md](deploy/DEPLOYMENT.md). `npm run software-house:config` regenerates the OpenCode configuration for the 23 agents. The fork deployment is at [office.slax.com.br](https://office.slax.com.br) (private, behind Basic Auth). Day-to-day state (projects, tasks, sessions, approvals, tokens) lives on the host under `~/.agent-office-3d` and is not committed.

## Usage

| Command | What it does |
| --- | --- |
| `npm start` | Start the local service on `http://127.0.0.1:4317` (loopback only) and open `#/office` |
| `npm run dev` | Development: service with auto-restart + Vite with hot reload on `http://127.0.0.1:5173` |
| `npm run hooks:status` | Where hooks are installed, config path, whether the service answers |
| `npm run hooks:install` | Install hooks (`--scope user\|project`, `--project <dir>`, `--yes`, `--dry-run`) |
| `npm run hooks:uninstall` | Remove only the Agent Office hooks, with backups |
| `npm run uninstall` | Remove everything Agent Office installed (`--purge-data` also deletes `~/.agent-office-3d`) |
| `npm run simulate` | Send clearly **simulated** events to a running service (for testing the UI) |
| `npm test` · `npm run lint` · `npm run typecheck` | Quality checks |
| `npm run build` · `npm run build:pages` | Local build (`dist/`) · GitHub Pages demo build (`dist-pages/`) |
| `npm run check` | Everything above, as CI runs it |

In the office: drag to orbit, scroll to zoom, click a character for details, and use the sidebar to
filter by project or session. The top bar switches between **live** and **demo** mode and holds the
settings (quality, animations, labels, language).

### Controls

| Key | Overview (isometric) | First person |
| --- | --- | --- |
| **F** | Enter the office (first person) | Back to the overview |
| **W A S D** | — | Walk |
| **Mouse** | Drag to orbit, scroll to zoom | Look around (click the office to capture the mouse) |
| **Arrow keys** | Pan the camera | Turn and look up/down |
| **Shift** | — | Run |
| **V** | — | Near an agent: see as the agent · again: back to you |
| **Q / E** | Rotate the camera | **E** near an agent: talk to it (chat panel; **Esc** closes it) |
| **Esc** | Close panels | Close the chat · leave first person |
| **Shift + F** | Full screen | Full screen |
| **[** | Toggle the sidebar | Toggle the sidebar |

## Claude Code integration

Agent Office registers one **async command hook** per lifecycle event (14 events) that runs
`~/.agent-office-3d/bin/claude-code-hook.mjs`. The hook keeps only whitelisted fields and POSTs them
to `http://127.0.0.1:4317/api/events/claude-code` with your local token.

| Hook event | State |
| --- | --- |
| `SessionStart` | available — a character takes a desk |
| `UserPromptSubmit`, `PreToolUse`, `PostToolUse` | working (tool name shown) |
| `SubagentStart` | a new linked character, working |
| `PermissionRequest`, `Notification` (permission / question) | waiting — needs you |
| `Stop`, `SubagentStop` | done → available (finished subagents leave) |
| `PostToolUseFailure` | brief red "tool failed" badge |
| `StopFailure` | error (rate limit, auth, billing, server error) |
| `SessionEnd` | disconnected |
| no events for 5 min while working | unknown — never error |

Full details — events, exact fields, scopes, backups, limitations — in
**[docs/claude-code-integration.md](docs/claude-code-integration.md)**.

## Demo mode

Open **[the hosted demo](https://vitormenoli.github.io/agent-office-3d/)** or, locally,
`http://127.0.0.1:4317/#/office?demo=1`. The simulator runs entirely in your browser using the same
state engine as the service, and every screen shows **DEMO MODE — SIMULATED DATA**. The GitHub Pages
build has no backend and never connects to anything.

## Privacy & security

- **Nothing leaves your machine.** No telemetry, no analytics, no external requests at runtime
  (fonts are bundled, all 3D models are procedural code).
- **Never sent, not even locally:** prompts, tool inputs (commands, file contents, edits, search
  patterns, URLs), tool outputs, assistant/notification messages, transcript paths, raw error texts.
- **Sent to `127.0.0.1` only:** event name, session id, project folder path (the UI shows only the
  folder name), subagent id/type, tool name and tool-use id, category words (source, reason,
  notification type, permission mode), the interrupt flag, the model name, the session title if
  Claude Code provides one (max 80 chars), the subagent task title (max 100 chars), and a coarse
  error category.
- **Agent chat (opt-in, off by default):** when you turn it on, the messages you type in the
  office go to Claude Code (and from there to Anthropic, like any prompt you type in a terminal).
  A read-only, throwaway copy of the agent's session answers. Never available with
  `--allow-remote`. Details: [docs/agent-chat.md](docs/agent-chat.md).
- The service binds to **127.0.0.1**, requires the **random token** to post events, checks
  **Host** and **Origin** on every request (DNS-rebinding and drive-by protection) and only accepts
  `ping` over the WebSocket.

### AI Software House and the model provider

The original hook-driven office remains local. The optional AI Software House sends task prompts, code and tool output to the configured OpenCode/NVIDIA model. Do not put secrets in AI-house projects; tokens and operational state live only on the host (`~/.agent-office-3d`), not in git.

See [docs/privacy.md](docs/privacy.md) and [SECURITY.md](SECURITY.md).

## Configuration

`~/.agent-office-3d/config.json` (setup writes `version`, `host`, `port` and `token`; add
`shareFileNames` and `chat` yourself to opt in):

```json
{
  "version": 1,
  "host": "127.0.0.1",
  "port": 4317,
  "token": "<random, generated by npm run setup>",
  "shareFileNames": false,
  "chat": false
}
```

`chat: true` (opt-in) lets you talk to your Claude Code agents from the office (press **E** next to
one). See [docs/agent-chat.md](docs/agent-chat.md) for exactly what runs and the safety rails.

`shareFileNames: true` (opt-in) also sends the **base name** of files touched by `Read`, `Edit`,
`MultiEdit`, `Write` and `NotebookEdit` (e.g. `app.ts`, never the folder).

| Environment variable | Effect |
| --- | --- |
| `AGENT_OFFICE_PORT` | Override the port (hook and service — set it where Claude Code is launched too) |
| `AGENT_OFFICE_HOME` | Use another data folder instead of `~/.agent-office-3d` (keep it inside your user profile) |
| `AGENT_OFFICE_DISABLED=1` | The hook does nothing — a temporary off switch without uninstalling |
| `AGENT_OFFICE_DEBUG=1` | The hook prints short diagnostics to stderr (never payload contents) |
| `CLAUDE_CONFIG_DIR` | Claude Code's config folder (where user-scope settings live) |

## Uninstall

```bash
npm run uninstall                  # removes Agent Office hooks (with backups) and the hook script
npm run uninstall -- --purge-data  # also deletes ~/.agent-office-3d (config, token, backups)
```

Then delete the cloned folder. Details: [docs/uninstall.md](docs/uninstall.md).

## Troubleshooting

- **Nothing appears:** is `npm start` running? Did you open a **new** Claude Code session? Run
  `npm run hooks:status` and `/hooks` inside Claude Code.
- **Port 4317 in use:** another instance is running, or change `port` in
  `~/.agent-office-3d/config.json` (the hook, the service and the dev proxy all read it).
  `AGENT_OFFICE_PORT` also works, but it must be set in the environment that launches Claude Code
  too — otherwise the hook keeps posting to 4317.
- **Hooks fire but nothing arrives:** `node` must be on the `PATH` of the shell Claude Code uses
  for hooks. Debug with `AGENT_OFFICE_DEBUG=1`.
- **Black screen:** WebGL is disabled — enable hardware acceleration.
- **AI Software House agent shows “Aguardando”:** the detail panel, sidebar and Home Office now show the real reason (blocked task, child tasks, approval, dependency, review or provider error). Use Software House → Aprovações and `systemctl status agent-office-runner` on the host. See [docs/software-house.md](docs/software-house.md) and [docs/software-house-report.md](docs/software-house-report.md).

More in [docs/troubleshooting.md](docs/troubleshooting.md).

## Architecture

```
Claude Code ──hook (async)──► claude-code-hook.mjs ──POST + token──► local service (127.0.0.1:4317)
                                                                          │ adapter → OfficeEngine
                                                                          ▼
                                       3D office (React Three Fiber) ◄── WebSocket /ws
```

| Path | Role |
| --- | --- |
| `integrations/claude-code/hook.mjs` | Zero-dependency hook script (whitelist + sanitize + POST) |
| `server/` | Local Node service: `node:http` + `ws`, security checks, adapters |
| `server/adapters/` | Provider adapters → `NormalizedEvent` |
| `shared/engine.ts` | `OfficeEngine` state machine, shared by service and browser demo |
| `shared/protocol.ts` | Event, snapshot and WebSocket message types |
| `src/` | React app: landing page, office UI, 3D scene, data sources, i18n |
| `scripts/` | setup, start, dev, hooks installer, uninstall, simulator, safe Software House activation |
| `server/software-house.ts` | AI Software House orchestration: tasks, queues, approvals, reviews, audit |
| `shared/software-house.ts` · `shared/software-house.json` | 23-agent catalog, roles, hierarchy and rules |
| `deploy/host-runner/` | OpenCode agent config, base prompt and `softwarehouse` MCP bridge |
| `docs/software-house*.md` | AI Software House technical docs and report |

Deep dive: [docs/architecture.md](docs/architecture.md) · adapters: [docs/adapters.md](docs/adapters.md).

## Roadmap

- [x] Claude Code adapter with subagents, 3D office, demo mode, EN/PT-BR (v0.1)
- [x] First person, see as the agent, opt-in chat with a read-only copy of the agent (v0.2)
- [x] AI Software House fork: 23 agents, OpenCode/NVIDIA, approval/audit, home office, automatic deploy, real waiting reasons and review-loop fix (.12–.21)
- [ ] OpenAI Codex and Google Antigravity support, then other agents
- [ ] More maps: futuristic office, house, spaceship
- [ ] Floors per folder, rooms per project — suggested by [@vellosuite](https://github.com/vellosuite) ([#9](https://github.com/vitormenoli/agent-office-3d/issues/9))

The full list, with credits, is in [ROADMAP.md](ROADMAP.md) — and on the board inside the office.

Ideas welcome in [issues](https://github.com/vitormenoli/agent-office-3d/issues).

## Contributing

Contributions of every size are welcome — bugs, adapters, translations, office props, docs.
Read [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md), then run
`npm run check` before opening a pull request.

This fork is public at [leandroslax/agent-office-slax](https://github.com/leandroslax/agent-office-slax); for the original project use the upstream links.

## Acknowledgements

Conceptually inspired by Claw3D and office-simulation games — with its own
identity; no third-party code or assets were copied. Built with React, three.js, React Three Fiber,
drei, zustand, Tailwind CSS, Vite and ws. Fonts: Space Grotesk and JetBrains Mono (SIL OFL 1.1).
See [ATTRIBUTIONS.md](ATTRIBUTIONS.md).

## Author & community

Created by **Vitor Menoli** — [vitormenoli.com](https://vitormenoli.com/) ·
[GitHub @vitormenoli](https://github.com/vitormenoli) ·
[Community Discord](https://discord.gg/bMq8GC7dJV)

**Fork:** Leandro Santos — [GitHub @leandroslax](https://github.com/leandroslax). The upstream project and its community remain credited above.

If Agent Office 3D is useful to you, a star on GitHub helps a lot.

## License

[MIT](LICENSE) © 2026 Vitor Menoli

Agent Office 3D is an independent open source project, not affiliated with, endorsed or sponsored by
Anthropic. "Claude" and "Claude Code" are trademarks of Anthropic, PBC.
