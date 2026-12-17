# Multi-agent system — 23 AI Software House agents

**Audited from source:** `shared/software-house.json` (canonical catalog), `shared/software-house.ts` (`SH_PHASES`, hierarchy helpers), `deploy/host-runner/opencode.json` (generated agent definitions).

## 1. Real count (important)

| Scope | Count | Evidence |
| --- | ---: | --- |
| **AI Software House employees** | **23** | `shared/software-house.json`; `shared/software-house.ts`; Office UI “23 no total” |
| Agent definitions in OpenCode config | **30** | `deploy/host-runner/opencode.json`: 23 Software House + 7 legacy/central (`build`, `plan`, `projetos`, `frontend`, `backend`, `qa`, `devops`) |
| Legacy/central roles | 7 | not part of the 23-agent company |
| “24 agents” | **not found** | no 24-agent roster in the current code |

The 24 count appears in older descriptions or when a project-level/legacy agent is added to the Office view. The canonical AI Software House roster is 23. The generated Portuguese catalog with full responsibilities/skills/limits is [AGENTES.md](AGENTES.md); the current state is [STATUS.md](STATUS.md).

## 2. Common runtime: model, tools, permissions, sessions

- **Model:** the AI House uses the single configured NVIDIA model through OpenCode: provider **`nvidia`**, model ID **`nvidia/nemotron-3-ultra-550b-a55b`**, exposed in the host config as `nvidia/nvidia/nemotron-3-ultra-550b-a55b`, context 262,144 / output 16,384. All 23 agents use the same configured model; the application does **not** expose per-agent model selection. See [AI_PROVIDERS.md](AI_PROVIDERS.md).
- **Tools:** OpenCode native tools (`bash`, `read`, edit/write, search, etc.) plus the **15-tool `softwarehouse` MCP** (`get_state`, project/task/approval/evidence/test/artifact tools). Native `task` is disabled for the company; the orchestrator dispatches work. Each agent has catalog flags for write/shell/web; e.g. Alex and Marina have no write/shell, Gustavo is read-only, Felipe can write/run shell.
- **Permissions:** the 23 are full-access employees in the `.57` autonomy; technical permissions (including `sudo`, `/etc/nginx`, vhost/DNS/SSL/deploy) are auto-approved and technical questions are auto-answered. Irreversible business decisions remain with the owner; the owner can revoke full access/autonomous mode. The role limits below remain behavioral boundaries.
- **Sessions:** each employee has its own persistent OpenCode session (`ensureEmployeeSession`); no two employees share an LLM session. A root can spawn native subagents, but the child is not another company employee. Shared knowledge is the task board, files, artifacts, tests and events — not shared chat context.
- **Execution capability:** agents act through their session's tools on the host/workspace; they do not have a separate runtime per agent. Role-specific ability comes from the prompt, access flags, phase ownership and orchestration.

## 3. Hierarchy and teams

```
Owner (CEO)
└─ Alex — Executive Director
   └─ Marina — Project Manager
      ├─ Rafael — Tech Lead
      │  ├─ Victor — Software Architect
      │  ├─ Lucas — Front-end Developer
      │  ├─ Gabriel — Back-end Developer
      │  ├─ Eduardo — Database Specialist
      │  ├─ Pedro — Full-stack Developer
      │  ├─ Daniel — Integrations Specialist
      │  └─ Helena — AI Engineer
      ├─ Sofia — Head of Product & Design
      │  ├─ Camila — Product Owner
      │  ├─ Isabela — UX Researcher
      │  ├─ Julia — UX/UI Designer
      │  ├─ Beatriz — Design System Specialist
      │  └─ Clara — Technical Writer
      └─ Bruno — Head of Quality & Operations
         ├─ Thiago — QA Engineer
         ├─ Felipe — DevOps Engineer
         ├─ André — Security Specialist
         ├─ Gustavo — Code Reviewer
         ├─ Marcelo — Performance Engineer
         └─ Renata — SRE Engineer
```

