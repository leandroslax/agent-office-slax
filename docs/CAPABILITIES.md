# Capability assessment

**Method:** source audit (2026-12-17), reference image `.61`, 529 tests. These are capabilities of the **Agent Office/AI Software House platform**, not general claims about the models. “Tested” means exercised by the repository test suite or a recorded real project; “configuration-dependent” means the platform can do it through OpenCode shell/credentials but has no dedicated, governed feature.

| Capability | Classification | Evidence / limits |
| --- | --- | --- |
| Clone GitHub repositories | **Configuration-dependent** | Agents can run `git` through OpenCode shell; host `ubuntu` credentials/config decide access. No dedicated GitHub integration, branch governance or credential broker. |
| Analyze existing projects | **Implemented, not tested as a platform feature** | Read/search/bash tools through OpenCode; the manager/lead/reviewer model can inspect. No automated capability test; quality depends on model/task. |
| Develop complete applications | **Implemented and tested (small/medium web)** | Real projects in this fork: Aurora Coffee (`coffee.slax.com.br`), Service Desk SLAX, Arkanoid de Teste (`test.slax.com.br`); orchestration + 23 agents + QA. Not a guarantee for complex production platforms (see below). |
| Integrate multiple open-source projects | **Partially implemented** | Agents can install dependencies/clone/run services; no platform-level dependency graph, license/security review or reproducibility beyond agent behavior. |
| Create web interfaces | **Implemented and tested** | Aurora/Arkanoid web UI; front-end/design roles; deploy + browser checks (proportional QA). |
| Develop APIs | **Partially implemented** | Back-end/integration roles + OpenCode shell; no dedicated API gateway/spec pipeline; not evidenced by a repository-level capability test. |
| Configure databases | **Partially implemented** | Database specialist + shell can model/migrate/query; Agent Office itself has **no database**; no per-project DB provisioning, backup or isolation. |
| Install Docker and dependencies | **Configuration-dependent** | Host has Docker; agents can run compose/docker/npm/pip through shell. No project-level container orchestrator, quotas or reproducible images. |
| Deploy to Linux servers | **Implemented and tested** | Reference EC2 + Nginx; deploy routing (Felipe), autoDeploy, `verifyPublishedBuild`; Aurora/Arkanoid evidence. Host Nginx/SSL still external to the Office code. |
| Configure domains and HTTPS | **Configuration-dependent** | DNS is external/owner-controlled; agents can configure Nginx and Let's Encrypt via shell (documented deploy task); no domain registrar API/credential vault. HTTPS validation of the reference Arkanoid was still pending at audit time. |
| Run automated tests | **Partially implemented** | Agent Office: **529 tests**, 41 files, `npm run check`. Delivered projects: agents/QA run tests and record evidence; no built-in CI runner or mandatory test gate for target projects. |
| Identify and fix bugs | **Partially implemented** | QA/review/security roles, retries/checkpoints and incident postmortems; no automated bug tracker, static-analysis pipeline or guaranteed regression suite for target projects. |
| Create commits and push | **Configuration-dependent** | Via OpenCode shell and host Git credentials; no built-in GitHub tool/PR workflow. The base prompt does not enforce branch/commit policy. |
| Monitor deployed applications | **Partially implemented** | `/api/health`, post-deploy URL/build checks, SRE/DevOps roles, logs; no production metrics/alerting/tracing stack for delivered apps. |
| Run long-duration projects | **Partially implemented** | Persistent sessions, checkpoints, retries/backoff and task timeouts (`taskTimeoutMs`, default 15 min, configurable) support long work; no durable job/worker scheduler beyond the in-process orchestrator, and provider/context/time limits apply. |
| Work on multiple projects simultaneously | **Partially implemented** | State/UI support multiple projects; global `maxConcurrent` (default 2) and shared host/employee sessions; no per-project worktree/isolation or scale test. |
| GitHub clone → analyzed → built → tested → deployed flow | **Implemented and tested at small/medium web scale** | Aurora, Service Desk, Arkanoid evidence; see the project histories in [STATUS.md](STATUS.md)/[software-house-report.md](software-house-report.md). |
| Autonomous permission/permission-question handling | **Implemented and tested (`.57`)** | Workbench `answerOwnedQuestions`/`approveOwnedPermissions`; tests in `tests/workbench.test.ts`; technical scope only. Audited. |
| Per-agent models / provider fallback | **Per-agent: not implemented; queue-level fallback: optional** | One configured NVIDIA model per session; `NVIDIA_FALLBACK_MODEL` can provide a queue-level fallback (default off); see [AI_PROVIDERS.md](AI_PROVIDERS.md). |
| Git branch/worktree per task | **Not implemented** | No branch/worktree/file lock; see [SECURITY.md](SECURITY.md). |
| Database/queue service for Platform | **Not implemented** | JSON file state; no SQL/Redis; see [ARCHITECTURE.md](ARCHITECTURE.md). |

