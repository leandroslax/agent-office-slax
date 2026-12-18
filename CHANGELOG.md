# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed

- **`.71`** Logout is reachable at every desktop width: the Settings popover now exposes a **Sair** button, complementing the existing mobile **Mais → Sair** and the `lg–xl` top-bar menu. A shared `logoutOffice()` helper clears the session and reloads the login screen. Regression test added; suite now 525 passed / 2 skipped.
- **`.70`** Optional shared-environment accounts: `OfficeAuth` now accepts extra usernames with independent passwords, and `/api/auth/session` reports the signed-in account. Extra accounts are configured on the host via `OFFICE_UI_EXTRA_USERS_FILE` (JSON array with `user` and `passwordFile` or `password`); they see and operate the same single-tenant office as the owner. The single-owner default is unchanged. Auth test added; suite now 524 passed / 2 skipped.
- **`.69`** Close two remaining self-correction gaps seen on `media-slax`: `update_task` now accepts a `blockedReason` together with `status='cancelled'` (managers had to choose between a reason and cancelling, so an attempted cancel fell back to `blocked` and froze the parent); the resolver also cancels a blocked task whose recorded reason says it was replaced by newer sibling tasks from the same manager, and stale pending owner-blocker approvals (DNS/vhost/SSL) are withdrawn when their task is no longer blocked. Tests now 523 passed / 2 skipped.
- **`.68`** Self-correct the project domain drift that blocked `media-slax`: when a project's `url` is authoritative and its title/brief/tasks still reference a close typo of that host, the office now aligns those task/project texts once, records `project.url_aligned`/`task.url_corrected`, and requeues a running or blocked task with the corrected prompt (and asks it not to reuse vhosts/certs from the old domain). Every task prompt also shows the official project URL with precedence. Unrelated hosts (repo, sibling product) are untouched. Regression tests added; suite now 521 passed / 2 skipped.
- **`.67`** Cancelled dependencies no longer park the chain: `dependencyReady()` now treats `done` and `cancelled` as terminal (the same rule the waiting-reason UI already used), so a task depending on a cancelled predecessor is promoted on the next tick instead of waiting forever. The task prompt shows cancelled dependencies as non-blocking and asks the executor to record any scope left uncovered. This fixes `media-slax`, where the Nginx task waited on a cancelled Docker Compose deploy task, blocking its parent, the project root and the remaining branches. Regression test added; suite now 519 passed / 2 skipped.
- **`.58`** Stop the specialist-routing loop: after the phase-owner child is created (including after it is done/approved), the lead now reviews and closes the task instead of recreating the child. This allowed the `arkanoid-test` project to leave post-deploy and reach automatic delivery. Added a regression test (`tests/software-house.test.ts`), bringing the suite to 525 tests (527 after `.59`).
- **`.58`** Sync the image pin in `compose.ec2.yaml` to `.58`, matching the reference deployment (previously `.21` while the host ran `.57`).
- **`.59`** Auto-closeout now selects a completed deploy instead of the first deploy task in creation order; cancelled duplicate deploy attempts no longer block project completion. Regression test added.
- **`.59`** Lists and filters put currently working agents first while they are working: Sidebar groups (project/session/subagent), indicator lists and the Home Office panel. Working agents return to normal order when idle. New-order tests added.
- **`.59`** Operational result: `arkanoid-test` completed after the routing/auto-closeout fixes; delivery registered with 0 open tasks.
- **`.63`** Managers own design/QA decomposition (no single-specialist auto-route); the base/task prompt requires parallel children for independent parts (screens/modules/tests) while keeping deploy/post-deploy safety routing. Duplicate-deploy tie-break now preserves creation order, eliminating the flaky selection. Tests cover manager-owned QA decomposition and post-deploy auto routing.
- **`.61`** Dynamic presence: working agents occupy the 10 desks (overflow home); idle agents stay home with occasional lounge visits (max 2, 6 min of every 20); the permanent minimum team, project-team presence and forced manager presence are removed. `loungeVisits` remains enabled in production and can be disabled for tests. Agent prompts/base prompt and `set_workplace` semantics updated. Tests cover office/home, 10-desk overflow, two-visitor limit, and the visit-window helper.
- **`.60`** `maxConcurrent` selector exposes 1–8 (server already accepted 1–8).
- **`.60`** NVIDIA queue concurrency is configurable via `NVIDIA_QUEUE_CONCURRENCY` (default 1; bounded 1–8) and optional fallback model via `NVIDIA_FALLBACK_MODEL` (default off). Both runner entrypoints pass the settings; the queue retries 404/429/5xx on the fallback. Unit tests cover bounded parallel requests and fallback; no real-provider load test and no risky activation.

### Documentation