Managers only create tasks for direct reports (`shCanCreateFor`); the reviewer is derived from the assignee's manager or explicit reviewer; a manager validates, the specialist executes. **Parallel work (`.62`):** design/QA leads own decomposition and create parallel children (one per independent screen/module/test suite); the orchestrator no longer auto-routes those phases to a single specialist. Deploy/post-deploy keep safety routing. The base and task prompts require splitting independent parts; QA/deploy closeout still depends on the build.

**Presence (`.61`):** only agents currently working (in-progress task, pending review, or live working/planning/meeting/reviewing/testing state) occupy the 10 desks; working overflow stays home. Idle agents stay home, with at most two occasional lounge visitors (6 min of every 20) who return home or are called to work. There is no permanent minimum team and no forced manager presence.

## 4. Phase ownership and routing

| Phase | Owner | Phase | Owner |
| --- | --- | --- | --- |
| `intake` | Alex | `test` | Thiago |
| `requirements` | Camila | `security` | André |
| `scope` | Marina | `deploy` | Felipe |
| `backlog` | Marina | `postdeploy` | Renata |
| `architecture` | Victor | `docs` | Clara |
| `design` | Julia | `review` | Gustavo |
| `build` | Rafael | `integration` | Pedro |
| `delivery` | Alex | | |

- Marina delegates to the leads (Rafael/Sofia/Bruno). A lead task without a specialist child gets one automatically (`.53`); the lead remains reviewer.
- Deploy is routed to **Felipe** (`.51/.52`); duplicate deploy attempts are cancelled; a missing project URL is inferred from title/briefing. Post-deploy is routed to **Renata** only after the deploy is done (`.54`).
- The orchestrator uses `SH_PHASES` and `shAgent` to enforce phase ownership and reviewer relations; managers still review and can reject without evidence.

## 5. Agent profiles

| Agent | Role | Dept | Manager | Phases | Write | Shell | Web |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Alex | Executive Director | Executive | Owner | intake, delivery | no | deny | yes |
| Marina | Project Manager | Project management | Alex | scope, backlog | no | deny | yes |
| Rafael | Tech Lead | Engineering | Marina | build | yes | ask | yes |
| Sofia | Head of Product & Design | Product/Design | Marina | — | yes | ask | yes |
| Bruno | Head of Quality & Operations | Quality/Security | Marina | — | yes | ask | yes |
| Victor | Software Architect | Engineering | Rafael | architecture | yes | ask | yes |
| Lucas | Front-end Developer | Engineering | Rafael | — | yes | ask | yes |
| Gabriel | Back-end Developer | Engineering | Rafael | — | yes | ask | yes |
| Eduardo | Database Specialist | Engineering | Rafael | — | yes | ask | yes |
| Pedro | Full-stack Developer | Engineering | Rafael | integration | yes | ask | yes |
| Daniel | Integrations Specialist | Engineering | Rafael | — | yes | ask | yes |
| Helena | AI Engineer | Engineering | Rafael | — | yes | ask | yes |
| Camila | Product Owner | Product/Design | Sofia | requirements | yes | deny | yes |
| Isabela | UX Researcher | Product/Design | Sofia | — | yes | deny | yes |
| Julia | UX/UI Designer | Product/Design | Sofia | design | yes | ask | yes |
| Beatriz | Design System Specialist | Product/Design | Sofia | — | yes | ask | yes |
| Clara | Technical Writer | Product/Design | Sofia | docs | yes | deny | yes |
| Thiago | QA Engineer | Quality/Security | Bruno | test | yes | ask | yes |
| André | Security Specialist | Quality/Security | Bruno | security | yes | ask | yes |
| Gustavo | Code Reviewer | Quality/Security | Bruno | review | no | deny | yes |
| Felipe | DevOps Engineer | Infrastructure/Ops | Bruno | deploy | yes | ask | yes |
| Marcelo | Performance Engineer | Infrastructure/Ops | Bruno | — | yes | ask | yes |
| Renata | SRE Engineer | Infrastructure/Ops | Bruno | postdeploy | yes | ask | yes |

