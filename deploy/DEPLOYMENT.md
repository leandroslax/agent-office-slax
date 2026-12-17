# Agent Office 3D — EC2 + NVIDIA

## Autonomia permanente dos agentes — 17/12/2026 (`.57`)

- **Imagem:** `agent-office-3d:software-house-20261217.57`. **Estado atual, catálogo e autonomia:** [docs/STATUS.md](../docs/STATUS.md), [docs/AGENTES.md](../docs/AGENTES.md), [docs/AGENT-ARCHITECTURE.md](../docs/AGENT-ARCHITECTURE.md).
- Workbench: para sessões `employee` com `fullAccess`, perguntas técnicas são respondidas automaticamente (opção afirmativa ou “Sim, pode prosseguir”) e permissões sensíveis técnicas são autoaprovadas; a auditoria registra `QuestionAutoAnswered`.
- Prompt-base e `taskPrompt`: acesso total/autorização permanente; não pedir permissão técnica; não usar `question` para isso.
- **Validação:** 524 testes aprovados, 2 ignorados; imagem `.57` saudável.

## Decisão também no chat do agente — 17/12/2026 (`.56`)

- **Imagem:** `agent-office-3d:software-house-20261217.56`.
- `SoftwareHouseNotice` (chat de agente da Software House) renderiza `AgentDecisionCard`: a pergunta/permissão/decissão podem ser resolvidas ali, com as mesmas APIs.
- **Validação:** 523 testes aprovados, 2 ignorados; imagem `.56` saudável.

## Decisão no painel do agente — 17/12/2026 (`.55`)

- **Imagem:** `agent-office-3d:software-house-20261217.55`.
- `AgentDecisionCard` no `DetailPanel`: permissão OpenCode (permitir uma vez/projeto/Software House/acesso total/negar), pergunta com `WorkQuestionCard` e decisão do proprietário (aprovar/rejeitar), usando as mesmas APIs do Avisos.
- **Validação:** 523 testes aprovados, 2 ignorados; imagem `.55` saudável.

## Sequência deploy → pós-deploy — 17/12/2026 (`.54`)

- **Imagem:** `agent-office-3d:software-house-20261217.54`.
- `ensureDeployBeforePostdeploy`: cancela filha de pós-deploy prematura e recria o deploy do Felipe; `ensureDeployRouting` só considera tarefas de fase `deploy` como caminho DevOps ativo.
- **Validação:** 521 testes aprovados, 2 ignorados; imagem `.54` saudável.

## Especialista por fase e alerta de bloqueio — 17/12/2026 (`.53`)

- **Imagem:** `agent-office-3d:software-house-20261217.53`.
- `ensureSpecialistRouting`: tarefa de líder (Rafael/Sofia/Bruno) para fase com dono especialista ganha filha automática para o dono da fase, com o líder como revisor; deploy segue o roteamento próprio.
- Corrige `create_task` quando a aprovação herdada já está decidida (autoDeploy) — não chama `decideApproval` novamente.
- `ensureOwnerBlockers`: bloqueios de DNS/vhost/SSL viram aprovação pendente pedida por Alex, visível em Avisos + balão.
- **Validação:** 520 testes aprovados, 2 ignorados; imagem `.53` saudável.

## URL inferida e duplicatas de deploy — 17/12/2026 (`.52`)

- **Imagem:** `agent-office-3d:software-house-20261217.52`.
- `inferProjectUrl`: usa título/briefing/tarefas quando `project.url` está vazio; deploy routing não depende mais de `url/repo`.
- Cancela tentativas de deploy duplicadas quando já existe um caminho DevOps ativo (evita 3 bloqueadas + 1 em execução).
- **Validação:** 517 testes aprovados, 2 ignorados; imagem `.52` saudável.

## Deploy roteado ao DevOps — 17/12/2026 (`.51`)

- **Imagem:** `agent-office-3d:software-house-20261217.51`.
- `ensureDeployRouting`: tarefa de deploy de projeto web atribuída a líder sem filha de DevOps recebe filha automática para Felipe; pai vira `waiting`; tentativas duplicadas do mesmo pai são canceladas; filha herda aprovação/autoDeploy.
- **Validação:** 516 testes aprovados, 2 ignorados; imagem `.51` saudável.

## Tarefas de projetos arquivados — 17/12/2026 (`.50`)

- **Imagem:** `agent-office-3d:software-house-20261217.50`.
- O quadro de Tarefas filtra tarefas de projetos `archived`; checkbox “Mostrar tarefas de projetos arquivados”.
- **Validação:** 515 testes aprovados, 2 ignorados; imagem `.50` saudável.

## Liderança no escritório — 17/12/2026 (`.49`)

- **Imagem:** `agent-office-3d:software-house-20261217.49`.
- `projectOfficeIds`: Alex + `SH_MANAGEMENT_IDS` (Marina, Rafael, Sofia, Bruno) obrigatórios no escritório quando há projeto ativo/pausado ou um gestor trabalhando (ex.: Alex lendo o pedido); depois Camila/Isabela e time do projeto, até 10 mesas.
- **Validação:** 515 testes aprovados, 2 ignorados; imagem `.49` saudável.

## Estado ao vivo consistente — 17/12/2026 (`.48`)

- **Imagem:** `agent-office-3d:software-house-20261217.48`.
- `agentStatuses`/`syncOfficeRoster`: sessão OpenCode ocupada sem tarefa da Software House vira `working`/`planning`/`reviewing`/`testing` na tela principal, com motivo “Sessão ativa no OpenCode”.
- Corrige “Alex disponível na tela principal / Trabalhando no chat” enquanto ele lê o pedido.
- **Validação:** 515 testes aprovados, 2 ignorados; imagem `.48` saudável.

## Instalador seguro com sudo — 17/12/2026 (`.47`)