## Complex reference scenario

**Target (evaluation only; not built here):** a web platform integrating **Postiz**, **MoneyPrinterTurbo**, **yt-dlp**, **Whisper**, **FFmpeg**, social APIs, AI, Docker, PostgreSQL, Redis and AWS EC2.

**Verdict: *not ready for fully autonomous production delivery***. The Agent Office has the organizational roles (product, backend, DB, AI, DevOps, SRE, QA, security, review, docs) and can plan, code, run shell/Docker, deploy and test work with supervision. It lacks the isolation, data services, durable scheduling, CI/CD, observability, secret governance and reproducibility needed for this multi-service platform.

### What is feasible now

- Ingesting the request through Alex, creating a project/backlog and assigning the 23 roles.
- Small/medium web build, static hosting, API prototypes, a single Postgres/Redis container on the host, basic tests and a Linux/EC2/Nginx deployment under close review.
- Using the QA/security/review agents for findings and requiring human approval for risky changes.

### Gaps and risks for this scenario

- **Media/AI workload:** Whisper/FFmpeg/yt-dlp need media toolchains, CPU/GPU, large files, long-running jobs, retries and storage; the platform has no media worker fleet, job queue, GPU provisioning or artifact store. Model/provider throughput is already a bottleneck.
- **Social APIs:** OAuth tokens, app review, rate limits, scheduled publishing, per-account credential vaults and compliance are not implemented; prompt/credential exposure risk.
- **Postgres/Redis:** no database-as-a-service, migrations policy, backups/PITR, connection isolation or per-project quotas; Agent Office itself stores JSON.
- **Docker:** host Docker exists, but no project-level compose/orchestration, resource isolation, image registry, rollout/rollback or deployment CI. The agents share the host (`ubuntu`) and can affect other projects.
- **Coordination:** no per-task branch/worktree/file lock; concurrent edits risk; no PR gate; only 2 default concurrent tasks and an NVIDIA queue defaulting to one request at a time (both configurable).
- **Durability/observability:** no durable worker queue, no production metrics/alerts/tracing, limited audit/immutability, JSON state, no CI for target apps.
- **Security:** full-access/autonomy and no sandbox; secrets/keys on host; prompt injection from repos/content; no least-privilege per project or secret manager.
- **Scale/cost:** one host, session context and provider limits; no budget/quota; long tasks risk timeouts/retries. The 23-agent company is not a scalable multi-tenant platform.

### Recommended improvements before that scenario

1. Per-project/per-task containers or VMs, separate OS users, quotas, network egress policy; keep full access off for untrusted work.
2. Git worktrees/branch-per-task, locks, PR/CI gates, code review, automated tests and SBOM/dependency scanning.
3. Durable job/worker queue, Postgres for platform/target data, Redis for caching/locks, object storage for media, backup/PITR, migration and restore drills.
4. Secret manager/short-lived provider credentials; OAuth vault for social APIs; egress and prompt-injection controls.
5. Media/worker service (Whisper/FFmpeg/yt-dlp) with GPU/queue, rate limits, retry and observability; per-service deployment (Compose/K8s/ECS) with rollbacks.
6. Metrics/logs/traces/alerts, per-agent/per-project budgets, validate/activate a fallback model and separate models for critical vs low-risk work.
7. Add missing coverage: end-to-end browser tests, load tests, security tests, database migration tests, disaster-recovery tests, multi-project concurrency tests.

**Do not use this audit as a promise that the scenario will run autonomously.** It can assist a supervised team; it is not a production-grade multi-service platform yet.
