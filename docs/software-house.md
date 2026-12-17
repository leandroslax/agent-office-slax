# AI Software House — diagnóstico e plano técnico

> **Documento histórico de diagnóstico/plano.** O estado corrente está em [STATUS.md](STATUS.md); a arquitetura atual em [AGENT-ARCHITECTURE.md](AGENT-ARCHITECTURE.md); o catálogo dos 23 agentes em [AGENTES.md](AGENTES.md). Alguns números e decisões abaixo refletem o momento inicial.

## 1. Diagnóstico do ambiente existente

Estado observado em 2026-12-17 (horário da EC2):

- Repositório: `/opt/agent-office-3d`, branch `codex/web-opencode-chat`, commit `4ee3256` (`feat: centralize project planning and define specialist team roles`).
- Deploy de partida: `agent-office-3d:team-20261216`, apenas o serviço `office`; o OpenCode roda no host via `agent-office-runner.service`. A Central de projetos e a equipe de 6 papéis já estão publicadas.
- Runner: OpenCode `1.19.6`, config V1 em `/opt/agent-office-host/config/opencode/opencode.json`, API em `127.0.0.1:14522`, fila NVIDIA em `127.0.0.1:4097`.
- O runner ativo expõe apenas `build` e `plan`, além dos subagentes nativos `general` e `explore`.
- A fila NVIDIA é compartilhada e serializa a inferência; hoje o Workbench limita duas tarefas em andamento.
- Workbench: projetos em `/workspace/<nome>`, registros em `~/.agent-office-3d/workbench.json`; o monitor 3D acompanha sessões e subagentes, com animação de saída de agentes ociosos.
- O escritório 3D tem **10 mesas** (`DESK_COUNT = 10`), uma sala de reuniões e áreas sociais. **10 funcionários são presenciais** (as 10 mesas) e **13 trabalham em home office**, claramente marcados na interface. Não há salas por departamento.
  - Presenciais: Alex, Marina, Rafael, Sofia, Bruno, Lucas, Camila, Clara, Thiago e Felipe.
  - Home office: Victor, Gabriel, Eduardo, Pedro, Daniel, Helena, Isabela, Julia, Beatriz, André, Gustavo, Marcelo e Renata.
- A equipe de 6 papéis (`projetos`, `build`, `frontend`, `backend`, `qa`, `devops`), a Central de projetos e o instalador condicional estão commitados em `4ee3256`. Eles são preservados em paralelo à nova AI Software House.
- A linha de base anterior à implementação tinha 433 testes; o estado atual já foi validado com lint, TypeScript e a suíte completa.

### Limitação nativa confirmada

O OpenCode 1.19.6 delega apenas um nível. Em teste isolado em servidor temporário:

1. `testcoord` (primário) chamou `testlead` (subagente) com sucesso;
2. `testlead` não conseguiu chamar `testleaf` e respondeu `NESTED_TASK_UNAVAILABLE`.

O PR upstream de delegação aninhada foi encerrado sem merge. Portanto, a hierarquia
Alex → Marina → Rafael/Sofia/Bruno → especialistas, com filas, dependências,
timeout, retentativas, evidências e validação, **não pode depender apenas do tool
task nativo**. Será necessária uma extensão de orquestração no Agent Office.

### O que já existe e pode ser reutilizado

- Sessões OpenCode persistentes, API de sessão, prompt assíncrono, status, mensagens, permissões e abort.
- Agentes customizados por `opencode.json` (prompt, passos, permissões, modo) e subagentes nativos.
- Suporte a MCP local (stdio) no OpenCode 1.19.6 (`mcp.<nome>.type = local`).
- Monitor/engine 3D com estados reais, nomes, mesas e WebSocket.
- Workbench com histórico, streaming, permissões, aprovação total e chats por agente.
- Persistência em arquivos JSON no runtime montado no host e backup documentado.

## 2. Decisões de arquitetura

### 2.1 Camada "AI Software House" sobre as sessões OpenCode

Cada um dos 23 agentes terá sua própria sessão OpenCode persistente, criada com o
respectivo agente customizado. A sessão funciona como memória individual do agente.
O agente **Alex** é a sessão oficial de conversa com o CEO. As 22 sessões de trabalho
ficam ocultas no histórico comum, mas monitoradas pelo Agent Office.

Uma camada de orquestração no servidor gerencia:

- catálogo e hierarquia imutáveis dos 23 agentes;
- projeto, tarefa, dependência, fila, concorrência, timeout, tentativas e bloqueio;
- despacho de tarefas para as sessões;
- evidências, testes, validação pelo gestor e aprovação humana;
- decisões, artefatos, URLs, repositórios, containers e instruções operacionais;
- auditoria, eventos, consumo de tokens e logs;
- reconciliação após reinício do runner/containers.

O OpenCode continua sendo o executor real. O Agent Office não substitui o motor de
inferência, ferramentas ou permissões; ele coordena e registra a operação.