- **Imagem:** `agent-office-3d:software-house-20261217.47`.
- `apply-team-when-idle.py` recusa rodar sem root; o instalador sem `sudo` falhava em `PermissionError` e repetia `runner-maintenance`, bloqueando prompts.
- Execução correta: `sudo python3 scripts/apply-team-when-idle.py` (ou `--check-only`).
- **Validação:** 514 testes aprovados, 2 ignorados; imagem `.47` saudável.

## Arquivar projeto da Software House — 17/12/2026 (`.46`)

- **Imagem:** `agent-office-3d:software-house-20261217.46`.
- Botão “Arquivar projeto” para projetos concluídos; rota `POST /api/software-house/projects/:id/archive`; exige `completed`; oculta da lista de recursos, preservando delivery/site.
- O Aurora (`aurora-coffee-svg`) foi arquivado; ele é projeto da Software House, não projeto do OpenCode/Central.
- **Validação:** 514 testes aprovados, 2 ignorados; imagem `.46` saudável.

## Arquitetura web, guarda de entrega e alertas — 17/12/2026 (`.45`)

- **Imagem:** `agent-office-3d:software-house-20261217.45`.
- Playbook web no `software-house-base.md` e regeneração do `opencode.json` (23 agentes).
- `ensureWebPipeline`: cria deploy automaticamente se um projeto web fechar tarefas sem deploy; conclui/registra entrega quando o deploy está feito e o build publicado confere.
- Avisos agora incluem perguntas OpenCode; balões 3D para permission/question/decisão do proprietário; `ownerAlerts` na store.
- **Validação:** 513 testes; imagem `.45` saudável.

## Verificação de publicação — 17/12/2026 (`.44`)

- **Imagem:** `agent-office-3d:software-house-20261217.44`.
- `verifyPublishedBuild` compara o `index.html`/assets do `dist` local com o HTML servido; `published` só quando os hashes conferem. O caso Aurora (site antigo respondendo 200) falhava.
- Prompt de publicação: copiar o build para o alvo e confirmar o asset novo.
- **Publicação real do Aurora:** dist novo publicado em `/home/ubuntu/projects/site/dist` (backup `dist.backup-20261217-165801` e tar do fonte); índice remoto novo `assets/index-BLmobphe.js`, 33 imagens, produtos 200.
- **Validação:** 510 testes aprovados, 2 ignorados; imagem `.44` saudável.

## Card de projeto concluído — 17/12/2026 (`.43`)

- **Imagem:** `agent-office-3d:software-house-20261217.43`.
- Card no quadro quando `openTasks = 0`: “Projeto concluído — nenhuma tarefa pendente”, contagens de concluídas/encerradas/canceladas.
- `deliverProjectOwner` aborta sessões de todas as tarefas abertas (não só in_progress), eliminando “Aguardando” residual.
- **Validação:** 509 testes aprovados, 2 ignorados; imagem `.43` saudável.

## Entrega pelo proprietário e QA proporcional — 17/12/2026 (`.42`)

- **Imagem:** `agent-office-3d:software-house-20261217.42`.
- Botão “Concluir entrega” no projeto: cancela tarefas abertas, aborta sessões em execução, marca `completed`, verifica a URL e registra `delivery` com pendências/QA.
- `buildDelivery` verifica a URL mesmo sem tarefa de deploy; `published` se responder 2xx/3xx.
- QA proporcional no prompt: build/assets/URL/critérios; sem Playwright/screenshots/acessibilidade/meta além do pedido.
- **Validação:** 509 testes aprovados, 2 ignorados; imagem `.42` saudável.

## Progresso real — 17/12/2026 (`.41`)

- **Imagem:** `agent-office-3d:software-house-20261217.41`.
- `SHTask.progress` + `update_task(progress 0–100)` no MCP; `complete_task`/aprovação = 100; retry/refação limpa o informado.
- Fallback de folha sem informe: in_progress 50%, review 90%, done 100%, demais 0%.
- **Validação:** 508 testes aprovados, 2 ignorados; imagem `.41` saudável.

## Percentual nos cards — 17/12/2026 (`.40`)

- **Imagem:** `agent-office-3d:software-house-20261217.40`.
- `taskProgress` no card: tarefas-mãe por filhas `done/total`; folhas 100% se `done`, 0% caso contrário. Barra e percentual no quadro.
- **Validação:** 506 testes aprovados, 2 ignorados; imagem `.40` saudável.

## Ampliar tentativas — 17/12/2026 (`.39`)

- **Imagem:** `agent-office-3d:software-house-20261217.39`.
- Seletor de Tentativas de 1 a 10; `resumeTask` usa `max(task.maxAttempts, task.attempt + 1, settings.maxAttempts)`.
- **Validação:** 503 testes aprovados, 2 ignorados; imagem `.39` saudável.

## Retomar tarefa bloqueada — 17/12/2026 (`.38`)

- **Imagem:** `agent-office-3d:software-house-20261217.38`.
- Nova rota `POST /api/software-house/tasks/:id/retry` e botão “Retomar tarefa” no detalhe da tarefa bloqueada; limpa bloqueio, concede uma tentativa extra (`maxAttempts = attempt + 1`) e reagenda. O pai em `waiting` é destravado quando a filha conclui.
- **Validação:** 502 testes aprovados, 2 ignorados; imagem `.38` saudável.

## Decisão do proprietário aplicada à revisão — 17/12/2026 (`.37`)

- **Imagem:** `agent-office-3d:software-house-20261217.37`.
- O `decideApproval` de uma aprovação `ownerReviewApprovalId` aplica a decisão: aprovado → tarefa `done`; rejeitado → tarefa `ready` para o responsável. Reconciliador cobre decisões já registradas.
- O time do escritório inclui os revisores dos projetos (Alex).
- **Validação:** 501 testes aprovados, 2 ignorados; imagem `.37` saudável.

## Chat do proprietário com o gestor — 17/12/2026 (`.36`)

- **Imagem:** `agent-office-3d:software-house-20261217.36`.
- `nudgeReviews` retorna antes do bloco de status/abort quando não há tarefa elegível; revisão aguardando o proprietário não interrompe mais o chat do Alex/gestor.
- **Validação:** 500 testes aprovados, 2 ignorados; imagem `.36` saudável.

