# Security and operational risk

**Status:** reference image `.57`; audited 2026-12-17. This is not a security certification; it records what the code implements and the risks the owner accepts.

## Trust model

The platform is designed for a **single trusted owner** on a **trusted host**. The Office container listens on loopback; Nginx provides TLS and the Office app enforces the owner login/session; the Workbench and Software House use per-run tokens. There is no multi-tenant isolation, no per-agent sandbox and no per-project OS user. The AI House agents are **full-access employees** in `.57` and run shell commands on the host as `ubuntu`; their approvals are auto-recorded for technical work. Treat the Office and the host as one security boundary.

## Authentication and access control

- Office: loopback binding; same-origin checks; per-run chat token (random 48 hex chars) and Workbench/Software MCP tokens; mutations require the token; the public Office is behind Nginx TLS + app login in the reference deployment.
- Optional extra accounts: `OFFICE_UI_EXTRA_USERS_FILE` accepts additional usernames with independent passwords (a host-only JSON file). They authenticate through the same login and share the same single-tenant office **data and owner-level permissions**; there are no per-user roles, projects or audit identities. Store password files with owner-only permissions and never commit them.
- Workbench: per-run chat token; OpenCode Basic Auth password from `OFFICE_WORKBENCH_PASSWORD_FILE`; local-only when `allowRemote` is false.
- Software House: owner chat token and MCP token; MCP exposed through `/api/software-house/mcp` with token; no public GitHub credentials are stored by the application.
- Full access (`.57`) gives the 23 employees full-access sessions and auto-answers technical questions; the owner can revoke individual access/autonomous mode in the UI. Non-employee Workbench sessions keep the permission cards and the sensitive guard.
- The legacy `sensitivity` classifier (`server/workbench.ts`) still protects non-employee sessions and ordinary full access; for `.57` employees the Workbench bypasses it so `sudo`, `/etc/nginx`, credentials-related, external-access and destructive patterns can be auto-approved. This is an intentional owner policy, not an oversight; the owner should understand the blast radius.

## Host and sandboxing

- The Office container drops capabilities, uses `no-new-privileges`, limited memory/CPU/PIDs and runs as `node` (Dockerfile/compose). The **OpenCode host runner is a systemd service as `ubuntu` outside that container**; it can read/write the host and run shell commands. Container hardening does not confine the agents.
- There is no per-agent filesystem, process or network sandbox. A full-access agent can modify other projects, host files, systemd services, Nginx, keys and environment. `sudo` availability depends on the host's sudoers (the reference deployment allows the documented operations).
- **Prompt injection** is a real risk: project files, dependencies, web content, issue text, fetched URLs and tool output enter the model's context. The base prompt asks agents to stay in scope and not exfiltrate secrets, but the code cannot enforce semantic boundaries. Treat untrusted repositories/content as untrusted instructions.
- Secrets: the NVIDIA key, OpenCode password, Office token, provider keys and runtime credentials live on the host under protected files (e.g. `~/.agent-office-3d`, `/home/ubuntu/.config/opencode/nvidia.key`, password files). They are not committed; the 3D/API never displays them. Backups may contain them and must be protected. Do not paste secrets into prompts/project files; the model provider receives prompt/context content.
- The direct side chat can call the NVIDIA API with a key from env; the sanitized activity prompt does not include terminal output, but the AI House agents' prompts include project/task content. Data sent to NVIDIA is governed by NVIDIA's terms; the platform has no local-only model in `.57`.

## Concurrency and data integrity

- Multiple agents can edit the same files: there is **no file lock, no per-task worktree, no enforced branch-per-task**. The orchestrator limits in-progress tasks (default 2, adaptive) and limits one in-progress task per assignee, but two different employees can run concurrently in the same project/host. Review (lead/Gustavo/QA) and final delivery verification are the current mitigation, not prevention. This is a major risk for complex/parallel work.
- Software House/Workbench state is JSON on the host; writes are file-based, with no database transactions, no multi-node replication and no built-in encryption at rest. A crash/partial write or manual edit can corrupt state. Backups are the recovery path. No database (SQL/Postgres/Redis) is used by the Agent Office itself.
- Provider errors/timeouts and stale busy sessions can delay work; the watchdog aborts and re-dispatches. Retries can duplicate deploy attempts; `.52` cancels duplicates when a DevOps path is active. Audit events are JSON, not tamper-proof.
- Git/GitHub: the host's git credentials and remote permissions apply; there is no PR/branch governance built in. Host SSH keys and tokens are a high-value target; use least-privilege credentials and branch protection.

## Audit and observability

- Events, approvals, decisions, tests, artifacts and task state are recorded in `software-house.json`; permission grants live in `permissions.json`; Workbench history in `workbench.json`/OpenCode data. `QuestionAutoAnswered` records automatic answers. This is operational audit data, not an immutable/WORM log or SIEM.
- There is no production monitoring/alerting stack for delivered applications; health endpoints and post-deploy checks are available, and SRE/DevOps agents can inspect logs/URLs. The Office itself has `/api/health`, logs and Workbench metrics.
- The Office service is loopback-only; public exposure must go through Nginx/TLS and the Office app login/session. Do not expose `:14521`, `:14522` or `:4097` directly.

## Recommendations (prioritized)

1. Use **per-project/per-task isolation** (container or VM per project, separate OS users) and least-privilege credentials; keep full access/autonomy off for untrusted work.
2. Enforce **branch/worktree/PR** workflow, file locking and a merge/CI gate; require review before deploy; add automated tests and secret scanning.
3. Use a **secret manager**/short-lived provider credentials; do not mount long-lived NVIDIA keys or SSH keys into agents; rotate on exposure.
4. Add a real **database/queue** for Agent Office state if multiple operators/nodes are needed; encrypt backups; test restore.
5. Add **resource quotas**, per-agent budgets and provider fallback; separate models for critical vs low-risk work; rate-limit per session.
6. Harden **prompt-injection boundaries**: allowlisted repo origins, content sanitization, egress controls, no secrets in prompts, human approval for destructive/external actions.
7. Add **observability** (metrics/traces/log aggregation/alerts) and an immutable audit export; add retention/backup tests.
8. Review the Nginx/TLS + app login and host sudoers; disable full access/autonomous mode unless the owner is actively supervising.

This documents the accepted risk of the `.57` autonomy; it is not an instruction to expose the host publicly.
