# AI Software House — operação, auditoria e publicação

## Guardas de estabilidade (cada uma coberta por teste)

| Incidente | Sintoma | Guarda | Teste |
| --- | --- | --- | --- |
| Tarefa-mãe sem fechamento | gestor reativado a cada ~45s; `attempt` cresce; timeout de 15 min | após 3 ciclos a mãe vai para revisão do gestor seguinte (`task.review_escalated`); bloqueadas com filhas prontas são recuperadas | `stops the manager review loop...`, `bounded ...` |
| Sessão presa do agente | tarefa `ready`, agente "disponível" no board, sessão OpenCode `busy` sem permissão | watchdog de 60s aborta sessão ocupada sem tarefa `in_progress` | `aborts a stale busy employee session...` |
| Permissão escondida | agente `busy` esperando dono, board mostra disponível | localhost não é externo; permissões sensíveis de sessões full-access aparecem no Avisos e nos cartões | `allow loopback checks...`, `surface full-access...` |
| Revisão no topo infinita | Alex recebe avisos para sempre | após 3 avisos, cria aprovação pendente do proprietário e para de nudgar; Avisos lista a decisão | `stops nudging the top reviewer...` |
| Filha bloqueada | cadeia inteira parada | escalonamento ao gestor direto e retry com backoff | `escalates a blocked child...` |
| Retry antigo ainda bloqueado | mãe não avança | original bloqueado é cancelado quando o retry aprovado é concluído | `superseded...` |
| Aviso genérico | motivo específico escondido por texto legado | `AUTO_WAITING_REASONS` ignora textos genéricos | `legacy...` |
| Timeout | tarefa vai para `ready` e fica no retry | retry com backoff, checkpoint, tentativas limitadas | `retries...`, `timeout...` |
| Loop de revisão | `reviewNudges`/`reviewNudgeAt` | limite de 3 avisos e escalonamento hierárquico | `review...` |

## Diagnóstico rápido (ler somente, sem alterar)

1. `curl -s http://127.0.0.1:14521/api/software-house` → tarefas, `agentStatuses`, `events`.
2. `curl -s http://127.0.0.1:14521/api/workbench` → sessões; `/api/workbench/sessions/<id>` → status/permissões.
3. `/api/workbench/approvals` → permissões/perguntas pendentes.
4. Eventos-gatilho: `task.owner_review_needed`, `task.review_escalated`, `task.stale_session_aborted`, `task.review_stalled`, `task.blocked`.

## Publicação de cada etapa

1. `npm run check` (typecheck + lint + testes + build).
2. `git add/commit`, push para `main` e `codex/web-opencode-chat` via SSH.
3. Build da imagem `software-house-YYYYMMDD.NN` na EC2, `compose.ec2.yaml`, `docker compose up -d --no-build office`.
4. Verificar `/api/health` e `/api/software-house`.
5. Tag/release GitHub (`image-YYYYMMDD.NN`) e atualizar `CHANGELOG.md` — a prévia é <https://office.slax.com.br>.
6. Repositórios dos projetos da Software House: privados em <https://github.com/leandroslax>, com README/CHANGELOG e commits por etapa; o campo `repo/url` do projeto é o alvo de publicação, não o repositório Git.

## Repositórios

- Agent Office (código): <https://github.com/leandroslax/agent-office-slax> (público).
- Projetos da Software House: privados em `github.com/leandroslax/<nome-do-projeto>` (ex.: `aurora-coffee-svg`, `servicedesk-slax`, `software-house-demo`).
- Prévia do Agent Office: <https://office.slax.com.br>.
- Prévia do projeto Aurora: <https://coffee.slax.com.br>.