## Time por projeto no escritório — 17/12/2026 (`.35`)

- **Imagem:** `agent-office-3d:software-house-20261217.35`.
- `projectOfficeIds`: piso permanente +, por projeto ativo, coordenador/gestor + 2 analistas + agentes com tarefas abertas, até 10 mesas. A mensagem da sidebar e o painel mostram o mix real no escritório/home.
- **Validação:** 499 testes aprovados, 2 ignorados; imagem `.35` saudável.

## Contexto real no detalhe — 17/12/2026 (`.34`)

- **Imagem:** `agent-office-3d:software-house-20261217.34`.
- O painel do agente (23 AI Software House) busca o estado da Software House e mostra o trabalho atual ou a revisão: tarefa, projeto, caminho, responsável/revisor, fase, filhas, evidências, resumo e decisão pendente do proprietário.
- Removida a mensagem legada “agentes originais do Claude Code”; os rótulos de “ao vivo” ficaram provider-agnósticos.
- **Validação:** 498 testes aprovados, 2 ignorados; imagem `.34` saudável.

## Auditoria de estabilidade — 17/12/2026 (`.33`)

- **Imagem:** `agent-office-3d:software-house-20261217.33`.
- Watchdog `recoverStaleBusySessions`: sessão ocupada sem tarefa `in_progress` e com tarefa `ready` é abortada após 60s, sem interromper permissão/pergunta pendente do proprietário.
- Revisor do topo (Alex): após 3 avisos, não é mais nudged; a tarefa recebe aprovação pendente do proprietário (`ownerReviewApprovalId`) e aparece no **Avisos** / Aprovações.
- **Validação:** 495 testes aprovados, 2 ignorados; imagem `.33` saudável.
- **Versionamento:** tags/releases das etapas `.24-.33` em `github.com/leandroslax/agent-office-slax`; projetos da Software House em repositórios privados na mesma conta.

## Loop de revisão do gestor — 17/12/2026 (`.32`)

- **Imagem:** `agent-office-3d:software-house-20261217.32`.
- A tarefa-mãe com filhas concluídas é reativada no máximo 3 ciclos; depois é auto-submetida para revisão do gestor seguinte (`task.review_escalated`). Tarefas bloqueadas com filhas concluídas são recuperadas no tick.
- Caso real: `tsk_mxrgxqwp_81e2e3` (Marina) foi reenviada 53 vezes sem `complete_task` e bloqueou por timeout de 15 min; a `.32` corrige o loop e recupera a tarefa.
- **Validação:** 493 testes aprovados, 2 ignorados; imagem `.32` saudável.

## TV/PS5 na sala — 17/12/2026 (`.31`)

- **Imagem:** `agent-office-3d:software-house-20261217.31`.
- Media console + TV + PS5 em frente ao sofá; dois POIs `console` no sofá; atividade `console` no crowd/Character (controle nas mãos); obstáculo `lounge-tv` na navegação.
- **Validação:** 492 testes aprovados, 2 ignorados; imagem `.31` saudável.

## Avisos com permissões pendentes — 17/12/2026 (`.30`)

- **Imagem:** `agent-office-3d:software-house-20261217.30`.
- O botão Avisos do topo soma `fullAccess + pending permissions`; o menu lista qualquer permissão pendente (agente, ferramenta, comandos, sensibilidade) com Permitir uma vez/Negar; as opções de escopo e o cartão ficam na tela.
- **Validação:** 491 testes aprovados, 2 ignorados; imagem `.30` saudável.

## Permissões locais e visibilidade — 17/12/2026 (`.29`)

- **Imagem:** `agent-office-3d:software-house-20261217.29`.
- `curl`/`wget` para localhost/127.0.0.1/[::1] não é marcado como requisição externa; a verificação local do Vite volta a ser aprovada.
- O atalho que escondia permissões de sessões full access foi removido: solicitações sensíveis realmente pendentes aparecem em `/api/workbench/approvals` e no cartão de aprovação.
- **Validação:** 490 testes aprovados, 2 ignorados; imagem `.29` saudável.

## Retry aprovado destrava a tarefa-mãe — 17/12/2026 (`.28`)

- **Imagem:** `agent-office-3d:software-house-20261217.28`.
- `resolveSupersededBlockedChildren()`: se existe retry concluído do mesmo responsável/projeto/título-base, a original bloqueada vira `cancelled` com motivo “Substituída…” e evento `task.superseded`; a mãe deixa de esperar para sempre.
- **Validação:** 489 testes aprovados, 2 ignorados; imagem `.28` saudável.

## Limpeza de rótulos de espera antigos — 17/12/2026 (`.27`)

- **Imagem:** `agent-office-3d:software-house-20261217.27`.
- Tarefas em `waiting` que tinham `blockedReason` genérico persistido (`Gestor aguardando as tarefas-filhas.` / `Aguardando tarefas-filhas.` / `Aguardando aprovação humana.`) passam a expor o motivo real (filho/dependência/aprovação/revisão) no servidor e na UI.
- A limpeza também ocorre no carregamento do estado; os dados/histórico não são apagados.
- **Validação:** 488 testes aprovados, 2 ignorados; imagem `.27` saudável.

## Escalonamento de bloqueios e clareza de clique — 17/12/2026 (`.26`)

- **Imagem:** `agent-office-3d:software-house-20261217.26`.
- **Escalonamento:** `escalateBlockedChildren()` aciona o gestor direto quando uma filha está bloqueada; prompt com tarefa, motivo, tentativas e opções; cooldown de 10 min; evento `task.blocked_escalated`.
- **Clique:** corpo/rótulo do agente abre o detalhe; `select` fecha o chat; o chat de funcionário mostra a Situação, tarefas aguardadas e “Ver detalhes do agente”.
- **Indicador Trabalhando:** inclui planejamento, reunião, revisão e testes.
- **Configuração:** o painel Recursos expõe Tentativas e Tempo limite por tarefa.
- **Validação:** 488 testes aprovados, 2 ignorados; imagem `.26` saudável.