- Added the comprehensive audit/reference set: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/AGENTS.md`](docs/AGENTS.md), [`docs/OPENCODE.md`](docs/OPENCODE.md), [`docs/AI_PROVIDERS.md`](docs/AI_PROVIDERS.md), [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md), [`docs/SECURITY.md`](docs/SECURITY.md), [`docs/CAPABILITIES.md`](docs/CAPABILITIES.md) and [`docs/TECHNICAL_AUDIT.md`](docs/TECHNICAL_AUDIT.md); root README/README.pt-BR rewritten in English/Portuguese with diagrams, audit findings and the real agent count (23 company / 30 OpenCode definitions, no 24-agent roster).
- Added [`docs/AGENTES.md`](docs/AGENTES.md): generated catalog of all 23 agents (role, manager, team, responsibilities, skills, limits, access and phase ownership), plus `npm run software-house:agents`.
- Added [`docs/STATUS.md`](docs/STATUS.md): current image/commit, autonomy policy, team-in-office rule, Deploy→post-deploy sequence and latest snapshot.
- Updated READMEs, `docs/AGENT-ARCHITECTURE.md`, `docs/software-house-report.md`, `deploy/DEPLOYMENT.md` and `docs/software-house.md` for the `.57` autonomy, agent routing and current public-repository metadata.

## [0.2.1] — 2026-12-17 — AI Software House stability

- **`.24`** Physical office keeps the minimum team visible; company counts aligned.
- **`.25`** Waiting agents explain which agent/task they await, with cross-links.
- **`.26`** Blocked child tasks escalate to the direct manager; agent click opens detail.
- **`.27`** Legacy generic waiting labels no longer shadow the specific reason.
- **`.28`** Superseded blocked retries are cancelled and the parent advances.
- **`.29`** Localhost/loopback checks are not external requests; full-access sensitive permissions are surfaced.
- **`.30`** Top-bar Avisos lists every pending permission request with quick allow/deny.
- **`.31`** Lounge TV + PS5, sofa console activity and controller pose.
- **`.32`** Manager review loop bounded (3 cycles) and escalated; blocked parents with finished children recovered.
- **`.33`** Stale busy sessions recovered; top-reviewer review is capped and escalates to the owner with an approval in Avisos; owner decisions are visible from the top bar.
- **`.57`** Auto-answer technical questions for full-access employees, auto-approve their sensitive technical permissions, and update the standing authorization in the base/task prompts.
- **`.56`** Show the decision card inside the Software House agent chat (employee notice), so questions/permissions are answered via the card; normal chat text does not answer the question tool.
- **`.55`** Surface pending OpenCode permissions/questions and owner approvals inside the agent detail panel with inline actions.
- **`.54`** Enforce deploy before post-deploy; cancel early post-deploy children and recreate the Felipe deploy child; deploy guard only treats deploy-phase DevOps tasks as the live path.
- **`.53`** Route lead tasks to the phase-owner specialist; fix auto-approved approval reuse when creating a deploy child; escalate DNS/vhost/SSL blockers as owner decisions.
- **`.52`** Infer the project URL from briefing/tasks and remove URL gating from deploy routing; cancel duplicate deploy attempts when a DevOps path already exists.
- **`.51`** Route deploy tasks from leads to a DevOps child; cancel duplicate deploy attempts.
- **`.50`** Hide tasks of archived projects from the Tasks board (with an explicit show-archived checkbox).
- **`.49`** Alex and all management leads stay on site while any project is active or a leader is working on a request.
- **`.48`** Mirror a busy OpenCode session as working even when no Software House task is assigned; consistent main screen/chat state.
- **`.47`** Safe prompt/MCP installer requires root; avoids a maintenance-marker loop and stuck OpenCode prompts.
- **`.46`** Owner archive for completed Software House projects; archived projects hidden from resources, delivery/site preserved.
- **`.45`** Web delivery playbook + auto deploy/final-delivery guard; owner permission/question/decision alerts in Avisos and 3D speech balloons; architecture doc.
- **`.44`** Publication verification compares the published index/assets with the local build; false “published” on the old site fixed; real-deploy prompt rule.
- **`.43`** Completed-project card (0 open tasks, done/closed counts); owner delivery clears waiting sessions too.
- **`.42`** Owner “Concluir entrega”: closes/cancels open tasks, verifies the URL for delivery and records QA pending; proportional QA guidance.
- **`.41`** Agent-reported task progress (0–100); status-based estimate for unreported leaves (in progress 50%, review 90%, done 100%).
- **`.40`** Completion percentage and progress bar on every task card (done children for parents, done state for leaves).
- **`.39`** Attempts selector 1–10; owner resume honors the configured attempt limit when higher than the task's current limit.
- **`.38`** Owner “Resume task” for blocked tasks: clears the block, grants one extra attempt, reschedules and unblocks the parent.
- **`.37`** Apply an approved owner review decision by concluding the task (rejection returns it to the assignee); include project reviewers in the on-site team.
- **`.36`** Do not abort a reviewer's session when there are no eligible review tasks (owner decision pending); owner chat with Alex works instead of “Aborted”.
- **`.35`** Per-project on-site team on top of the permanent floor: coordinator/manager + at least 2 analysts + open-task assignees per active project, 3–10 people, remainder in home office; sidebar/panel reflect the actual mix.
- **`.34`** Detail panel shows the exact current task/review (project, path, assignee/reviewer, child tasks, evidence, summary); legacy “Claude Code/legacy agents” copy removed from the office; live-mode labels are provider-agnostic.
- **Audit/runbook:** `docs/OPERATIONS.md`. **Preview:** <https://office.slax.com.br>. **Releases:** <https://github.com/leandroslax/agent-office-slax/releases>.


## [0.2.0] — 2026-12-15

### Added

- **First-person mode** (**F** or *Enter the office*): you walk the office as a character labeled
  **YOU** — WASD, mouse look (pointer lock), Shift to run, arrow keys to turn, Esc to leave.
  Eye-height camera, collision with walls, desks, furniture and other characters (nav grid).
- **See as the agent** (**V** near an agent): the camera moves into the agent's eyes and its
  monitor(s) show its live state — task, tool, file name (only with `shareFileNames`), activity
  log. Never commands or file contents.
- **Talk to an agent** (**E** near an agent, or *Talk* in the detail panel) — **opt-in**
  (`"chat": true` in `config.json`, off by default, never with `--allow-remote`). A read-only,
  throwaway fork of the agent's Claude Code session answers (`claude -p --resume --fork-session
  --no-session-persistence --tools Read,Grep,Glob`), streamed into a balloon over the agent and a
  chat panel; the agent turns to face you. Same-origin token, rate and concurrency limits,
  timeout. Demo mode answers with scripted, clearly marked text. See `docs/agent-chat.md`.
- Smooth 0.5 s camera transitions between the overview, first person and the agent's eyes.
- **"Next versions" board** in the office (Codex, Antigravity, other agents, more maps,
  floors/rooms by project) and `ROADMAP.md` with community credits.
- Code seams for later: `src/office/maps/` (`MapDefinition`, only `office` playable) and
  `server/chat/` (`AgentChatAdapter`; Codex and Antigravity registered as not implemented).

### Changed

- **F** now enters/leaves first person; full screen moved to **Shift + F**.
- One wall poster made room for the roadmap board.

### Dependencies

- Merged Dependabot updates (lint and build tooling, jsdom, ws, fonts, GitHub Actions) and the CSP fix by
  [@vellosuite](https://github.com/vellosuite) (#8).

## [0.1.0] — 2026-12-05

First public release.

### Added

- **3D office**: isometric, fully procedural office with 10 desks and a lounge, built with
  React Three Fiber; one stylized character per agent and per subagent, with deterministic colors.
- **Agent states**: available, working, waiting, done, error, disconnected and unknown, derived by
  the shared `OfficeEngine` state machine. Errors only come from real failure events; inactivity
  becomes `unknown`.
- **Claude Code integration** through official async command hooks (14 events, including
  `SubagentStart` / `SubagentStop`), with a zero-dependency, privacy-preserving hook script.
- **Local service** (`node:http` + `ws`) on `127.0.0.1:4317`: token-protected ingest
  (`POST /api/events/:provider`), Host/Origin checks, rate and size limits, WebSocket stream at
  `/ws`, `GET /api/health` and `GET /api/state`.
- **Provider adapter interface** with the Claude Code adapter; Codex, OpenCode, Gemini CLI and
  OpenClaw registered as planned stubs.
- **Guided setup** (`npm run setup`): Node check, build, local config with a random token, Claude
  Code detection and hook installation for all projects, one project or skip — with backups.
- **Hook management**: `hooks:install`, `hooks:uninstall`, `hooks:status` with `--scope`,
  `--project`, `--yes` and `--dry-run`; `npm run uninstall` with optional `--purge-data`.
- **Demo mode**: in-browser simulator using the same engine, always labeled
  "DEMO MODE — SIMULATED DATA"; `npm run simulate` for simulated traffic to a running service.
- **Office UI**: sidebar with agents grouped by project/session, filters, agent detail panel with
  recent activity, follow camera, camera controls, settings (quality, animations, labels, language),
  offline overlay with automatic reconnect.
- **Landing page** with an interactive demo preview, install tutorial and Claude Code integration
  guide; GitHub Pages build (`npm run build:pages`, demo only).
- **Internationalization**: English and Brazilian Portuguese.
- **Documentation**: installation, troubleshooting, architecture, privacy, uninstall, Claude Code
  integration, adapters, release checklist.
- **CI** (Ubuntu Node 22/24, Windows Node 22) and GitHub Pages deployment workflows, issue and PR
  templates, Dependabot.

[Unreleased]: https://github.com/vitormenoli/agent-office-3d/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/vitormenoli/agent-office-3d/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/vitormenoli/agent-office-3d/releases/tag/v0.1.0
