# AI providers, models and NVIDIA integration

**Audited from:** `deploy/host-runner/opencode.json`, `deploy/host-runner/runner-entry.mjs`, `scripts/nvidia-queue.mjs`, `server/chat/nvidia.ts`, `server/workbench.ts`, `server/daily-ideas.ts`, `compose.ec2.yaml`, `docs/nvidia-opencode.md`.

## Configured provider/model

| Item | Value | Evidence |
| --- | --- | --- |
| AI House provider | **NVIDIA** | OpenCode provider `nvidia`; `Workbench` calls `providerID: 'nvidia'` |
| Model ID | **`nvidia/nemotron-3-ultra-550b-a55b`** | `server/workbench.ts` default; host config model key |
| OpenCode selector | `nvidia/nvidia/nemotron-3-ultra-550b-a55b` | `deploy/host-runner/opencode.json` (`provider id` + model id) |
| Base URL used by OpenCode | `http://127.0.0.1:4097/v1` (local NVIDIA queue) | `deploy/host-runner/opencode.json` |
| Context / output limit | **262,144 / 16,384 tokens** | `deploy/host-runner/opencode.json` model limit |
| Workbench fallback | `nvidia/nemotron-3-ultra-550b-a55b` if `NVIDIA_MODEL` is unset | `server/workbench.ts` |
| Side-chat model | `NVIDIA_MODEL` (no hard-coded fallback in `createNvidiaChat`) | `server/chat/nvidia.ts` |
| Per-agent model | **Not implemented** | Workbench passes one `this.options.model` to every employee/session |
| Fallback model | **Optional queue-level fallback** (`NVIDIA_FALLBACK_MODEL`); default off | `scripts/nvidia-queue.mjs`; no fallback is configured in the reference deployment |

**No API key, token or password is documented here.** The host keeps the NVIDIA key outside git; the application reads `NVIDIA_API_KEY` or `NVIDIA_API_KEY_FILE` (direct side chat / scripts), and the host runner entrypoint reads the protected key file mounted at `/run/secrets/nvidia.key` in the reference compose. The host OpenCode config points at the **local queue**, not at the public NVIDIA endpoint, so the provider config contains only an internal queue placeholder.

## Two inference paths

1. **AI Software House / company agents:** Office → Workbench (:14522) → OpenCode host runner (`agent-office-runner.service`) → local NVIDIA queue (`127.0.0.1:4097/v1`) → NVIDIA. The queue is started by `runner-entry.mjs`.
2. **Direct side chat and daily ideas:** the optional observation chat `server/chat/nvidia.ts` calls `https://integrate.api.nvidia.com/v1/chat/completions` directly with `NVIDIA_API_KEY`/file and a separate retry loop. `DailyIdeas` can use the local queue at `127.0.0.1:4097/v1/chat/completions` when `OFFICE_DAILY_IDEAS=1`. These paths are not the 23-agent runtime and cannot execute tools.

## Queue, limits and retries

- The local queue (`scripts/nvidia-queue.mjs`) defaults to **one inference request at a time** (including OpenCode subagents). `NVIDIA_QUEUE_CONCURRENCY` (1–8, default 1) allows a bounded pool after capacity is validated. It keeps a 2-second minimum start gap, a pending-request cap of **16**, a **300-second** timeout, and retries (up to 4 attempts) for HTTP 429/502/503/504 with `Retry-After`/exponential backoff. A full queue returns 429.
- The direct side chat uses a 180-second timeout, max 3 attempts, 429/502/503/504 retry with backoff, and `max_tokens: 1200`; it sets `chat_template_kwargs.enable_thinking=false` for `nvidia/nemotron-3-ultra*`.
- The Agent Office task layer adds bounded retries, backoff, checkpoint resume and stale-session recovery. The optional `NVIDIA_FALLBACK_MODEL` (default off) is a queue-level fallback: after the primary model fails with 404/429/5xx or a connection error, the queue retries the configured fallback model. The Workbench still uses a single configured model per session; there is no per-agent model selection.
- The queue defaults to one request at a time; this, plus the default 2-task concurrency, is the main throughput bottleneck. Raising `NVIDIA_QUEUE_CONCURRENCY` without provider capacity can increase 429s/timeouts; no real-provider load test has been run. Observed provider timeouts/errors are surfaced in diagnostics and task `lastError`; they can delay a deploy for many minutes even when the task is ready.

## API keys, tokens and usage

- Key inputs: `NVIDIA_API_KEY`, `NVIDIA_API_KEY_FILE` (direct chat/scripts); host `/home/ubuntu/.config/opencode/nvidia.key` mounted read-only as `/run/secrets/nvidia.key` in the reference compose; the host runner reads it (`runner-entry.mjs`). Keys are never placed in the repository, prompts or documentation.
- The Workbench/OpenCode Basic Auth password is read from `OFFICE_WORKBENCH_PASSWORD_FILE`; the per-run Office chat token is random and local. Do not commit runtime files (`workbench.json`, `permissions.json`, `software-house.json`, `nvidia.key`, passwords).
- Agent token/usage is exposed through the Software House metrics and `softwarehouse_get_usage`; there is **no hard budget enforcement** and no billing/provisioning system. The queue has no per-agent quota.
- **Context window:** 262,144 input / 16,384 output for the configured model, from the host config. The Agent Office does not implement additional automatic truncation/compaction; long sessions are bounded by OpenCode/model behavior. This is a runtime/model limit, not an application-enforced token budget.

## Function calling and tools

- Company agents receive OpenCode's native toolset and the `softwarehouse` MCP. The NVIDIA model is used through OpenCode's OpenAI-compatible provider; tool/function calling is handled by OpenCode, not by an Agent Office function-calling layer.
- The direct side chat explicitly **cannot** run tools or modify files; its system prompt restricts it to sanitized activity metadata and chat history.
- The exact provider response headers, rate limits and model availability are controlled by NVIDIA and the host's queue. The repository does not define per-model rate-limit tiers.

## Operational evidence and known risk

- The reference `.60` deployment is configured with one large NVIDIA model; in the audited period the provider repeatedly returned `provider_error` / long response-header timeouts. A task could remain `in_progress` with zero tools until the stale watchdog aborted/restarted it. This is a **provider-throughput risk**, not a task-routing bug; the autonomy `.57` resolves permission waits, not model slowness.
- To use a different primary model, change `NVIDIA_MODEL`/the host OpenCode config (and queue/provider capacity) and re-activate with the safe installer. The optional `NVIDIA_FALLBACK_MODEL` is passed by the host runner; it must be a model the NVIDIA API accepts. Per-agent model selection would require a code/config change in the Workbench; it is not a current feature.