## Relações de espera entre agentes — 17/12/2026 (`.25`)

- **Imagem:** `agent-office-3d:software-house-20261217.25`.
- **Servidor:** `SHAgentStatus.waitingFor`/`blocking`; motivo específico com nome do agente e da tarefa; o `OfficeEngine`/snapshot do WebSocket recebe as duas direções.
- **UI:** rótulo 3D “Aguardando <agente>”; clique no rótulo abre o detalhe; lista de indicadores e painéis “Aguardando por”/“Aguardada por” com links para o outro agente; a barra lateral e o Home Office mostram o motivo e a tarefa do agente; o agente bloqueado também mostra a própria tarefa em andamento.
- **Testes:** 486 aprovados, 2 ignorados (inclui a cadeia Marina → Sofia → Beatriz no servidor e o clique no indicador).

## Correção do 3D e da equipe mínima — 17/12/2026 (`.24`)

- **Imagem:** `agent-office-3d:software-house-20261217.24`, código `fix: keep min team in physical office` (ver commit no topo do repositório).
- **Causa:** o 3D aplicava `filters.status`/`filters.location`; a equipe não mudava de lugar, era escondida pelo filtro e reanimada. Além disso, os agentes originais do Claude Code tinham perdido a regra original de só aparecer quando ativos, aumentando o entra/sai.
- **Correção:** o 3D virou o escritório físico: a equipe mínima sempre visível (mesmo ociosa/bloqueada) e não é afetada por status/localização/projeto/seleção; os originais do Claude Code voltam a aparecer só quando ativos; as listas/indicadores continuam filtráveis e a empresa de 23 é sempre contada (Central com 3 originais = 26; Home Office 20; Software House 23).
- **Equipe mínima atual:** Marina (Gerente de Projetos/coordenadora), Camila (Product Owner) e Isabela (UX Researcher). Alex (Diretor Executivo) permanece em home office. Os originals Alan/Coordenador de Projetos/Rich são o time original do Central, não a equipe mínima.
- **Runner:** o instalador seguro concluiu a ativação do `opencode.json`/MCP `.23` (equipe mínima, checkpoint) após o trabalho ficar ocioso; o runner está ativo.
- **Validação:** `npm run check` com **484 testes aprovados e 2 ignorados**; Office `.24` health 200 e container saudável.

## Otimização operacional e autonomia — 17/12/2026 (`.23`)

- **Imagem:** `agent-office-3d:software-house-20261217.23`, commit `ee10832` (branch `codex/web-opencode-chat` / `main`). A `.22` foi um passo intermediário; a `.21` e a `.22` continuam disponíveis para rollback.
- **Equipe mínima:** 3 no escritório (Marina, Camila, Isabela — configurável 1 coordenador + 2 analistas), 20 em home office, limite de 10 mesas, substituição automática. Indicadores clicáveis no painel esquerdo e filtros de localização/estado independentes. A 3D desenha somente alocados ao escritório, inclusive ociosos.
- **Permissões:** grants persistentes por operação/projeto/Software House em `/home/ubuntu/.agent-office-3d/permissions.json`, Modo Autônomo (configurável; ativo desde a `.57`), revogação no dashboard, auditoria. O Acesso total dos 23, desde a `.57`, autoaprova permissões técnicas sensíveis e perguntas técnicas; decisões de negócio irreversíveis continuam com o proprietário.
- **Recuperação:** backoff exponencial, checkpoint (`update_task.checkpoint`), retomada na mesma sessão, recuperação após restart, prevenção de duplicadas, prioridade/caminho crítico, concorrência adaptativa, redistribuição e tratamento de falha NVIDIA/OpenCode.
- **Monitoramento e entrega:** fila, execução/aguardo, tempo médio, retries, falhas, sessões interrompidas, motivos de bloqueio, última atividade, tokens por agente/projeto; entrega automática ao concluir projeto (resumo, agentes, caminho, repo, URL, portas, containers, testes, deploy verificado e pendências).
- **Validação:** `npm run check` → **483 testes aprovados, 2 ignorados**; build e typecheck aprovados. Office health 200, container `agent-office-3d-office-1` saudável na imagem `.23`; runner `active`; URL pública responde 401 (Basic Auth), como esperado.
- **Estado operacional no deploy:** beatriz com tarefa de SVGs da Aurora Coffee bloqueada por timeout; Sofia em retry in_progress; Marina aguardando. Nenhuma tarefa/dado foi apagado; o estado e o histórico foram preservados.
- **Instalador seguro de prompts/MCP:** iniciado em background em 17/12/2026 com `apply-team-when-idle.py`; aguardando zero sessões ativas/decisões/pesquisa/tarefas da empresa. No momento do deploy: `(1, 0, False, 1)`. Quando o trabalho atual terminar, ele aplica o `opencode.json` `.23` (prompt da equipe mínima/checkpoint e MCP com `update_task.checkpoint`) com backup e rollback automático. **Não interrompe tarefas em andamento.**
- **Backups:** `/home/ubuntu/backups/agent-office-pre-slaX-20261217T132407Z.tgz` (estado/credenciais) e os backups automáticos do instalador em `/opt/agent-office-3d/backups/software-house-*`.
- **Rollback:** trocar a imagem no `compose.ec2.yaml` para `.22` ou `.21`, `sudo docker compose -f compose.ec2.yaml up -d --no-build office`; o estado/credenciais não mudam. Para o runner, restaurar o backup do instalador e reiniciar `agent-office-runner`.
- **Limitações:** a fila medida é a fila de orquestração/inferência do Agent Office (o proxy NVIDIA 4097 não expõe endpoint de fila); tokens por projeto são atribuídos pela tarefa mais recente do agente; o Modo Autônomo está ativo desde a `.57`; a URL pública exige Basic Auth.

## AI Software House — 23 agentes, operação e dashboard — 17/12/2026