### 2.2 MCP de operações

Em vez de confiar em texto livre dos agentes para operar o quadro, será instalado um
servidor MCP local (`softwarehouse`) que expõe ferramentas estruturadas:

- leitura do estado operacional real;
- criação/atualização de projetos, tarefas, dependências, decisões e evidências;
- solicitação de aprovação humana e consulta de aprovações;
- registro de testes, artefatos, repositórios, containers, portas e URLs;
- consulta de consumo.

Cada agente informa seu identificador nas chamadas; a API valida existência,
hierarquia, estado e permissões. Os prompts instruem os agentes a nunca inventar
estado operacional e a consultar o MCP antes de responder. Alex, além disso, recebe
o resumo do estado nas respostas de ferramentas e não tem acesso de edição de código.

O MCP é uma ferramenta da empresa, não dos agentes legados: a permissão global
`softwarehouse_*` é `deny` e somente os 23 agentes customizados recebem `allow`.
Assim, `build`, `plan`, `projetos`, frontend/backend/qa/devops e sessões antigas
não veem nem pedem as ferramentas da Software House.

### 2.3 Fila própria, não delegação nativa aninhada

O despacho é feito pela orquestração, não pelo tool task:

- nenhum dos 23 agentes recebe permissão `task`; eles usam o MCP;
- um gestor cria tarefas para seus subordinados diretos;
- um especialista não cria tarefas para terceiros;
- a orquestração aciona a sessão do responsável quando há tarefa pronta;
- dependências, aprovação, concorrência e timeout são verificados no servidor.

Isso resolve a limitação nativa e torna o estado auditável.

Depois de criar tarefas-filhas, o gestor deve encerrar o turno e não monitorar. Se
permanecer ocupado além do período de graça (45 s) com filhas abertas, o serviço
aborta o turno, marca a tarefa-mãe como `waiting` e libera a vaga de concorrência.
Quando as filhas terminam, a tarefa-mãe é reativada. Isso evita loop de
monitoramento e deadlock com o limite de duas tarefas.

### 2.4 Persistência

Arquivo `~/.agent-office-3d/software-house.json` (montado no container como
`/app/runtime/software-house.json`), com escrita atômica e validação. O histórico de
mensagens continua no banco do OpenCode. O registro do Workbench permanece em
`workbench.json`. Nenhum desses arquivos fica no repositório.

O estado sobrevive a reinícios do Agent Office. As sessões OpenCode sobrevivem a
reinícios do runner. A orquestração reidrata tarefas e sessões ao subir.

### 2.5 Interface

- **Software House** (nova dashboard): organograma, projetos, Kanban, agentes,
  atividades, erros/bloqueios, decisões, logs, aprovações, consumo, entregáveis e
  acesso ao chat com Alex.
- **Chat com Alex**: conversa persistente com o agente Alex, via Workbench,
  exclusiva do proprietário. As sessões dos 22 funcionários não aparecem no histórico
  comum.
- **Agent Office 3D**: mostra os 10 funcionários presenciais nas mesas originais, com
  nome, cargo, tarefa, estado, cor e departamento. Os 13 funcionários em **home
  office** não são desenhados no escritório; aparecem com badge “Home office” na
  sidebar, no topbar, no detalhe e no dashboard. Não há cenário/sala de home office.
  Os 23 têm sessões persistentes e continuam orquestrados normalmente.

## 3. Catálogo dos 23 agentes

Hierarquia:

| Nível | Agentes | Gestor |
|---|---|---|
| 1 | Alex — Diretor Executivo | CEO (proprietário) |
| 2 | Marina — Gerente de Projetos | Alex |
| 3 | Rafael — Tech Lead; Sofia — Coordenadora de Produto e Design; Bruno — Coordenador de Qualidade e Operações | Marina |
| 4 | Engenharia: Victor, Lucas, Gabriel, Eduardo, Pedro, Daniel, Helena | Rafael |
| 4 | Produto/Design: Camila, Isabela, Julia, Beatriz, Clara | Sofia |
| 4 | Qualidade/Operações: Thiago, Felipe, André, Gustavo, Marcelo, Renata | Bruno |

Departamentos visuais planejados:

1. Diretoria executiva: Alex.
2. Gerenciamento de projetos: Marina.
3. Engenharia de software: Rafael e os sete especialistas de engenharia.
4. Produto e design: Sofia e as cinco especialistas de produto/design.
5. Qualidade e segurança: Bruno, Thiago, André e Gustavo.
6. Infraestrutura e operações: Felipe, Marcelo e Renata.
7. Sala de reuniões: existente no mapa 3D, usada para alinhamentos.

O catálogo completo, com responsabilidades, competências, limites, instruções
individuais e prompts, fica em `shared/software-house.json` e é a fonte para a
configuração dos agentes OpenCode e para a dashboard. Um teste garante que os 23
identificadores existam, sejam únicos e respeitem a hierarquia.

