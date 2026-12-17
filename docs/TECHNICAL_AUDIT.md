# Technical audit — Agent Office 3D

**Date:** 2026-12-17 · **Reference image:** `agent-office-3d:software-house-20261217.57` · **Reference code:** `139742c` · **Audit commit:** the docs commit containing this file.

## 1. Scope and method

Audited from the source tree, configuration, tests and runtime evidence — not from the README alone. No application functionality was changed. The audit covered frontend, backend, shared state, orchestration, Workbench/OpenCode integration, NVIDIA provider/config, persistence, deployment, security and test suite.

**Primary files/directories inspected:** `package.json`, `vite.config.ts`, `vitest.config.ts`, `tsconfig*.json`, `Dockerfile`, `Dockerfile.runner`, `compose.ec2.yaml`, `src/app/*`, `src/office/*`, `server/app.ts`, `server/index.ts`, `server/workbench.ts`, `server/software-house.ts`, `server/daily-ideas.ts`, `server/chat/*`, `server/adapters/*`, `shared/engine.ts`, `shared/software-house.ts`, `shared/software-house.json`, `shared/workbench.ts`, `deploy/host-runner/opencode.json`, `deploy/host-runner/software-house-base.md`, `scripts/nvidia-queue.mjs`, `scripts/apply-team-when-idle.py`, `scripts/generate-agent-catalog.mjs`, `tests/*`, `docs/*`, deployment scripts.

## 2. Agent count audit

| Entity | Real count | Notes |
| --- | ---: | --- |
| AI Software House company | **23** | `shared/software-house.json`; `shared/software-house.ts`; UI counts 23. |
| OpenCode agent definitions | **30** | `deploy/host-runner/opencode.json` = 23 company + 7 legacy/central (`build`, `plan`, `projetos`, `frontend`, `backend`, `qa`, `devops`). |
| Fixed 24-agent roster | **0 found** | No code/config lists 24 company agents. The “24” in the request is not supported by the current code. |