### Alex — Executive Director
- **Specialty:** executive interface and delivery accountability.
- **What it does:** sole owner channel; receives requests/priorities; consults real project/task/agent/blocker/decision/test/artifact state; creates projects and the planning task for Marina; consolidates and presents the final delivery with evidence; delegates executive work to Marina.
- **Relationships:** reports to the owner; manages Marina. **Model/tools/permissions:** shared model, native OpenCode + MCP, no code writes/shell, full-access owner channel.

### Marina — Project Manager
- **Specialty:** planning, backlog, delivery coordination.
- **What it does:** scope, schedule, milestones, dependencies, risks; prioritized backlog; delegates to Rafael/Sofia/Bruno; selects only necessary specialists; monitors execution, removes blockers, validates deliveries and rejects conclusions without evidence.
- **Relationships:** reports to Alex; manages Rafael, Sofia, Bruno. **Access:** no code writes/shell.

### Rafael — Tech Lead
- **Specialty:** engineering direction and technical integration.
- **What it does:** architecture/standards, distributes engineering work, integrates components, reviews technical risks/contracts/code quality, ensures quality/security/approval before publication.
- **Relationships:** reports to Marina; manages Victor, Lucas, Gabriel, Eduardo, Pedro, Daniel, Helena.

### Sofia — Head of Product & Design
- **Specialty:** product, UX, design, documentation.
- **What it does:** turns needs into requirements/journeys/prototypes/acceptance criteria; visual consistency, accessibility, responsiveness; coordinates Camila, Isabela, Julia, Beatriz, Clara.
- **Relationships:** reports to Marina; manages the product/design team.

### Bruno — Head of Quality & Operations
- **Specialty:** quality, security, testing, infrastructure and operations.
- **What it does:** test strategy, risk analysis, checkpoints and release criteria; coordinates Thiago, Felipe, André, Gustavo, Marcelo, Renata; rejects deliveries without verifiable evidence.
- **Relationships:** reports to Marina; manages quality/security/infrastructure roles.

### Victor — Software Architect
- **Specialty:** architecture and technical contracts.
- **What it does:** architecture, technologies, standards, integrations, scalability; records architectural decisions/risks; defines component contracts/boundaries.
- **Reports to:** Rafael.

### Lucas — Front-end Developer
- **Specialty:** web interfaces and components.
- **What it does:** implements interfaces/components/API integration; accessibility, responsiveness, error states; UI tests when applicable.
- **Reports to:** Rafael.

### Gabriel — Back-end Developer
- **Specialty:** APIs and services.
- **What it does:** APIs, services, authentication, business rules; integrates front-end/database contracts; API/service tests.
- **Reports to:** Rafael.

### Eduardo — Database Specialist
- **Specialty:** data modelling and SQL.
- **What it does:** data models, SQL, migrations, queries; integrity/indexes/performance; schema change documentation.
- **Reports to:** Rafael.

### Pedro — Full-stack Developer
- **Specialty:** end-to-end implementation and integration.
- **What it does:** integrated deliveries; supports front/back/integration bottlenecks; maintains coherence across layers.
- **Reports to:** Rafael.

### Daniel — Integrations Specialist
- **Specialty:** external APIs and system-to-system communication.
- **What it does:** external APIs/webhooks; auth/retries/idempotency; contracts and failure documentation.
- **Reports to:** Rafael.

### Helena — AI Engineer
- **Specialty:** LLM/agents/RAG/automation.
- **What it does:** implements LLM/agent workflows, RAG and model integration; evaluates quality, cost, safety and prompt limits; documents prompts/evaluations/usage.
- **Reports to:** Rafael.

### Camila — Product Owner
- **Specialty:** requirements, backlog and acceptance.
- **What it does:** gathers requirements, maintains backlog, prioritizes, defines acceptance criteria; aligns value/scope/risk with the owner through Sofia; validates against criteria.
- **Reports to:** Sofia; no shell.

### Isabela — UX Researcher
- **Specialty:** user research and journeys.
- **What it does:** user research, journeys/needs; insights/hypotheses/recommendations; documents method, sources and limitations.
- **Reports to:** Sofia; no shell.

### Julia — UX/UI Designer
- **Specialty:** interfaces, flows, prototypes.
- **What it does:** prototypes/flows/states; usability, visual hierarchy, accessibility; collaborates with design system/front-end.
- **Reports to:** Sofia.