## 4. Fluxo operacional

Fases canônicas:

`recebimento → requisitos → escopo → backlog → arquitetura → design → desenvolvimento → integração → revisão → testes → segurança → publicação → pós-publicação → documentação → entrega`

- O gerente seleciona apenas os especialistas necessários.
- Tarefas independentes podem ser executadas em paralelo (limite configurável).
- Tarefas de publicação exigem aprovação humana registrada antes do despacho.
- A conclusão de uma tarefa de especialista passa por `review`; nunca é `done` por
  declaração do próprio especialista.
- O gestor direto valida. Eficiência operacional: tarefas-filhas abertas mantêm a
  tarefa-mãe aguardando; quando todas terminam, o gestor é reacionado para revisar.
- O scheduler considera um agente ocupado apenas por tarefa `in_progress`; tarefas `waiting` (aprovação/dependência) ou em `review` não bloqueiam outro trabalho pronto do mesmo especialista.
- Prevenção de loop na revisão: se o revisor estiver ocupado com uma revisão vencida e não tiver tarefa própria `in_progress`, o serviço interrompe o turno após o período de graça e reenvia o aviso de revisão.

## 5. Governança e segurança

- Permissões OpenCode por agente: leitura liberada; escrita apenas para papéis
  técnicos; shell com aprovação; nenhum `task` nativo nos 23 agentes.
- Acesso a diretórios externos negado para os agentes da Software House.
- Nenhum segredo é exibido nem registrado; o log de auditoria passa por limpeza.
- Publicação, ações destrutivas e alteração de ambientes externos exigem:
  aprovação no quadro + permissão OpenCode quando aplicável.
- Toda alteração de tarefa, aprovação, decisão e evidência gera evento de auditoria.
- As permissões do OpenCode das sessões ocultas dos 23 aparecem no cartão de aprovação do proprietário (Allow/Deny); o chat continua oculto e não é oferecido full access. O estado real `waiting` é preservado no 3D enquanto a permissão está pendente. A consulta de aprovações sempre inclui as sessões dos 23 (com cache por projeto), mesmo quando o estado da tarefa é `testing`/`working`.
- O proprietário pode interromper tarefas (abortar a sessão) e pausar o despacho.
- O botão **Perguntar ao Alex** fica no topo do Agent Office e também aparece no aviso de qualquer worker e enquanto um agente está executando; ele abre o canal oficial do proprietário para consultar status ou pedir mudanças. O chat direto dos 22 funcionários continua desativado por desenho; Alex consulta o quadro real e delega via tarefas. Evidência: `docs/evidence/ask-alex-owner-channel.png`.
- Acesso à dashboard continua protegido pelo Basic Auth do Nginx; mutações exigem
  token de execução e origem permitida.

## 6. Fases

### Fase 1 — Fundação operacional (em implementação)

- Catálogo dos 23 agentes + prompts e configuração OpenCode.
- Store persistente, API e servidor MCP de operações.
- Sessões individuais dos 23 agentes no runner.
- Orquestração de tarefas, dependências, timeout, retentativas, evidências e aprovação.
- Chat oficial com Alex.
- Dashboard operacional completa.
- Testes unitários/integração e validação com projeto web simples.

### Fase 2 — Presença 3D e home office (implementada)

- Escritório original de 10 mesas: **1 coordenador + 2 analistas sempre presentes** (configuráveis) e **20 em home office por padrão**. Os não gestores decidem via `softwarehouse_set_workplace`; até 5 especialistas podem ocupar as vagas extras.
- Nomes reais, cargo, tarefa atual, departamento, cor e states operacionais no 3D.
- Home office explícito na sidebar, topbar, detalhe e dashboard; os 13 não aparecem
  no piso. Sem cenário de home office e sem salas departamentais.
- 23 sessões persistentes; funcionários não são removidos por ociosidade.
- Testes de navegação, layout, engine, crowd e roster; inspeção visual.

### Fase 3 — Operação contínua

- Worktrees/isolamentos por tarefa quando viável.
- Métricas por modelo, limite de consumo e alertas.
- Revisão independente (Gustavo) automatizada via tarefas obrigatórias.
- Refinamento contínuo de prompts a partir de falhas reais.

## 7. Limitações e riscos conhecidos

- OpenCode não tem hierarquia nativa aninhada; isso é compensado pela orquestração.
- As sessões dos 23 agentes compartilham um diretório de trabalho. A coordenação por
  arquivos precisa evitar edições concorrentes; worktrees são uma evolução futura.
- O custo em USD da NVIDIA pode não vir preenchido; tokens serão registrados quando
  a API fornecê-los.
- Os home office aparecem em um painel explícito no 3D (nome, estado, tarefa) e o painel/sidebar/dashboard mostram todos os 23 em qualquer filtro de projeto.
- Nenhum projeto será declarado concluído sem evidências, testes e validação do
  gestor (e do proprietário quando a fase exigir aprovação).