The UI can show extra project-level/Claude Code agents when a Workbench/Central project is open; those are not additional company employees. The company count remains 23. See [AGENTS.md](AGENTS.md#1-real-count-important) and [AGENTES.md](AGENTES.md).

## 3. Test result

`npm run check` was executed in the audit workspace: **524 passed, 2 skipped**, 40 test files (also typecheck, lint and build in `check`). The suite covers orchestration, dependencies, retries/backoff/checkpoint, review escalation, phase routing, deploy dedupe/URL inference, deploy-before-postdeploy, owner decisions, Workbench full access/autonomy/questions, permissions, 3D/UI and i18n. Two tests are explicitly skipped by design. No tests are fabricated by this audit.

## 4. Implemented, partial and planned

**Implemented and exercised:** original hook-driven office + demo; 23-agent company and hierarchy; 6 departments; persistent OpenCode employee sessions; task board/projects/approvals/evidence/tests/artifacts/events; dispatch/dependencies/review/timeout/backoff/checkpoint/stale recovery; phase-owner routing; deploy routing/dedupe/verification; owner retry/archive/delivery; Workbench Central/team sessions; full access/persistent grants/autonomous mode; `.57` auto-answer questions and technical permissions; Avisos + 3D bubbles; agent detail/chat decision cards; lead-on-site office rule (`.49`); archived-project task filtering; JSON persistence; EC2/Docker/Nginx deployment; UI tests; model/provider queue and deployment scripts.

**Partially implemented / configuration-dependent:** Git/GitHub clone/commit/push (shell + host credentials; no branch/PR/worktree governance); multiple concurrent projects (state supports, global concurrency 2, shared host/agents); long-duration work (sessions/checkpoints/timeouts, no durable worker queue); production monitoring of target apps (health/post-deploy/logs, no metrics stack); database/queue for delivered projects (agents can install; Agent Office has none); complex multi-service deployments (see [CAPABILITIES.md](CAPABILITIES.md)).

**Planned/not implemented:** per-agent models/fallback; durable multi-node job queue; per-task sandbox/OS isolation; built-in GitHub integration/PR workflow; built-in CI/CD for target projects; production observability stack; vector/shared semantic memory; multi-tenant access control; a 24-agent company.

## 5. Findings

1. **Agent count mismatch in request/docs:** 23 company agents, 30 OpenCode definitions, not 24. Fixed in this documentation set.
2. **Release pin drift (resolved in `.58`/`.59`):** at audit time `compose.ec2.yaml` pinned image `.21` while the reference deployment and docs were `.57`; the host was updated with `sed`, so the repo file was stale. `.59` syncs the current pin to `.59`; see the post-audit note below.
3. **Provider/model throughput:** one large NVIDIA model (`nvidia/nemotron-3-ultra-550b-a55b`) via a serialised local queue; observed `provider_error`/300 s response-header timeouts, tasks stuck `in_progress` with zero tools until the watchdog restarts. No fallback model/provider. This is the main delivery-latency risk.
4. **Persistence:** JSON files, no database, no transactions; state corruption/backup responsibility on the host. No SQL/Redis for Agent Office.
5. **Security/isolation:** full-access employees execute on the host as `ubuntu`; no per-agent/per-project sandbox; `.57` auto-approves technical sensitive permissions; prompt injection risk; secrets on host; no native secret manager. Office container hardening does not apply to the host runner.
6. **Concurrency/file safety:** no lock/worktree/branch per task; multiple agents can edit the same files; only in-progress task limits, review and delivery verification mitigate.
7. **Git/GitHub:** no dedicated integration or enforced branch/PR policy; host credentials decide access.
8. **No per-agent model/fallback**; all 23 use one configured model.
9. **No production monitoring/CI for delivered apps**; post-deploy checks and agent shells are the current mechanism.
10. **Documentation drift:** prior README/report/docs contained stale claims (24 agents implicit, “Modo Autônomo desligado”, sensitive permissions never auto, private fork, old image/test counts). This audit updates the current documentation with the code evidence and marks history.

## 6. Risks (summary)

- Provider unavailability and latency; concurrent task starvation.
- Full-access prompt injection and host compromise; secrets/keys exposure; untrusted repository content.
- Concurrent edits without file locks; Git credential misuse; accidental destructive commands.
- JSON state corruption; no DB/transaction/encryption; backup restore untested at scale.
- Deploy/Nginx/DNS/Basic-Auth operational mistakes; certificate/DNS ownership external.
- Release drift (compose image) and configuration installed manually.
- No production observability/cost guard; one host and one model.

## 7. Recommended improvements (priority order)

1. Sync the deployment image pin and make releases reproducible from git; add a deploy check.
2. Add per-task/per-project isolation (container or VM, separate OS user, egress rules); reduce full-access blast radius; secret manager/short-lived credentials.
3. Enforce branch-per-task/worktree, file locks, PR + CI review; add CI tests for target projects.
4. Add provider fallback/smaller model option before adding more agents; add per-agent model configuration only with explicit quotas.
5. Use a real database/queue for Agent Office if multiple operators/nodes are needed; backup/restore drills.
6. Add observability (metrics/logs/traces/alerts), budget limits and immutable audit export.
7. Add platform-level media/worker/GPU, Postgres/Redis and secret/OAuth services before the complex scenario in [CAPABILITIES.md](CAPABILITIES.md).
8. Add automated browser/load/security/migration/disaster-recovery tests.

## 8. Files created/updated by this documentation pass

Created: `docs/ARCHITECTURE.md`, `docs/AGENTS.md`, `docs/OPENCODE.md`, `docs/AI_PROVIDERS.md`, `docs/DEPLOYMENT.md`, `docs/SECURITY.md`, `docs/CAPABILITIES.md`, `docs/TECHNICAL_AUDIT.md`. Updated: root `README.md`, `README.pt-BR.md`, `docs/AGENT-ARCHITECTURE.md`/`AGENTES.md`/`STATUS.md` as cross-links, `CHANGELOG.md`, and documentation links. Historical/Portuguese records remain available; no application logic changed.

## 9. Post-audit release `.58`

- **Fix:** `ensureSpecialistRouting()` in `server/software-house.ts` now skips a lead task when a phase-owner child already exists, even if that child is `done`. Previously it only checked open children, so after Renata's post-deploy child was approved the Bruno parent became `ready`, was routed again, and created another child indefinitely. Only a **cancelled** child may be replaced (the deploy-before-post-deploy path still works).
- **Regression test:** `does not recreate the specialist child after it is completed` in `tests/software-house.test.ts`; `npm run check` now reports **529 passed, 2 skipped** (41 files).
- **Release pin:** `compose.ec2.yaml` now pins `agent-office-3d:software-house-20261217.60`; `.58`/`.59` were intermediate builds.
- **`.59`:** auto-closeout picks a completed deploy rather than the first cancelled attempt, so a project with duplicate deploy attempts can finish; lists/filters and Home Office put currently working agents first while they are working. Regression tests added.
- **`.59` follow-up:** after `.58` stopped the loop, the project still could not auto-close because `ensureWebPipeline` selected the first deploy (a cancelled one). `.59` selects a completed deploy; the same release prioritizes working agents in lists/filters/Home Office. The provider-throughput risk (finding 3) remains open.

## 10. Status

- Documentation: the audit documents are in this repository; `.58`/`.59` add the routing and auto-closeout fixes and release pin, with **527 tests**.
- Tests: **524 passed, 2 skipped**.
- Current reference: image `.60`; 23 company agents; Mode Autonomous; the `.57` audit baseline had 524 tests; `.58`/`.59` add the regression tests and `.60` adds bounded queue concurrency/fallback controls (defaults safe).
- **Do not infer production readiness from this audit.** See [CAPABILITIES.md](CAPABILITIES.md) and [SECURITY.md](SECURITY.md) for the limits of the complex scenario.