- **Catálogo canônico:** `shared/software-house.json` com 23 agentes nomeados,
  responsabilidades, competências, limites, instruções individuais, gestor direto
  e departamento. Hierarquia: Alex → Marina → Rafael/Sofia/Bruno → especialistas.
  A configuração OpenCode é gerada por `npm run software-house:config`.
- **OpenCode:** 23 agentes customizados (Alex primário; os 22 demais `subagent`
  ocultos) com `task` nativo negado e MCP `softwarehouse_*` permitido. A Central de
  projetos e a equipe de 6 papéis continuam no mesmo arquivo. Beatriz, Clara,
  Gustavo e papéis somente leitura não editam código; os papéis técnicos podem
  editar; shell permanece `ask`; diretórios externos ficam negados.
- **Sessões:** um agente = uma sessão OpenCode persistente, criada sob demanda para
  tarefas e para Alex. As 22 sessões de trabalho ficam ocultas no histórico comum,
  mas são monitoradas e aparecem no Agent Office; o usuário não pode conversar
  diretamente com elas pela lateral. O chat oficial é com Alex.
- **Orquestração:** `server/software-house.ts` mantém estado JSON persistente
  (`~/.agent-office-3d/software-house.json`), filas por agente, dependências,
  limite de concorrência, timeout, retentativas, limite de depth, detecção de
  ciclos, auditoria e consumo de tokens. A orquestração não usa o `task` nativo
  aninhado (não suportado no OpenCode 1.19.6); cria tarefas via MCP e despacha a
  sessão do responsável. O gestor direto valida; especialistas nunca marcam
  `done`; deploy exige aprovação humana no quadro.
- **MCP:** `deploy/host-runner/software-house-mcp.mjs` (stdio, Node do host) expõe
  15 ferramentas `softwarehouse_*`, disponíveis apenas aos 23 agentes da empresa
  (permissão global `softwarehouse_*: deny`; os legados build/plan/team não veem).
  O token local fica em
  `~/.agent-office-3d/software-house-token` (0600). O endpoint interno é
  `POST /api/software-house/mcp`, autenticado por `x-agent-office-software-house`.
  `GET /api/software-house` é somente leitura e passa pelo login do Nginx.
- **Dashboard:** botão **Software House** no topo. Organograma, projetos, Kanban,
  23 agentes, atividades, decisões, aprovações, consumo, entregas, repositório,
  caminho absoluto, containers, portas, comandos, URLs, bloqueios e botão
  **Chat com Alex**. A Central de projetos foi preservada.
- **Configuração:** ativação pelo mesmo instalador seguro
  `scripts/apply-team-when-idle.py`, que agora aguarda sessões, decisões, pesquisa
  diária e tarefas em execução da Software House, faz backup, aplica e valida os
  23 agentes + equipe + MCP. Ele exige o token local gerado pelo serviço Office.
- **Imagem:** `agent-office-3d:software-house-20261217.10`. Imagem anterior:
  `agent-office-3d:team-20261216`. Publicar somente `office`.
- **Presença e home office:** o escritório 3D usa as 10 mesas originais para 10
  funcionários presenciais. Os outros 13 são home office, marcados na sidebar,
  topbar, detalhe e dashboard; não são desenhados no piso 3D. A hierarquia é
  operacionalmente garantida pela orquestração, não por delegação nativa aninhada.
- **Status em 17/12/2026 09:45 UTC:** Office `.21` publicado. Corrigido o loop de revisão: o revisor não é mais abortado após 45s enquanto está revisando (ganha `reviewTurnMs`, padrão 5 min), e o revisor do topo (Alex), que não tem gestor para escalar, continua recebendo a validação em vez de ficar abandonado. A tarefa `tsk_mxried6c` dos SVGs críticos será validada para destravar design/deploy.

- **Rollback:** restaurar a imagem `team-20261216` no Compose e a cópia
  `backups/software-house-*/opencode-before.json`, reiniciar `agent-office-runner`
  e recriar `office`. O estado em `software-house.json` e os históricos do OpenCode
  não são alterados pelo rollback de imagem.

## Central de projetos e equipe especializada — 16/12/2026

- Botão Central de projetos abre uma única sessão persistente com o agente nativo
  `projetos`, no projeto `central-projetos`. A sessão é reutilizada em cada abertura.
- A Central é somente de análise/produto: não edita arquivos, não executa comandos
  nem abre subagentes. Prepara escopo, prioridades e briefing. A execução ocorre
  na conversa do projeto de destino, com `build` como coordenação técnica.
- `build` delega para frontend, backend, qa e devops. Os especialistas têm prompts
  próprios e não podem criar outros subagentes. Comandos mantêm as permissões
  existentes. A orientação é trabalhar sequencialmente/reutilizar task_id e limitar
  a duas tarefas em paralelo; a fila NVIDIA continua serializando inferências.
- Papéis reais são aprendidos dos metadados nativos das mensagens e persistidos
  em `workbench.json`. O chat direto continua o perfil do especialista, em vez de
  mudar para build. Papéis aparecem na lista e nos detalhes. Nomes personalizados
  não são substituídos.
- Configuração do runner: `deploy/host-runner/opencode.json`. Ativação por
  `scripts/apply-team-when-idle.py`: aguarda zero tarefas, decisões e pesquisa
  diária, bloqueia novos prompts por alguns segundos, reavalia e só então reinicia
  `agent-office-runner`. Faz backup e restaura a configuração se a equipe não subir.
- Imagem Office: `agent-office-3d:team-20261216`.
- Validação: configuração aceita pelo OpenCode 1.19.6 instalado; lint, TypeScript,
  builds e **433 testes aprovados, 2 ignorados**. Ativação ocorreu com zero tarefas,
  decisões e pesquisa pendentes. No Chrome, duas aberturas reutilizaram a mesma
  Central e o perfil `projetos` respondeu à apresentação sem ferramentas ou
  alterações de arquivos; zero erros JavaScript. Histórico anterior preservado.
