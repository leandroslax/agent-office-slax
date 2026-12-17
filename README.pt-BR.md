<div align="center">

<img src="public/favicon.svg" alt="Logo do Agent Office 3D" width="88" height="88" />

# Agent Office 3D

**Your AI agents. Your virtual office.**

Veja seus agentes de IA de programação trabalhando como personagens em um escritório 3D, em tempo
real — movidos por eventos reais de hooks do Claude Code, inteiramente na sua máquina.

[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-77DD77.svg)](LICENSE)
[![Node >= 20.19](https://img.shields.io/badge/node-%3E%3D20.19-77DD77?logo=node.js&logoColor=white)](https://nodejs.org/)
[![CI](https://github.com/leandroslax/agent-office-slax/actions/workflows/ci.yml/badge.svg)](https://github.com/leandroslax/agent-office-slax/actions/workflows/ci.yml)
[![Demo ao vivo](https://img.shields.io/badge/demo-GitHub%20Pages-77DD77)](https://vitormenoli.github.io/agent-office-3d/)
[![PRs bem-vindos](https://img.shields.io/badge/PRs-bem--vindos-77DD77.svg)](CONTRIBUTING.md)
[![Fork: AI Software House](https://img.shields.io/badge/fork-AI%20Software%20House-f6c177.svg)](https://github.com/leandroslax/agent-office-slax)

[English](README.md) · **Português (BR)**

**Este fork:** [leandroslax/agent-office-slax](https://github.com/leandroslax/agent-office-slax) · [AI Software House](#ai-software-house-fork) · [Deploy do fork](https://office.slax.com.br)

[Demo do upstream](https://vitormenoli.github.io/agent-office-3d/) ·
[Deploy do fork](https://office.slax.com.br) ·
[Início rápido](#início-rápido) ·
[Integração com Claude Code](docs/claude-code-integration.md) ·
[Solução de problemas](docs/troubleshooting.md)

</div>

---

> **Fork da AI Software House.** Este fork adiciona uma empresa virtual de 23 agentes sobre o mesmo escritório 3D: orquestração OpenCode/NVIDIA, aprovação e auditoria, home office, separação de projetos, deploy automático e motivos reais de espera. O escritório original de Claude Code, os hooks, a primeira pessoa e a demo continuam intactos. Veja [AI Software House](#ai-software-house-fork), o [catálogo dos 23 agentes](docs/AGENTES.md), o [estado atual](docs/STATUS.md) e o [relatório técnico](docs/software-house-report.md).

![O escritório do Agent Office 3D no modo demonstração com vários agentes do Claude Code e um subagente](docs/screenshots/office.png)

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/agent-panel.png" alt="Painel de detalhes do agente com estado, ferramenta atual e atividade recente" /></td>
    <td width="50%"><img src="docs/screenshots/landing.png" alt="Página inicial do Agent Office 3D" /></td>
  </tr>
</table>

<p align="center"><img src="docs/screenshots/live-claude-code.jpg" alt="Live mode with a real Claude Code session and three subagents" /><br /><sub><b>Modo ao vivo, dados reais:</b> uma sessão real do Claude Code 2.1.336 (agente principal + 3 subagentes <code>Explore</code> em paralelo) capturada durante os testes.</sub></p>

## AI Software House (fork)

<p align="center"><img src="deploy/team-live.png" alt="Dashboard da AI Software House com a empresa de 23 agentes, projetos, tarefas e aprovações" /><br /><sub><b>AI Software House:</b> a empresa de 23 agentes, o quadro de tarefas, aprovações e o dashboard operacional rodando no escritório 3D.</sub></p>

Este fork transforma o escritório em uma **empresa virtual de software**. O escritório original de Claude Code continua disponível; a AI Software House é uma camada adicional com elenco, quadro de tarefas, aprovações, dashboard e runtime OpenCode/NVIDIA próprios. A **Central de projetos** e sua equipe de 6 papéis foram preservadas como hub separado de planejamento.

### Empresa e papéis

- **23 agentes nomeados em 6 departamentos:** Diretoria executiva (Alex), Gerenciamento de projetos (Marina), Produto e design (Sofia), Engenharia de software (Rafael), Qualidade e segurança (Bruno) e Infraestrutura e operações.
- **Hierarquia:** Alex → Marina → Rafael/Sofia/Bruno → especialistas. Cada agente tem papel, limites, instruções e gestor direto fixos.
- **Alex** é o único canal do proprietário (`Perguntar ao Alex`); as outras 22 sessões de trabalho ficam ocultas no histórico comum, mas são monitoradas no escritório. Todo agente tem uma sessão OpenCode persistente.
- Papéis técnicos podem editar código; produto, design, documentação e qualidade não editam código de produção. O gestor direto valida; especialistas não marcam o próprio trabalho como concluído.
- Veja o [catálogo dos 23 agentes](docs/AGENTES.md) (papel, gestor, equipe, responsabilidades, competências, limites e fases), o [estado atual](docs/STATUS.md), a [arquitetura](docs/AGENT-ARCHITECTURE.md), [docs/team.md](docs/team.md), [docs/software-house.md](docs/software-house.md) e o [relatório](docs/software-house-report.md).

### Escritório, home office e 3D

- **Equipe mínima permanente:** 1 coordenador + 2 analistas configuráveis (padrão Marina, Camila e Isabela) ficam sempre no escritório, inclusive ociosos e sem projetos. Os outros 20 começam em **home office** e podem escolher o escritório com `softwarehouse_set_workplace`; o escritório tem 10 mesas. Membros indisponíveis são substituídos automaticamente dentro dos mesmos pools elegíveis.
- **Localização e estado são independentes:** o 3D representa o escritório físico e **não é filtrado por status, localização, projeto ou seleção**. A equipe mínima fica sempre visível, mesmo ociosa/bloqueada; home office trabalha normalmente sem se mover. Os filtros continuam valendo para listas, indicadores e Home Office e nunca mudam localização ou estado.
- O painel **Home Office** lista os 20. O **filtro de localização** combina com o **filtro de status**; o filtro `Todos` não traz os 20 de home office para o 3D.
- **Indicadores clicáveis no painel esquerdo:** Total, Trabalhando, Ociosos, Aguardando, Bloqueados, Disponíveis, No escritório e Home office, com dados reais do WebSocket. Cada indicador expande nome, cargo, departamento, localização, estado, projeto, tarefa, tempo no estado e motivo da espera/bloqueio; clicar no nome abre o painel individual. A barra lateral mostra os nomes/cargos da equipe mínima no escritório e explica que os agentes originais do Claude Code podem descansar/sair quando ociosos.
- **Relações de espera reais (`.25`):** para cada agente parado/aguardando, o sistema expõe **quais tarefas de quais agentes ele espera** (filhas, dependências, aprovação ou revisão) e, no outro agente, **quem aguarda a tarefa dele** e qual é a tarefa em andamento. O rótulo no 3D passa a mostrar o agente aguardado (ex.: “Aguardando Sofia”); clicar no rótulo abre o detalhe (o chat fica no botão **Conversar**). A lista do indicador e os painéis **Aguardando por** / **Aguardada por** mostram o título, status e o outro agente com link para abrir seu painel. Ex.: Marina aguarda a tarefa de design de Sofia, que aguarda os SVGs de Beatriz; Beatriz vê sua tarefa em andamento e que Sofia a aguarda.
- A empresa de **23 agentes é sempre contada** nas listas/indicadores, independente do projeto exibido; os agentes originais do Claude Code do projeto atual entram na contagem quando existem. No projeto `Central de projetos` com 3 originais, o total é 26 = 23 + 3; na visão Software House, 23. Os agentes originais só aparecem no 3D quando estão ativos (comportamento original) e podem descansar/sair quando ociosos; a equipe mínima da AI Software House permanece. A meta `Central de projetos` fica fora de `Todos`; `Central de projetos` e `Software House` continuam ocultas da lista de projetos criados.
- O botão **Avisos** no topo reúne os avisos de acesso total, com contador; os cartões de permissão pendente continuam na tela porque exigem decisão imediata.

### Fluxo, aprovações e auditoria

- Quadro de tarefas com hierarquia, dependências, limite de concorrência, timeout por tarefa, retentativas, prevenção de loop, subtarefas e escalonamento de revisão.
- Toda entrega exige **evidências**: arquivos, comandos, testes, URLs ou artefatos. Testes são registrados com `softwarehouse_record_test`; artefatos com `softwarehouse_record_artifact`.
- Tarefas de publicação/deploy exigem aprovação. Este fork adiciona a **autorização permanente de deploy do proprietário** (`autoDeploy`, ligada por padrão): a aprovação é registrada automaticamente com o proprietário como decisor e uma nota de auditoria, e a equipe segue até o deploy após os testes. Pode ser desligada em **Software House → Configurações**.
- O único diretório externo permitido para deploy é o alvo de publicação registrado no projeto (`repo`/`url`); os demais continuam bloqueados.
- **O motivo de espera é real:** o rótulo genérico `software-house.permission` foi substituído por tarefa bloqueada, tarefas-filhas, aprovação pendente/rejeitada, dependências, revisão ou erro do provedor. O motivo aparece no detalhe, na sidebar e no Home Office.
- O handoff de revisão não aborta mais um turno de revisão ativo (`.21`); o revisor do topo (Alex) continua recebendo a validação após o limite de três avisos, evitando que a revisão fique parada.
- **Permissões, autonomia e decisões do proprietário:** o cartão de permissão oferece Permitir uma vez, Permitir sempre esta operação, Permitir todas as operações autorizadas deste projeto, Permitir todas as operações autorizadas da Software House, Permitir tudo (acesso total) e Negar. As autorizações persistentes ficam em `permissions.json` no host e podem ser revogadas no dashboard. Desde a `.57`, o **Modo Autônomo está ativo** e os 23 agentes da Software House têm acesso total: permissões técnicas (incluindo `sudo`, `/etc/nginx`, vhost, DNS, SSL e deploy) são autoaprovadas e perguntas técnicas são auto-respondidas. Decisões de negócio irreversíveis continuam com o proprietário; o proprietário pode revogar o acesso. Veja [STATUS](docs/STATUS.md) e [arquitetura](docs/AGENT-ARCHITECTURE.md).
- **Recuperação operacional:** backoff exponencial (30s → 60s → 120s…, teto de 10 min), checkpoint por tarefa, retomada na mesma sessão persistente, recuperação de tarefas interrompidas após restart, prevenção de tarefas duplicadas, prioridade por urgência/caminho crítico, concorrência adaptativa (reduz quando há falhas recentes do provedor), redistribuição para par disponível e tratamento de falhas NVIDIA/OpenCode.
- **Escalonamento de bloqueios (`.26`):** quando uma tarefa-filha fica bloqueada (ex.: timeout após esgotar tentativas), o sistema aciona o gestor direto com a tarefa, o motivo e as opções (reabrir com checkpoint, dividir, cancelar/recriar ou redistribuir), em vez de deixar toda a cadeia parada. O proprietário pode ajustar **Tentativas** e **Tempo limite** em Software House → Recursos; tarefas muito grandes devem ser divididas.
- **Autonomia permanente dos agentes (`.57`):** com Acesso total, os 23 agentes da Software House têm permissões técnicas (inclusive sensíveis de deploy/infra) autoaprovadas e perguntas técnicas respondidas automaticamente; o prompt-base também deixa de pedir permissão. Decisões de negócio irreversíveis continuam registradas.
- **Decisão também no chat do agente (`.56`):** o chat de agentes da Software House agora mostra o card de decisão para responder pergunta/permissão; responder via card resolve a pendência e limpa Avisos/balão. Mensagem comum no chat não responde à ferramenta `question`.
- **Decisão no painel do agente (`.55`):** ao clicar no bonequinho, o painel lateral mostra a decisão pendente — permissão do OpenCode, pergunta com opções e decisão do proprietário, com botões para agir ali mesmo.
- **Sequência deploy → pós-deploy (`.54`):** a validação pós-publicação só é roteada depois do deploy concluído; a guarda de deploy não confunde mais a Renata (pós-deploy) com o caminho do Felipe (deploy); recupera o deploy quando a pós-deploy foi acionada antes.
- **Especialista por fase (`.53`):** líder recebe a tarefa e o especialista dono da fase vira filho automaticamente (QA→Thiago, deploy→Felipe, postdeploy→Renata, design→Julia, docs→Clara etc.), com o líder como revisor; corrigido o bug de “aprovação já decidida” ao criar filha de deploy autoaprovado; bloqueios de DNS/vhost/SSL viram decisão nos Avisos + balão.
- **URL inferida e duplicatas de deploy (`.52`):** a guarda infere a URL do título/briefing quando o projeto foi criado sem `url`, atua mesmo sem o campo e cancela tentativas duplicadas quando já existe um caminho DevOps ativo.
- **Deploy roteado ao DevOps (`.51`):** tarefa de deploy atribuída a um líder gera automaticamente a filha para o Felipe (DevOps), com o líder como revisor; tentativas duplicadas são canceladas. Corrige a Marina aguardando dois deploys do Bruno com o Felipe disponível.
- **Tarefas de projetos arquivados ocultas (`.50`):** o quadro de Tarefas ignora tarefas de projetos arquivados; há um checkbox “Mostrar tarefas de projetos arquivados”. Antes, arquivar escondia o projeto em Recursos, mas as tarefas continuavam no quadro.
- **Liderança no escritório (`.49`):** enquanto houver projeto ativo/pausado — ou um gestor trabalhando na solicitação, como o Alex lendo o pedido — Alex e todos os líderes (Marina, Rafael, Sofia, Bruno) ficam no escritório, respeitando as 10 mesas.
- **Estado ao vivo no escritório (`.48`):** a tela principal também mostra “Trabalhando” quando a sessão OpenCode está ocupada, mesmo sem tarefa no quadro (ex.: Alex lendo o pedido do proprietário); evita “Disponível na tela / Trabalhando no chat”.
- **Instalador seguro com sudo (`.47`):** o instalador de prompts/MCP agora recusa rodar sem root em vez de entrar em ciclo de manutenção; evita o aviso “OpenCode está sendo atualizado” preso.
- **Arquivar projeto da Software House (`.46`):** botão “Arquivar projeto” em projetos concluídos; o projeto sai da lista, mas a entrega e o site permanecem. Projetos da Software House não são projetos do OpenCode/Central.
- **Arquitetura web e alertas (`.45`):** playbook web no prompt-base; guarda que cria deploy automaticamente e registra a entrega final após build verificado; alertas de permissão/pergunta/decisão nos Avisos e no balão do agente.
- **Publicação verificada (`.44`):** `published` agora exige que a URL sirva os mesmos assets do `dist` local; HTTP 200 do site antigo não conta. O prompt exige copiar o build e conferir o asset publicado.
- **Card de projeto concluído (`.43`):** quando não há tarefas abertas, o quadro mostra “Projeto concluído — nenhuma tarefa pendente” com contagem de concluídas/encerradas; a entrega aborta também sessões em espera para não deixar agente “Aguardando” residual.
- **Entrega pelo proprietário e QA proporcional (`.42`):** botão “Concluir entrega” encerra o projeto, cancela tarefas abertas, verifica a URL e registra o QA como pendência; a instrução de QA agora é proporcional (build/assets/URL/critérios, sem Playwright/screenshots/acessibilidade além do pedido).
- **Progresso real (`.41`):** o agente informa 0–100 via `update_task` (progress); sem informe, folhas usam estimativa de estado: execução 50%, revisão 90%, concluída 100%. O QA em execução deixou de ficar em 0%.
- **Progresso no card (`.40`):** cada tarefa mostra uma barra e percentual; tarefas-mãe usam filhas concluídas (ex.: 1/4 → 25%) e folhas usam 100% concluída / 0% em andamento.
- **Ampliar tentativas (`.39`):** o seletor de Tentativas vai de 1 a 10; ao retomar uma tarefa bloqueada, o limite vira o maior entre o da tarefa, tentativa+1 e o configurado (antes só dava +1).
- **Retomar tarefa bloqueada (`.38`):** o proprietário pode retomar uma tarefa bloqueada em Software House → Tarefas; ela ganha uma tentativa extra, sai do bloqueio e o gestor/mãe é destravado. A UI antes só oferecia interromper.
- **Decisão do proprietário aplicada à revisão (`.37`):** aprovar “Validar entrega revisada” agora conclui a tarefa de revisão (e rejeitar devolve ao responsável); o revisor do projeto, como o Alex, entra no time do escritório.
- **Chat do proprietário com o gestor (`.36`):** o orquestrador não aborta mais a sessão de revisão do gestor quando a revisão está pausada aguardando decisão do proprietário; as respostas do Alex no chat deixam de virar “Aborted”.
- **Time por projeto no escritório (`.35`):** cada projeto ativo traz para o escritório seu coordenador/gestor, pelo menos 2 analistas e os agentes com tarefas abertas; o piso global (1 coordenador + 2 analistas) permanece. O total varia de 3 a 10 pessoas conforme o trabalho, com o restante em home office.
- **Contexto real no detalhe (`.34`):** o painel do agente agora mostra o trabalho atual ou a revisão em andamento com projeto, caminho, responsável/revisor, fase, filhas, evidências e resumo; a mensagem legada que citava “agentes originais do Claude Code” foi removida. A equipe da Software House usa OpenCode/NVIDIA.
- **Auditoria de estabilidade (`.33`):** watchdogs para sessões ocupadas sem tarefa ativa (aborta turno preso e destrava tarefas `ready`, sem interromper espera de permissão do proprietário), limite de revisão no topo (Alex) com decisão do proprietário em **Avisos** e Aprovações, além das proteções anteriores de loop, timeout, permissões e dependências.
- **Loop de revisão do gestor (`.32`):** quando as tarefas-filhas terminam, o gestor é reativado para revisar/concluir, mas no máximo 3 ciclos. Depois disso a tarefa-mãe vai para revisão do gestor seguinte (ex.: Marina → Alex), em vez de ser reenviada indefinidamente até estourar o timeout. Tarefas já bloqueadas com todas as filhas concluídas são recuperadas automaticamente para essa revisão.
- **Sala com TV/PS5 (`.31`):** uma TV com console PS5 foi colocada em frente ao sofá; os dois assentos do sofá viraram pontos de jogo (`console`). Agentes **disponíveis/ociosos** podem escolher jogar, como já fazem com o pingue-pongue e o fliper, e seguram um controle; o móvel entra na colisão/navegação. A tela fica voltada para o sofá (a câmera padrão vê a parte de trás; gire a câmera para ver o jogo).
- **Avisos com permissões pendentes (`.30`):** o botão **Avisos** do topo soma e lista **qualquer solicitação de permissão pendente**, de qualquer sessão/agente; o menu traz agente, ferramenta, comandos, motivo de sensibilidade e ações Permitir uma vez/Negar, além dos avisos de acesso total. As opções completas de “sempre” por escopo continuam no cartão de permissão.
- **Permissões locais e visibilidade (`.29`):** `curl`/`wget` para `localhost`, `127.0.0.1` ou `[::1]` não são tratados como requisição externa e não param o agente. Permissões sensíveis realmente pendentes de sessões com acesso total passam a aparecer na lista de aprovações (antes eram escondidas), com o motivo e as opções de decisão.
- **Retry aprovado destrava a mãe (`.28`):** se um gestor refizer o trabalho numa tarefa de retry aprovada/concluída, a tarefa original bloqueada é cancelada automaticamente como substituída, em vez de continuar segurando a tarefa-mãe. O sistema registra o evento e mantém o histórico.
- **Rótulos antigos (`.27`):** tarefas que já estavam no estado com “Gestor aguardando as tarefas-filhas.”/“Aguardando tarefas-filhas.” passam a mostrar o motivo real (agente e tarefa), sem esconder a relação.
- **Clique e motivo (`.26`):** clicar no personagem ou no rótulo do agente abre o **detalhe** (o chat fica no botão Conversar). O painel de chat do funcionário mostra a **Situação** e as tarefas aguardadas, com **Ver detalhes do agente**. O indicador **Trabalhando** agora inclui planejamento, revisão, testes e reunião (coerente com o “3 ativos” do topo).
- **Monitoramento real:** fila de inferência, tarefas em execução/aguardando, tempo médio, retries, falhas do provedor, sessões interrompidas, motivos de bloqueio, última atividade e tokens por agente e por projeto aparecem no dashboard.
- **Entrega automática:** ao concluir um projeto, o sistema registra resumo, agentes participantes, diretório absoluto, repositório, URL, portas, containers, testes, status verificado do deploy e pendências. O resumo fica no painel do projeto e no snapshot do Alex; o projeto só pode ser concluído quando todas as tarefas estão done/cancelled, nunca apenas porque as sessões terminaram.
- Eventos de auditoria, decisões, aprovações e consumo de tokens aparecem no dashboard **Software House**. Tokens, credenciais e estado operacional ficam somente no host, fora do git.

### OpenCode e NVIDIA

- A AI Software House usa o **runner OpenCode do host** (`agent-office-runner.service`) com 23 agentes customizados e um **MCP `softwarehouse` de 15 ferramentas** (incluindo `update_task.checkpoint`).
- A delegação nativa via `task` está desativada porque o OpenCode 1.19.6 não suporta delegação aninhada; a camada de orquestração atribui e despacha as tarefas.
- A inferência usa o modelo **NVIDIA** configurado (fila compartilhada). A configuração do runner é gerada por `npm run software-house:config`; o instalador seguro `scripts/apply-team-when-idle.py` aplica quando o trabalho anterior estiver ocioso.
- O deploy do fork é [office.slax.com.br](https://office.slax.com.br) (atrás de Basic Auth). O [deploy/DEPLOYMENT.md](deploy/DEPLOYMENT.md) documenta a EC2, imagens e rollback.

### Projetos e exemplos

Projetos trabalhados neste fork incluem **Service Desk SLAX**, **Site Legal**, **Aurora Coffee** e **Arkanoid de Teste** (`test.slax.com.br`). O estado operacional fica no host e não é commitado. A AI Software House cria e acompanha os projetos dela via Alex; o Workbench/Central acompanha os projetos criados pelo usuário. Nenhuma lista inclui as metas internas da outra.

### Estado atual

- Release: `agent-office-3d:software-house-20261217.57`.
- `npm run check`: **524 testes aprovados, 2 ignorados** na linha de base `.57`, incluindo testes de orquestração, permissões/Modo Autônomo, recuperação/backoff/checkpoint, equipe mínima, filtros de localização/estado, indicadores clicáveis, entrega e autorização de deploy.
- Limitações conhecidas: a AI Software House precisa do runner OpenCode/NVIDIA e do estado no host; não é uma demo estática de navegador. O deploy automático pode ser desligado pelo proprietário; o alvo de publicação precisa ser registrado por projeto. O fork é público em [leandroslax/agent-office-slax](https://github.com/leandroslax/agent-office-slax).

## Novidades da v0.2

- **Entre no escritório.** Aperte **F** (ou *Entrar no escritório*) e você vira um personagem
  (com o rótulo **VOCÊ**): ande com **WASD**, olhe com o mouse, corra com **Shift**. Paredes, mesas
  e móveis bloqueiam a passagem.
- **Ver como o agente.** Perto de um agente, aperte **V**: a câmera vai para os olhos dele e o
  monitor mostra o que ele está fazendo agora — tarefa, ferramenta, nome do arquivo (só com
  `shareFileNames`) e o log de atividade. **V** de novo volta para você.
- **Converse com um agente** *(opcional)*. Perto de um agente, aperte **E**: pergunte o que ele
  está fazendo e a resposta aparece digitando num balão sobre a cabeça dele e no painel de
  conversa; o agente vira o rosto para você. Quem responde é uma **cópia somente leitura da sessão
  do Claude Code do agente, com a mesma memória** — nada do que você diz chega ao agente no
  terminal. Desligado por padrão, veja [docs/agent-chat.md](docs/agent-chat.md).
- **Placa "Próximas versões"** na parede do escritório: suporte a Codex e Antigravity, outros
  agentes, mais mapas (escritório futurista, casa, nave espacial) e andares/salas por projeto.
  Veja o [ROADMAP.md](ROADMAP.md).

Toda troca entre a visão geral, a primeira pessoa e os olhos do agente é uma transição suave de 0,5 s.

> A documentação original em `docs/` está em inglês. Os documentos mais recentes da AI Software House
> estão em português (`docs/software-house*.md`). Este README resume o essencial em português.

## Por quê

O terminal funciona bem para um agente. Quando você roda várias sessões do Claude Code, cada uma
criando subagentes, fica difícil saber quem está trabalhando, quem terminou e — principalmente —
quem está **esperando por você**. O Agent Office 3D transforma cada sessão e subagente em um
personagem num escritório isométrico, para você entender tudo num relance.

- **O escritório original é gratuito e de código aberto** (MIT) e **não consome tokens de IA** — só lê eventos de hooks (a conversa com agentes, opcional e desligada por padrão, é a única exceção). A **AI Software House** opcional deste fork usa o modelo OpenCode/NVIDIA e, portanto, consome tokens; veja [AI Software House](#ai-software-house-fork).
- **Local-first.** Sem telemetria, sem nuvem, sem conta. Nada sai da sua máquina.
- **Nunca deixa o Claude Code mais lento.** Os hooks são assíncronos, sempre saem com código `0` e
  não imprimem nada.

## Recursos

- **Tempo real a partir de hooks reais** — sessões, prompts, ferramentas, pedidos de permissão,
  notificações, subagentes e falhas, transmitidos por um WebSocket local.
- **Um personagem por agente e subagente** — cada sessão ganha uma mesa e uma cor; subagentes
  entram ligados ao agente principal, com o título da tarefa, e saem quando terminam.
- **Estados honestos** — disponível, trabalhando, aguardando, finalizado, erro, desconectado,
  desconhecido. Erros só vêm de eventos reais de falha; silêncio vira "desconhecido", nunca "erro".
- **Várias sessões e projetos** — filtre por projeto ou sessão e veja quem precisa de atenção.
- **Controles de câmera** — girar, aproximar, mover, focar um personagem e segui-lo.
- **Primeira pessoa** — ande entre os seus agentes, veja pelos olhos deles o monitor ao vivo e
  (opcional) converse com uma cópia somente leitura deles.
- **Modo demonstração** — um simulador que roda só no navegador, sempre identificado como
  **"MODO DEMONSTRAÇÃO — DADOS SIMULADOS"**. O site hospedado roda apenas o modo demonstração.
- **Inglês e português (BR)** em toda a interface.
- **Núcleo independente de provedor** — adaptadores para Codex, OpenCode, Gemini CLI e OpenClaw
  estão no roadmap.

## Início rápido

Requisitos: **Node.js >= 20.19**, **Git** e **Claude Code >= 2.1** para o modo ao vivo (o modo
demonstração só precisa de um navegador com WebGL). Rodar os testes (`npm test`, `npm run check`)
exige **Node.js 22.22.2+ ou 24.15+**.

```bash
# este fork é público
# upstream: https://github.com/vitormenoli/agent-office-3d
git clone https://github.com/leandroslax/agent-office-slax.git agent-office-3d
cd agent-office-3d
npm install
npm run setup
npm start
```

Depois abra uma **nova** sessão do Claude Code em qualquer projeto (`claude`). Seu agente entra no
escritório.

> **Windows:** tudo funciona no PowerShell, Windows Terminal e Git Bash. Se o PowerShell disser
> `npm.ps1 cannot be loaded because running scripts is disabled`, use `npm.cmd` no lugar
> (`npm.cmd run setup`). Veja [docs/installation.md](docs/installation.md).

### Atualizando da v0.1

Pare o serviço (Ctrl+C) e, dentro da pasta `agent-office-3d`:

```bash
git pull
npm install
npm start -- --rebuild
```

O `--rebuild` garante que a versão nova seja compilada. Seus hooks e o `config.json` continuam como
estão.

### O que o `npm run setup` faz

1. Verifica a versão do Node.js (>= 20.19).
2. Compila o app e o serviço local.
3. Cria `~/.agent-office-3d/config.json` com um **token local aleatório** (nunca impresso).
4. Detecta o Claude Code e **pergunta** onde instalar os hooks:
   - **Todos os projetos** — suas configurações de usuário, `~/.claude/settings.json`
   - **Um projeto** — `<projeto>/.claude/settings.local.json` (configurações pessoais, normalmente
     ignoradas pelo git; o instalador não edita o `.gitignore`, então confira o `git status` se o
     arquivo for novo)
   - **Pular** — instale depois com `npm run hooks:install`, ou use apenas o modo demonstração
5. Faz **backup** do arquivo em `~/.agent-office-3d/backups/` antes de qualquer mudança e só
   adiciona entradas marcadas com `--agent-office-3d`. Suas outras configurações e hooks mantêm
   valores e ordem (o arquivo é regravado como JSON com 2 espaços, então espaçamentos
   personalizados são normalizados).

Sem interação: `npm run setup -- --yes --scope project --project ../meu-app`.

## Uso

| Comando | O que faz |
| --- | --- |
| `npm start` | Inicia o serviço local em `http://127.0.0.1:4317` (somente loopback) e abre `#/office` |
| `npm run dev` | Desenvolvimento: serviço com reinício automático + Vite com hot reload em `http://127.0.0.1:5173` |
| `npm run hooks:status` | Onde os hooks estão instalados, caminho da config, se o serviço responde |
| `npm run hooks:install` | Instala os hooks (`--scope user\|project`, `--project <pasta>`, `--yes`, `--dry-run`) |
| `npm run hooks:uninstall` | Remove apenas os hooks do Agent Office, com backups |
| `npm run uninstall` | Remove tudo o que o Agent Office instalou (`--purge-data` apaga também `~/.agent-office-3d`) |
| `npm run simulate` | Envia eventos claramente **simulados** para um serviço em execução |
| `npm test` · `npm run lint` · `npm run typecheck` | Verificações de qualidade |
| `npm run build` · `npm run build:pages` | Build local (`dist/`) · build de demonstração para GitHub Pages (`dist-pages/`) |
| `npm run check` | Tudo acima, como o CI executa |

No escritório: arraste para girar, use a roda do mouse para aproximar, clique em um personagem para
ver detalhes e use a barra lateral para filtrar por projeto ou sessão. A barra superior alterna
entre os modos **ao vivo** e **demonstração** e guarda as configurações (qualidade, animações,
rótulos, idioma).

### Controles

| Tecla | Visão geral (isométrica) | Primeira pessoa |
| --- | --- | --- |
| **F** | Entrar no escritório (primeira pessoa) | Voltar para a visão geral |
| **W A S D** | — | Andar |
| **Mouse** | Arrastar para girar, roda para aproximar | Olhar em volta (clique no escritório para capturar o mouse) |
| **Setas** | Mover a câmera | Virar e olhar para cima/baixo |
| **Shift** | — | Correr |
| **V** | — | Perto de um agente: ver como o agente · de novo: voltar para você |
| **Q / E** | Girar a câmera | **E** perto de um agente: conversar (painel de conversa; **Esc** fecha) |
| **Esc** | Fechar painéis | Fechar a conversa · sair da primeira pessoa |
| **Shift + F** | Tela cheia | Tela cheia |
| **[** | Mostrar/ocultar a barra lateral | Mostrar/ocultar a barra lateral |

## Integração com Claude Code

O Agent Office registra um **hook de comando assíncrono** para cada evento do ciclo de vida
(14 eventos), que executa `~/.agent-office-3d/bin/claude-code-hook.mjs`. O hook mantém apenas campos
permitidos e os envia para `http://127.0.0.1:4317/api/events/claude-code` com o seu token local.

| Evento de hook | Estado |
| --- | --- |
| `SessionStart` | disponível — um personagem ocupa uma mesa |
| `UserPromptSubmit`, `PreToolUse`, `PostToolUse` | trabalhando (mostra a ferramenta) |
| `SubagentStart` | novo personagem ligado ao principal, trabalhando |
| `PermissionRequest`, `Notification` (permissão / pergunta) | aguardando — precisa de você |
| `Stop`, `SubagentStop` | finalizado → disponível (subagentes saem) |
| `PostToolUseFailure` | selo vermelho rápido de "ferramenta falhou" |
| `StopFailure` | erro (limite de uso, autenticação, cobrança, erro do servidor) |
| `SessionEnd` | desconectado |
| 5 min sem eventos enquanto trabalhava | desconhecido — nunca erro |

Detalhes completos (em inglês) em
**[docs/claude-code-integration.md](docs/claude-code-integration.md)**.

## Modo demonstração

Abra **[a demo hospedada](https://vitormenoli.github.io/agent-office-3d/)** ou, localmente,
`http://127.0.0.1:4317/#/office?demo=1`. O simulador roda inteiramente no navegador com o mesmo
motor de estados do serviço, e toda tela mostra **MODO DEMONSTRAÇÃO — DADOS SIMULADOS**. O build do
GitHub Pages não tem backend e nunca se conecta a nada.

## Privacidade e segurança

- **Nada sai da sua máquina.** Sem telemetria, sem analytics, sem requisições externas em tempo de
  execução (as fontes vêm no pacote e todos os modelos 3D são gerados por código).
- **Nunca enviado, nem localmente:** prompts, entradas das ferramentas (comandos, conteúdo de
  arquivos, edições, buscas, URLs), saídas, mensagens do assistente e de notificações, caminhos de
  transcrição e mensagens de erro brutas.
- **Enviado apenas para `127.0.0.1`:** nome do evento, id da sessão, caminho da pasta do projeto (a
  interface mostra só o nome da pasta), id/tipo do subagente, nome e id de uso da ferramenta,
  palavras de categoria (origem, motivo, tipo de notificação, modo de permissão), o indicador de
  interrupção, o nome do modelo, o título da sessão se o Claude Code fornecer um (até 80
  caracteres), o título da tarefa do subagente (até 100 caracteres) e uma categoria genérica de
  erro.
- **Conversa com agentes (opcional, desligada por padrão):** quando você liga, as mensagens que
  você digita no escritório vão para o Claude Code (e dele para a Anthropic, como qualquer prompt
  digitado no terminal). Quem responde é uma cópia descartável e somente leitura da sessão do
  agente. Nunca fica disponível com `--allow-remote`. Detalhes: [docs/agent-chat.md](docs/agent-chat.md).
- O serviço escuta em **127.0.0.1**, exige o **token aleatório** para receber eventos, valida
  **Host** e **Origin** em toda requisição (proteção contra DNS rebinding e requisições de outras
  páginas) e só aceita `ping` pelo WebSocket.

### AI Software House e o provedor de modelo

O escritório original movido a hooks continua local. A AI Software House opcional envia prompts, código e saída de ferramentas ao modelo OpenCode/NVIDIA configurado. Não coloque segredos nos projetos da AI Software House; tokens e estado operacional ficam somente no host (`~/.agent-office-3d`), fora do git.

Veja [docs/privacy.md](docs/privacy.md) e [SECURITY.md](SECURITY.md).

## Configuração

`~/.agent-office-3d/config.json` (o setup grava `version`, `host`, `port` e `token`; adicione
`shareFileNames` e `chat` você mesmo para ativar):

```json
{
  "version": 1,
  "host": "127.0.0.1",
  "port": 4317,
  "token": "<aleatório, gerado pelo npm run setup>",
  "shareFileNames": false,
  "chat": false
}
```

`chat: true` (opcional) permite conversar com os seus agentes do Claude Code pelo escritório
(aperte **E** perto de um). Veja em [docs/agent-chat.md](docs/agent-chat.md) exatamente o que roda
e quais são as travas de segurança.

`shareFileNames: true` (opcional) envia também o **nome** dos arquivos usados por `Read`, `Edit`,
`MultiEdit`, `Write` e `NotebookEdit` (ex.: `app.ts`, nunca a pasta).

| Variável de ambiente | Efeito |
| --- | --- |
| `AGENT_OFFICE_PORT` | Troca a porta (hook e serviço — defina também onde o Claude Code é iniciado) |
| `AGENT_OFFICE_HOME` | Usa outra pasta de dados no lugar de `~/.agent-office-3d` (mantenha dentro do seu perfil de usuário) |
| `AGENT_OFFICE_DISABLED=1` | O hook não faz nada — desliga temporariamente sem desinstalar |
| `AGENT_OFFICE_DEBUG=1` | O hook imprime diagnósticos curtos no stderr (nunca o conteúdo) |
| `CLAUDE_CONFIG_DIR` | Pasta de configuração do Claude Code (onde ficam as configurações de usuário) |

## Desinstalar

```bash
npm run uninstall                  # remove os hooks do Agent Office (com backups) e o script do hook
npm run uninstall -- --purge-data  # apaga também ~/.agent-office-3d (config, token, backups)
```

Depois apague a pasta clonada. Detalhes: [docs/uninstall.md](docs/uninstall.md).

## Solução de problemas

- **Nada aparece:** o `npm start` está rodando? Você abriu uma sessão **nova** do Claude Code? Rode
  `npm run hooks:status` e `/hooks` dentro do Claude Code.
- **Porta 4317 em uso:** outra instância está rodando, ou troque `port` em
  `~/.agent-office-3d/config.json` (o hook, o serviço e o proxy de desenvolvimento leem esse valor).
  `AGENT_OFFICE_PORT` também funciona, mas precisa estar definida também no ambiente que inicia o
  Claude Code — senão o hook continua enviando para a 4317.
- **Os hooks rodam mas nada chega:** o `node` precisa estar no `PATH` do shell que o Claude Code
  usa para hooks. Investigue com `AGENT_OFFICE_DEBUG=1`.
- **Tela preta:** o WebGL está desativado — ative a aceleração por hardware.

Mais em [docs/troubleshooting.md](docs/troubleshooting.md).

## Arquitetura

```
Claude Code ──hook (assíncrono)──► claude-code-hook.mjs ──POST + token──► serviço local (127.0.0.1:4317)
                                                                               │ adaptador → OfficeEngine
                                                                               ▼
                                         escritório 3D (React Three Fiber) ◄── WebSocket /ws
```

| Caminho | Papel |
| --- | --- |
| `integrations/claude-code/hook.mjs` | Script de hook sem dependências (whitelist + sanitização + POST) |
| `server/` | Serviço Node local: `node:http` + `ws`, verificações de segurança, adaptadores |
| `server/adapters/` | Adaptadores de provedores → `NormalizedEvent` |
| `shared/engine.ts` | Máquina de estados `OfficeEngine`, compartilhada pelo serviço e pela demo |
| `shared/protocol.ts` | Tipos de eventos, snapshots e mensagens do WebSocket |
| `src/` | App React: página inicial, interface do escritório, cena 3D, fontes de dados, i18n |
| `scripts/` | setup, start, dev, instalador de hooks, desinstalação, simulador, ativação segura da Software House |
| `server/software-house.ts` | Orquestração da AI Software House: tarefas, filas, aprovações, revisões, auditoria |
| `shared/software-house.ts` · `shared/software-house.json` | Catálogo dos 23 agentes, papéis, hierarquia e regras |
| `deploy/host-runner/` | Configuração OpenCode dos agentes, prompt base e bridge MCP `softwarehouse` |
| `docs/software-house*.md` | Documentação técnica e relatório da AI Software House |

Aprofundamento: [docs/architecture.md](docs/architecture.md) · adaptadores:
[docs/adapters.md](docs/adapters.md).

## Roadmap

- [x] Adaptador do Claude Code com subagentes, escritório 3D, modo demonstração, EN/PT-BR (v0.1)
- [x] Primeira pessoa, ver como o agente, conversa opcional com uma cópia somente leitura (v0.2)
- [x] Fork AI Software House: 23 agentes, OpenCode/NVIDIA, aprovação/auditoria, home office, deploy automático, motivos reais de espera e correção do loop de revisão (.12–.21)
- [ ] Suporte a OpenAI Codex e Google Antigravity, depois outros agentes
- [ ] Mais mapas: escritório futurista, casa, nave espacial
- [ ] Andares por pasta, salas por projeto — sugestão de [@vellosuite](https://github.com/vellosuite) ([#9](https://github.com/vitormenoli/agent-office-3d/issues/9))

A lista completa, com os créditos, está no [ROADMAP.md](ROADMAP.md) — e na placa dentro do escritório.

Ideias são bem-vindas nas [issues](https://github.com/vitormenoli/agent-office-3d/issues).

## Contribuindo

Contribuições de qualquer tamanho são bem-vindas — bugs, adaptadores, traduções, objetos para o
escritório, documentação. Leia o [CONTRIBUTING.md](CONTRIBUTING.md) e o
[Código de Conduta](CODE_OF_CONDUCT.md) e rode `npm run check` antes de abrir um pull request.

Este fork é público em [leandroslax/agent-office-slax](https://github.com/leandroslax/agent-office-slax); para o projeto original use os links do upstream.

## Agradecimentos

Inspirado conceitualmente no Claw3D e em jogos de simulação de escritório — com identidade própria;
nenhum código ou asset de terceiros foi copiado. Feito com React, three.js, React Three Fiber, drei,
zustand, Tailwind CSS, Vite e ws. Fontes: Space Grotesk e JetBrains Mono (SIL OFL 1.1). Veja
[ATTRIBUTIONS.md](ATTRIBUTIONS.md).

## Autor e comunidade

Criado por **Vitor Menoli** — [vitormenoli.com](https://vitormenoli.com/) ·
[GitHub @vitormenoli](https://github.com/vitormenoli) ·
[Discord da comunidade](https://discord.gg/bMq8GC7dJV)

**Fork:** Leandro Santos — [GitHub @leandroslax](https://github.com/leandroslax). O projeto upstream e sua comunidade continuam creditados acima.

Se o Agent Office 3D for útil para você, uma estrela no GitHub ajuda muito.

## Licença

[MIT](LICENSE) © 2026 Vitor Menoli

O Agent Office 3D é um projeto independente de código aberto, não afiliado, endossado nem
patrocinado pela Anthropic. "Claude" e "Claude Code" são marcas registradas da Anthropic, PBC.