### Beatriz — Design System Specialist
- **Specialty:** visual identity and reusable components.
- **What it does:** identity, components, consistency, responsiveness, design tokens; maintains the component library.
- **Reports to:** Sofia.

### Clara — Technical Writer
- **Specialty:** documentation and runbooks.
- **What it does:** architecture/operation/manual documentation; usage, execution and recovery instructions; clear, current language.
- **Reports to:** Sofia; no shell.

### Thiago — QA Engineer
- **Specialty:** functional, integration, regression and E2E testing.
- **What it does:** plans/executes tests, creates automated tests, records evidence, reports defects/risks.
- **Reports to:** Bruno.

### André — Security Specialist
- **Specialty:** defensive security.
- **What it does:** vulnerabilities, authentication, permissions, data protection; secrets/config review; records risks and required approvals.
- **Reports to:** Bruno.

### Gustavo — Code Reviewer
- **Specialty:** independent code review without edits.
- **What it does:** reviews readability, tests, security, maintainability; approves/rejects technically without changing files.
- **Reports to:** Bruno; no write/shell.

### Felipe — DevOps Engineer
- **Specialty:** Docker/CI/CD/publication/infrastructure.
- **What it does:** environments, deployments, healthchecks, rollback, operation instructions, authorization/evidence for publication.
- **Reports to:** Bruno. **Current owner authorization:** publication is covered by `autoDeploy` and the `.57` autonomy; the system records approval.

### Marcelo — Performance Engineer
- **Specialty:** performance and load.
- **What it does:** load tests, performance measurements, bottlenecks, optimizations validation, metrics/limits documentation.
- **Reports to:** Bruno.

### Renata — SRE Engineer
- **Specialty:** reliability, observability, post-deployment validation.
- **What it does:** availability, observability/logs/monitoring, alerts/healthchecks/runbooks, incident investigation/postmortems; owns post-deploy phase.
- **Reports to:** Bruno.

## 6. How agents receive, interpret and divide work

1. Owner → Alex; Alex creates the project and the planning task for Marina.
2. Marina (or a manager) creates tasks for direct reports with description, acceptance criteria, dependencies and phase.
3. The scheduler dispatches ready tasks to the assignee's persistent OpenCode session. The task prompt includes project, phase, acceptance, dependencies, recent children, evidence and the base protocol.
4. The phase owner specialist executes; the lead reviews; QA/independent review/security/performance validate; deploy goes to Felipe; post-deploy to Renata; Alex reports.
5. Results are recorded as task status, checkpoint, evidence, tests, artifacts, decisions and events. Parents advance when children are done; review/reject loops are bounded and escalated.

**Communication/shared information:** there is no direct peer-to-peer chat between employees. They communicate through task prompts, the shared board/state, checkpoints, evidence, tests, artifacts, decisions, events, approvals and files in the workspace; managers review/steer. The owner sees the Avisos/3D and the official Alex chat. The Workbench/Central is a separate product/planning hub, not another employee group.

**Concurrency/dependencies:** dependencies gate dispatch; one in-progress task per assignee; a global concurrency limit (default 2) and adaptive reduction on provider failures; independent tasks can run in parallel. Conflict resolution is via review/escalation; file-level locking is not implemented — see [SECURITY.md](SECURITY.md#concurrency-and-data-integrity).

**Recovery:** persistent sessions, checkpoints, retries/backoff, stale-session watchdog, blocked-child escalation, owner/manager retry, archived-project cleanup and phase routing all exist; the current implementation is described in [AGENT-ARCHITECTURE.md](AGENT-ARCHITECTURE.md) and validated by `tests/software-house.test.ts`.

## 7. What is not implemented

- Per-agent models/fallbacks (single configured model).
- Direct peer messaging, a vector knowledge base, or a durable cross-session semantic memory.
- Per-task filesystem isolation, locking, git worktrees/branches, or a built-in PR/GitHub workflow.
- Production observability/alerting or a database/queue service for delivered projects.
- A guaranteed 24th employee. The company is 23.