- Ver [como usar a equipe](../docs/team.md).


## Projetos, lazer e ideia diária — 16/12/2026

- Arquivar/restaurar projeto pelo Chat de trabalho. Histórico e arquivos ficam
  preservados; arquivamento recusa tarefas/permissões/perguntas pendentes, revoga
  acesso total daquele projeto e impede novos pedidos até a restauração.
- Sala, lista e contador respeitam o projeto selecionado e ocultam arquivados.
  A abertura inicial escolhe o projeto ativo com a conversa mais recente.
- Personagens disponíveis/concluídos escolhem lazer ou saída; voltam após nova
  atividade. A escolha visual é local e não gera chamadas de IA.
- Botão Ideia do dia: pesquisa automática às 09h de America/Sao_Paulo, até uma
  proposta por dia e 30 dias de histórico em `~ubuntu/.agent-office-3d/daily-ideas.json`.
  Fontes públicas: API oficial do Hacker News e busca pública de repositórios
  recém-criados do GitHub, ordenada por estrelas. A NVIDIA sintetiza uma proposta
  com validação de demanda; não executa ferramentas nem cria projetos.
- Pesquisa passa pela fila privada existente em `127.0.0.1:4097`. Aguarda o trabalho
  do OpenCode; falhas têm até 3 tentativas/dia, separadas por uma hora, sem inventar
  sugestões. Pode ser pausada pela web. Ativação inicial: `OFFICE_DAILY_IDEAS=1`.
- Imagem: `agent-office-3d:lifecycle-ideas-20261216`. Publicar somente `office`,
  sem reiniciar `agent-office-runner.service`.
- Validação: lint, TypeScript, builds e **430 testes aprovados, 2 ignorados**,
  tanto no Mac quanto no estágio Docker verify no EC2. No Chrome autenticado,
  um projeto vazio temporário foi arquivado, restaurado e arquivado novamente;
  painel de sugestões abriu sem erros JavaScript. Nenhuma conversa ou tarefa
  de usuário foi criada ou interrompida por esse teste.
- Primeira geração real salva após ajustar a saída para briefing em texto:
  “Plataforma Unificada de Agentes de IA Locais com Controle de Privacidade”,
  com 11 fontes recentes. As duas respostas anteriores não passaram na validação
  e não foram publicadas. O limite diário foi preservado.
- Uso detalhado em [projetos, lazer e sugestões](../docs/office-lifecycle.md).


## Chat lateral por agente — 16/12/2026

Clicar no personagem abre a conversa na lateral. O botão **Chat de trabalho**
continua no topo e abre a área ampla de projetos e conversas principais.
O chat lateral usa o nome, histórico e sessão nativa do personagem selecionado;
subagentes não redirecionam mais para a conversa principal.

- Rotas de subagentes exigem um projeto registrado e ascendência verificada
  pela API do OpenCode. Histórico, envio, interrupção e permissões seguem a
  sessão selecionada; acesso total continua sendo gerenciado na principal.
- Agentes ocupados precisam concluir ou interromper seu turno antes do novo envio.
- Imagem: `agent-office-3d:agent-sidechat-20261216`. Publicação somente do
  serviço `office`; o runner e as tarefas em andamento não são reiniciados.


## Conversa ampla, Markdown e streaming — 16/12/2026

O botão **Conversar** de um agente e o botão **Chat de trabalho** agora abrem a
mesma área ampla de conversa do workbench. A lateral virou um histórico de
conversas com projeto, busca, datas e ação de nova conversa; no celular ele abre
como menu. Mensagens usam Markdown seguro, blocos de código com copiar e cópia do
texto da mensagem. A resposta aparece em tempo real, o compositor cresce e a tela
vazia sugere primeiros pedidos.

- Imagem publicada: `agent-office-3d:chat-20261216`; container
  `agent-office-3d-office-1` saudável. O runner OpenCode continua no host.
- Backend: novas partes de texto incluem `id` e as mensagens incluem timestamps;
  o serviço acompanha `message.part.delta` apenas de partes `text` de mensagens
  `assistant` e nunca exibe o raciocínio interno. `GET
  /api/workbench/sessions/<id>/stream` é um SSE autenticado pelo token da execução
  que apenas avisa o cliente para acompanhar a resposta. O Nginx já tinha
  `proxy_buffering off` e `proxy_read_timeout 200s`; o stream envia heartbeat a
  cada 15s.
- Permissões e conteúdo protegido: o stream não carrega prompt nem resposta; o
  texto ao vivo chega pelo snapshot autenticado da sessão. Subagentes continuam
  compartilhando permissões e resumo de atividade, mas o texto dos filhos não é
  colocado no transcript do agente principal.
- O aviso antigo de que os projetos ficavam separados dos sistemas publicados foi
  substituído pelo aviso correto de execução no host Linux.
- Testes: `npm run check` passou com **420 testes** (2 ignorados), lint, TypeScript
  e builds. Novos testes cobrem Markdown sem HTML bruto, cópia, parser SSE, tela de
  conversa e streaming no servidor.
- Teste real no Chrome headless autenticado: uma conversa temporária foi criada e
  recebeu um pedido à NVIDIA. O texto do assistente cresceu de 10 até 533
  caracteres enquanto o status era “Trabalhando”; terminou com “Ocioso” e zero
  erros JavaScript. A conversa temporária e o usuário temporário de validação
  foram removidos depois do teste.
- Rollback: a imagem `agent-office-3d:host-runner-20261216` permanece; para voltar,
  restaure a tag no Compose e recrie o container `office`. Os dados do workbench e
  a sessão existente não foram alterados por esta etapa.

## Runner OpenCode no host Linux — 16/12/2026

O runner do workbench deixou de ser um container isolado. O OpenCode 1.19.6
agora roda como serviço systemd no host Linux, com o usuário `ubuntu`, e a fila
NVIDIA continua local em `127.0.0.1:4097`. O Agent Office permanece no container
`agent-office-3d-office-1`, mas monta `/workspace` do host e acessa o OpenCode em
`127.0.0.1:14522`.

- Código desta etapa: branch `codex/web-opencode-chat`; a imagem desta etapa foi
  `agent-office-3d:host-runner-20261216` e a versão atual do Compose usa
  `agent-office-3d:chat-20261216`. O serviço `opencode` do Compose foi removido.
- Serviço: `agent-office-runner.service` (`deploy/host-runner/`), habilitado em
  `multi-user.target` e com reinício automático. OpenCode e fila NVIDIA rodam
  como `ubuntu`; o serviço não define `NoNewPrivileges` porque o agente precisa
  do `sudo` do usuário para instalar/publicar.
- Config do OpenCode: `/opt/agent-office-host/config/opencode/opencode.json`.
  Mantém o modelo NVIDIA, `bash: ask`, `external_directory: ask` e passos
  `build` 40 / `plan` 16. Permissões de escrita/leitura fora do workspace agora
  podem ser pedidas e, com **Permitir tudo**, aprovadas automaticamente.
- Dados migrados: projetos em `/workspace`; SQLite/histórico em
  `/opt/agent-office-host/data/opencode`. A sessão
  `ses_d7f804748ffeTLNoAVOKH0pwNx`, os três subagentes históricos e a marca
  `fullAccess` foram preservados. O Compose não define mais o serviço `opencode`.
- Validado: `GET /config` com `provider.baseURL` local, fila em `4097`, OpenCode
  em `14522`, sessão e histórico legíveis, Agent Office saudável e execução real
  de `hostname` pelo OpenCode no host retornando `ip-172-31-22-44`. O teste de
  `bash` foi aprovado manualmente; o **Permitir tudo** usa o mesmo `reply once`
  já validado anteriormente.
- Verificação: `npm run check` passou com lint, TypeScript, 412 testes
  (2 ignorados) e builds; a imagem `host-runner-20261216` foi construída e o
  container está saudável. A imagem e o serviço do runner antigo permanecem
  disponíveis para rollback.
- Backups: `/opt/agent-office-3d/backups/host-runner-20261216/` contém fonte e
  runtime anteriores, os volumes `work_projects` e `opencode_data` antes da
  migração e a lista de imagens. Os volumes Docker antigos permanecem intactos.
- Rollback: parar/desabilitar `agent-office-runner.service`, restaurar o
  Compose/runner config anterior do backup, recriar `opencode` e `office` e
  conferir `nginx -t` (o proxy não foi alterado). Não remova `/workspace`,
  `/opt/agent-office-host` nem os volumes antigos.

## Integração OpenCode, permissões e fila NVIDIA — 16/12/2026

O painel **Conversar** dos agentes do Chat de trabalho agora abre a conversa real
da sessão principal do OpenCode (histórico, pedidos, ferramentas, interrupção,
perguntas e permissões). Subagentes compartilham a conversa e as permissões do
agente principal. As solicitações aparecem no chat e na tela principal com
**Permitir**, **Permitir tudo** e **Negar**.

- Código do build: commit `b779e90` na branch `codex/web-opencode-chat`.
- Imagens: `agent-office-3d:opencode-chat-20261216` (Office e build de verificação)
  e `agent-office-3d:opencode-queue-1.19.6` (runner com gateway NVIDIA privado
  em `127.0.0.1:4097`, fila serializada e espaçamento entre chamadas).
- **Permitir tudo** grava `fullAccess` no registro da sessão e aprova
  automaticamente, com `once`, as permissões futuras do agente principal e dos
  subagentes até a revogação. Perguntas não são auto-respondidas. Enquanto o
  acesso total está ativo, os botões individuais ficam ocultos e o servidor
  recusa `reject` com HTTP 409; o aviso e a revogação aparecem no chat e na tela
  principal.
- A autorização de subagentes usa somente vínculos verificados pela API do
  runner no mesmo diretório do projeto; eventos SSE não concedem acesso por si.
  Pendências são reconstruídas na reconexão do monitor. O envio duplicado na
  mesma sessão é bloqueado enquanto a execução está reservada.
- Perfis de agente (nome e aparência) e a fila NVIDIA, preparados localmente nas
  etapas anteriores, entraram neste build. A fila também está descrita em
  `deploy/runner-config.json` (`baseURL` local do runner).
- Verificação: `npm run check` e estágio Docker `verify` passaram com 412 testes
  (2 ignorados), lint, TypeScript, build do app/servidor e build de páginas.
- Deploy validado: containers novos com health `200`, 1 agente e provedores
  `claude-code`/`opencode`; runner ouvindo 4096 e 4097 e com `baseURL`
  `http://127.0.0.1:4097/v1`; sessão existente preservada e ociosa.
- Teste ao vivo do novo endpoint de acesso total: habilitar, ver o indicador em
  `/api/workbench/approvals`, revogar e confirmar `fullAccess` ausente. Nenhuma
  permissão de tarefa foi aprovada durante o deploy.
- Backups no EC2: `/opt/agent-office-3d/backups/opencode-chat-20261216/`
  (fonte e runtime anteriores à sincronização) e
  `/opt/agent-office-3d/backups/opencode-chat-20261216/deploy-before/` (fonte,
  runtime, volumes e imagens antes do deploy). Volumes não foram apagados.
- Rollback: manter as imagens antigas `agent-office-3d:workbench-20261216` e
  `agent-office-3d:opencode-1.19.6`; o Compose anterior está em
  `backups/opencode-chat-20261216/source-before-sync.tar.gz`. Restaurar o
  Compose/runner-config antigos, subir os containers e conferir
  `nginx -t` antes de qualquer recarga (o proxy não foi alterado neste deploy).

As seções abaixo preservam o histórico das etapas anteriores.

## Chat de trabalho pela web — 16/12/2026

O botão **Chat de trabalho** agora cria projetos e sessões reais do OpenCode,
envia pedidos em Planejar/Executar, mostra histórico e resultados de ferramentas,
recebe aprovações/perguntas e permite interromper a execução.
Veja [como usar](../docs/work-chat.md).

- Imagem desta etapa: `agent-office-3d:workbench-20261216`.
- Runner: `agent-office-3d-opencode-1`, OpenCode 1.19.6 em container separado,
  API privada em `127.0.0.1:14522`. Sem pastas de sistemas produtivos ou Docker socket.
- Modelo NVIDIA e credenciais do site preservados. Senha interna do runner em
  arquivo protegido no EC2, sem exportação para o Mac.
- Projetos: volume `agent-office-3d_work_projects`; histórico e estado do runner:
  `agent-office-3d_opencode_data`. Registro: `~ubuntu/.agent-office-3d/workbench.json`.
- O container Office compartilha somente a área de projetos e acessa a API
  interna com autenticação. O runner não recebe diretórios dos demais sistemas.
- Limites: até duas execuções simultâneas entre projetos; comandos pedem
  aprovação, com Permitir/Negar (a versão atual também oferece Permitir tudo com revogação). As permissões são validadas por sessão.
- 396 testes aprovados e 2 ignorados; lint, TypeScript e build aprovados.
- Validação real em instância temporária: criou `prova.md` com
  `WEB_CHAT_ETAPA_1`; uma segunda mensagem na mesma sessão alterou para
  `WEB_CHAT_ETAPA_2`; o comando inofensivo `printf WEB_CHAT_BASH_OK` aguardou
  aprovação e completou após a resposta `once`.
- A atividade da execução foi recebida pelo monitor: OpenCode/NVIDIA real,
  ferramentas write/read/edit e `simulated: false`.
- Formulário publicado testado no Chrome: pedido enviado pela interface, resposta
  real `WEB_CHAT_BROWSER_OK`, histórico recuperado após recarregar, sem erros JavaScript.
- Permissões e perguntas de subagentes são aceitas somente depois de verificar
  a relação com a sessão raiz e o diretório do projeto, inclusive após reinício.
- Fonte e Compose anteriores preservados em `backups/before-workbench-*`.
  A imagem anterior `agent-office-3d:nvidia-20261216` foi mantida.

As seções abaixo registram a instalação inicial anterior ao chat de trabalho.

Substituição preparada e validada em 16/12/2026 para Leandro Santos.

## Instalação

- URL: https://office.slax.com.br
- Repositório: https://github.com/vitormenoli/agent-office-3d
- Base: `922afd8f4e34ec80b1d780f22f28bc10cc809b94`, versão 0.2.0, licença MIT.
- Fonte no EC2: `/opt/agent-office-3d`; branch `codex/nvidia-opencode`.
- Compose: `compose.ec2.yaml`; projeto `agent-office-3d`.
- Container: `agent-office-3d-office-1`; bind `127.0.0.1:14521`.
- Imagem: `agent-office-3d:nvidia-20261216`.
- HTTPS, certificado e usuário/senha foram preservados da publicação anterior.
- A raiz abre o escritório ao vivo. O modo de demonstração continua separado.

## NVIDIA e OpenCode

- OpenCode instalado: 1.19.6, em `/home/ubuntu/.opencode/bin/opencode`.
- Plugin: `/home/ubuntu/.config/opencode/plugins/agent-office.js`.
- Modelo: `nvidia/nemotron-3-ultra-550b-a55b`.
- Chave: arquivo existente `/home/ubuntu/.config/opencode/nvidia.key`, montado
  somente para leitura no container. A chave não foi exportada para o Mac.
- O OpenCode passou a referenciar esse arquivo protegido, substituindo a
  dependência de `NVIDIA_API_KEY` no ambiente. A configuração anterior ficou em
  `/home/ubuntu/.agent-office-3d/backups/` com acesso restrito.
- O chat usa metadados da atividade e seu próprio histórico. Não acessa a
  conversa original do terminal nem executa ferramentas. A interface explica
  esse limite em português e inglês.
- Hooks novos são carregados nas novas sessões do OpenCode. A sessão que já
  estava aberta antes da instalação não foi encerrada.

## Validação

- `npm run check`: lint, TypeScript, 388 testes aprovados, 2 ignorados e builds
  do aplicativo, servidor e GitHub Pages.
- Build e testes também executados em estágio Docker isolado no EC2.
- Plugin testado para sessões, subagentes, ferramentas, modelo e privacidade;
  mensagens, argumentos, resultados e chaves não entram no monitor.
- Sessão OpenCode real, com ferramentas negadas, respondeu `NVIDIA_OFFICE_OK`.
- O monitor registrou provedor `opencode`, modelo NVIDIA e `simulated: false`.
- Chat real respondeu `NVIDIA_CHAT_OK` pelo endpoint do novo serviço.
- Site público verificado no Chrome: raiz abre `#/office`, WebSocket conectado,
  uma sessão real do OpenCode presente e nenhuma exceção JavaScript.
- Autenticação externa: 401 sem login, 403 com Origin de outro domínio e 200
  pelo domínio autorizado. O endpoint de ingestão é bloqueado externamente.
- Container anterior parado após a troca; novo container saudável. Credenciais
  do site preservadas.
- Estado do monitor fica em memória conforme o projeto original; reiniciar
  limpa a visualização até novos eventos, sem apagar sessões do OpenCode.

## Preservação e retorno

A instalação anterior, suas notas e tarefas permanecem em `/opt/agents-office`
e nos volumes Docker `agents-office_office_data` e `agents-office_office_brain`.
Ela não foi misturada ao novo monitor, cujo formato e finalidade são diferentes.

Backups privados no EC2:

- `/opt/agent-office-3d/backups/agents-office-before-replacement.tar.gz`
- `/opt/agent-office-3d/backups/nginx-before-replacement.conf`

Para retornar à versão anterior, inicie seu Compose, restaure o proxy anterior,
execute `nginx -t` e recarregue o Nginx. Depois pare apenas o container novo.
Não remova os volumes antigos. Veja [uso e detalhes técnicos](../docs/nvidia-opencode.md).
