# Slax AI Data Services — AI Software House

[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-green.svg)](LICENSE)
[![Imagem](https://img.shields.io/badge/imagem%20de%20refer%C3%AAncia-.71-f6c177.svg)](deploy/DEPLOYMENT.md)
[![Testes](https://img.shields.io/badge/testes-525%20aprovados%20%C2%B7%202%20ignorados-34d399.svg)](docs/TECHNICAL_AUDIT.md)

O **Slax AI Data Services** é um escritório 3D local-first para agentes de código, com um fork opcional **AI Software House** que o transforma em uma empresa virtual de 23 agentes. O escritório original movido a hooks do Claude Code continua disponível; o fork adiciona runtime OpenCode/NVIDIA, quadro de tarefas persistente, hierarquia, aprovações/auditoria, Workbench/Central e entrega web.

> **A documentação técnica detalhada está em inglês** ([README.md](README.md) e `docs/*.md`). Esta é a versão em português brasileiro. Catálogo gerado: [AGENTES.md](docs/AGENTES.md) (PT) e [AGENTS.md](docs/AGENTS.md) (EN).

## Acesso

Entrada pública: <https://office.slax.com.br>. O login do proprietário usa o usuário `leandro` e o segredo já usado pelo Workbench, guardado apenas no host em `/home/ubuntu/.agent-office-3d/opencode-password` (nunca commite). O prompt Basic Auth do navegador foi substituído pelo login/sessão do app. Contas adicionais opcionais (por exemplo, um colega) podem ser habilitadas por um JSON apenas no host referenciado por `OFFICE_UI_EXTRA_USERS_FILE`; cada uma tem senha própria e compartilha os mesmos dados e permissões do escritório single-tenant.

- **Contas de referência:** o ambiente atual tem `leandro` (proprietário) e `raphael` (colega com acesso compartilhado); cada um tem senha independente e vê/opera o mesmo escritório. A senha adicional fica apenas no host em `/home/ubuntu/.agent-office-3d/raphael-password`.
- **Sair:** no desktop, **Configurações (engrenagem) → Sair**; no celular, **Mais → Sair**; também há **Sair** no menu superior em larguras intermediárias de desktop. O logout limpa o cookie de sessão e as APIs protegidas voltam a responder 401. Senhas nunca são gravadas neste repositório.

## Estado atual (atualizado 18/12/2026)

- **Imagem de referência:** `agent-office-3d:software-house-20261217.71`; base `139742c` + correções `.58`–`.71`.
- **Testes:** `npm run check` → **525 aprovados, 2 ignorados** (42 arquivos; typecheck, lint, build).
- **AI Software House:** **23 agentes** em **6 departamentos** — não são 24. O `deploy/host-runner/opencode.json` tem **30 definições** = 23 da empresa + 7 legadas/centrais (`build`, `plan`, `projetos`, `frontend`, `backend`, `qa`, `devops`).
- **Runtime:** OpenCode 1.19.6 no host; um modelo NVIDIA (`nvidia/nemotron-3-ultra-550b-a55b`, contexto/saída 262.144/16.384); fila local `:4097`; API OpenCode `:14522`; Office `:14521`; Nginx/TLS + app login.
- **Autonomia (`.57`):** os 23 funcionários com Acesso total recebem permissões técnicas e perguntas técnicas automaticamente; o proprietário pode revogar. Decisões de negócio irreversíveis continuam com o proprietário.
- **Correções de release (`.58`–`.71`):** a `.58` parou o loop de roteamento; a `.59` corrige o auto-closeout e prioriza quem está trabalhando; a `.60` libera concorrência 1–8 e fila/fallback configuráveis; a `.61` torna a presença dinâmica: **somente quem está atuando ocupa as 10 mesas**, o excedente fica em home office, ociosos ficam em casa com visitas ocasionais ao lounge (máx. 2, 6 min a cada 20) e a equipe mínima/gestores fixos no escritório foram removidos. A `.63` deixa design/QA com os gestores (sem roteamento automático para um único especialista) e exige dividir partes independentes (telas/módulos/testes) em ramos paralelos; o roteamento seguro de deploy/pós-deploy permanece. A `.67` torna dependências canceladas não bloqueantes: uma tarefa que aguardava uma dependência cancelada é liberada automaticamente (com o aviso no prompt) em vez de prender a mãe e o projeto inteiro. A `.68` alinha tarefas e projeto à URL oficial quando um host antigo é erro de digitação dela, e reenfileira a tarefa em execução com o prompt corrigido. A `.69` permite que o gestor cancele com motivo na mesma chamada, cancela tarefas bloqueadas já substituídas por filhas granulares e retira pedidos obsoletos de decisão do proprietário. A `.70` adiciona contas opcionais por pessoa no mesmo ambiente single-tenant (senhas próprias via `OFFICE_UI_EXTRA_USERS_FILE`). A `.71` disponibiliza **Sair** em Configurações em qualquer largura de desktop. O `compose.ec2.yaml` fixa `.71`. Ver [TECHNICAL_AUDIT.md](docs/TECHNICAL_AUDIT.md#9-post-audit-release-58).

## Índice

- [O que é](#o-que-é) · [Funcionalidades](#funcionalidades) · [Arquitetura](#arquitetura) · [Stack](#stack)
- [Sistema multiagente](#sistema-multiagente) · [Integrações](#integrações) · [Fluxo de execução](#fluxo-de-execução)
- [Instalação](#instalação) · [Exemplos](#exemplos) · [Segurança](#segurança)
- [Capacidades e limitações](#capacidades-e-limitações) · [Roadmap](#roadmap) · [Documentação](#documentação)
- [Testes](#testes) · [Licença](#licença)

## O que é

- **Camada original:** Claude Code (ou outro adaptador registrado) envia hooks para um serviço Node local; os mesmos eventos alimentam o escritório 3D, painéis e atividade. Roda em `127.0.0.1:4317`; o harness de monitoramento por hooks não chama modelo (o chat opcional pode usar Claude Code/NVIDIA). O modo demo usa um simulador no navegador com o mesmo engine.
- **AI Software House (fork):** 23 agentes nomeados e hierárquicos (Alex → Marina → Rafael/Sofia/Bruno → especialistas), projetos/tarefas/fases/dependências/critérios, evidências/testes/artefatos/decisões/aprovações, OpenCode/NVIDIA no host, Workbench/Central, roteamento por fase, deploy verificado, 3D/dashboard e autonomia `.57`.
- **Não é:** SaaS multi-tenant, plataforma com banco de dados ou orquestrador de produção endurecido para qualquer projeto complexo (ver [Capacidades](#capacidades-e-limitações)).

## Funcionalidades

- 23 agentes, 6 departamentos, gestor direto, revisor e dono de fase (`SH_PHASES`).
- Sessões persistentes no OpenCode; uma por agente; Central/Workbench separada.
- Tarefas: backlog/ready/in_progress/waiting/review/blocked/done/cancelled; dependências, checkpoint, retry/backoff, timeout, recuperação de sessão presa, revisão/escalação e decisão do proprietário.
- Roteamento: líder → especialista dono da fase (`.53`); deploy → Felipe (`.51/.52`); pós-deploy → Renata só depois do deploy (`.54`); URL inferida; duplicatas canceladas.
- **Autonomia `.57`:** permissões/perguntas técnicas automáticas para os 23 com Acesso total; decisão manual disponível no painel do agente (`.55`) e no chat (`.56`).
- Avisos/balões; indicadores clicáveis; clique no bonequinho abre detalhe/decisão.
- Evidências, testes, artefatos, decisões, aprovações, métricas de uso, registro de entrega e verificação do site publicado.
- Persistência em arquivos JSON; Docker; systemd no host; ativação segura de prompt/MCP com backup e rollback.
- Escritório original Claude Code, demo, primeira pessoa, adaptadores e recursos upstream preservados.

## Arquitetura

```mermaid
flowchart TB
  U[Proprietário / navegador] --> N[Nginx · TLS + app login]
  N --> O[Office :14521<br/>React 3D + API Node + WS]
  O --> A[Workbench<br/>/api/workbench]
  O --> S[Software House<br/>/api/software-house]
  O --> M[MCP softwarehouse · 15 ferramentas]
  A --> OC[OpenCode no host :14522<br/>agent-office-runner.service]
  M --> OC
  OC --> Q[Fila NVIDIA local :4097]
  Q --> NV[API NVIDIA]
  OC --> P[/workspace projetos/]
  O --> R[runtime no host ~/.agent-office-3d<br/>estado JSON]
  O --> P
  S --> R
  C[Hooks Claude Code · modo legado] --> O
```

- **Frontend:** React 19, Vite 8, Tailwind 4, Three.js/R3F/Drei, Zustand, react-markdown.
- **Backend:** Node HTTP + `ws`, adaptadores, `OfficeEngine`, chat, Workbench, orquestrador Software House, ponte MCP, UI estática/landing.
- **OpenCode/NVIDIA:** runner systemd no host, config gerada por `npm run software-house:config`, fila NVIDIA local, sessões/permissões/perguntas/SSE.
- **Persistência:** JSON (`workbench.json`, `software-house.json`, `permissions.json`, `config.json`, `daily-ideas.json`, `agent-profiles.json`); **sem banco de dados** no Agent Office; o OpenCode tem diretório de dados próprio no host.
- **3D:** escritório procedural de 10 mesas, personagens, etiquetas/balões, câmera/primeira pessoa, estado vindo do engine/store.

Aprofundamento: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (EN) · OpenCode: [docs/OPENCODE.md](docs/OPENCODE.md) · NVIDIA: [docs/AI_PROVIDERS.md](docs/AI_PROVIDERS.md) · agentes: [docs/AGENT-ARCHITECTURE.md](docs/AGENT-ARCHITECTURE.md).

## Stack

| Camada | Tecnologia / fonte |
| --- | --- |
| UI | React 19, TypeScript 6, Zustand 5, react-markdown, Tailwind CSS 4, Vite 8 |
| 3D | Three.js 0.187, @react-three/fiber 9, @react-three/drei 10, postprocessing 6 |
| Serviço local | Node HTTP, `ws`, `dist-server/server.mjs` via esbuild; padrão `127.0.0.1:4317` |
| Agentes | OpenCode 1.19.6; NVIDIA OpenAI-compatible; hooks Claude Code (legado); MCP stdio |
| AI House | `server/software-house.ts`; `server/workbench.ts`; catálogo de 23 agentes; fases; estado JSON |
| Persistência | JSON no host; diretório OpenCode; sem SQL/Redis no Agent Office |
| Testes/build | Vitest 5, jsdom, ESLint 10, `tsc`, Vite, esbuild; 42 arquivos / 525 pass / 2 skip |
| Deploy | Docker, compose, systemd, Nginx, referência AWS EC2 |

## Sistema multiagente

**23 agentes / 6 departamentos** (contagem real de `shared/software-house.json`). O `deploy/host-runner/opencode.json` tem 30 definições porque preserva 7 perfis legados/centrais. Perfis completos, responsabilidades, competências/limites, gestores, equipes, acesso, modelo/ferramentas/permissões e fases: **[AGENTES.md](docs/AGENTES.md)** (PT) e **[AGENTS.md](docs/AGENTS.md)** (EN).

```mermaid
flowchart TB
  Owner[Proprietário] --> Alex[Alex · Diretor Executivo]
  Alex --> Marina[Marina · Gerente de Projetos]
  Marina --> Rafael[Rafael · Tech Lead]
  Marina --> Sofia[Sofia · Produto e Design]
  Marina --> Bruno[Bruno · Qualidade e Operações]
  Rafael --> Eng[Victor · Lucas · Gabriel · Eduardo · Pedro · Daniel · Helena]
  Sofia --> Prod[Camila · Isabela · Julia · Beatriz · Clara]
  Bruno --> Ops[Thiago · Felipe · André · Gustavo · Marcelo · Renata]
```

- **Como recebem:** proprietário → Alex → projeto/planejamento → Marina → líderes → filho do especialista dono da fase; líder revisa; QA/revisão/segurança validam; deploy → Felipe; pós-deploy → Renata; Alex entrega.
- **Como interpretam/dividem:** o prompt da tarefa leva projeto, fase, aceite, dependências, filhas, evidências e protocolo; cada agente usa sua sessão OpenCode e registra checkpoint/evidências. Não há chat direto entre agentes; o estado compartilhado é quadro/arquivos/eventos.
- **Modelo/ferramentas/permissões:** um modelo NVIDIA para todos; ferramentas nativas do OpenCode + 15 MCP `softwarehouse`; flags de escrita/shell/web; Acesso total/autonomia `.57`; decisões de negócio continuam com o proprietário. Sessões independentes; subagentes nativos dentro de uma raiz.
- **Concorrência/dependências:** despacho por dependências; uma tarefa em execução por responsável; concorrência global padrão 2 (adaptativa); revisão/escalação; retry/backoff/checkpoint; watchdog de sessão presa; retomada pelo proprietário/gestor.
- **Limites conhecidos:** sem modelo por agente (só fallback opcional na fila), sem memória vetorial/compartilhada semântica, sem mensageria direta, sem sandbox/worktree/branch ou lock por tarefa.

## Integrações

- **OpenCode:** runner no host (API 14522), sessões persistentes, ferramentas nativas, 30 definições, permissões/perguntas, SSE e Basic Auth; gateway Workbench. Detalhes: [docs/OPENCODE.md](docs/OPENCODE.md).
- **NVIDIA:** provedor `nvidia`, modelo `nvidia/nemotron-3-ultra-550b-a55b`, contexto/saída 262.144/16.384, fila local `:4097`, padrão **1 requisição por vez** (`NVIDIA_QUEUE_CONCURRENCY` 1–8, padrão 1), pausa mínima 2 s, timeout 300 s, retries, fallback opcional `NVIDIA_FALLBACK_MODEL` (padrão desligado). Detalhes: [docs/AI_PROVIDERS.md](docs/AI_PROVIDERS.md).
- **MCP:** `softwarehouse` com 15 ferramentas (estado, projeto/tarefa, aprovação, evidências, testes, artefatos, uso, workplace), instalado pelo instalador seguro.
- **Workbench/Central:** projetos OpenCode e hub de planejamento de 6 papéis; separado dos 23 agentes e do canal oficial Alex.
- **Claude Code:** escritório original por hooks e chat de observação; a AI House usa OpenCode/NVIDIA.
- **Git/GitHub:** sem integração nativa; agentes usam shell/credenciais do host; sem branch/worktree/PR obrigatório ([CAPACIDADES](docs/CAPABILITIES.md)).

## Fluxo de execução

```mermaid
sequenceDiagram
  participant O as Proprietário
  participant A as Alex
  participant M as Marina
  participant S as Especialista da fase
  participant W as Workbench/OpenCode
  participant SH as SoftwareHouse
  O->>A: pedido (Perguntar ao Alex)
  A->>SH: cria projeto + tarefa de planejamento
  A->>M: delega planejamento
  M->>SH: cria tarefas dos líderes + dependências
  SH->>S: despacha tarefa pronta (filho especialista)
  S->>W: prompt/ferramentas
  W-->>SH: estado, evidências, permissões/perguntas
  S->>SH: complete_task + evidências
  SH->>M: revisão
  M->>SH: approve_task
  SH->>A: projeto pronto / entrega
  A->>O: relatório final + URL
```

O fluxo inclui retry/backoff/checkpoint, watchdog de sessão presa, escalação de bloqueio, deploy ao Felipe, validação pós-deploy pela Renata e verificação do build publicado.

## Instalação

Local (detalhes do modo original/hooks em [docs/installation.md](docs/installation.md)):

```bash
git clone https://github.com/leandroslax/agent-office-slax.git agent-office-3d
cd agent-office-3d
npm ci
npm run setup
npm start          # http://127.0.0.1:4317/#/office
```

Requisitos: Node ≥20.19 (testes 22.22.2+/24.15+), npm, Git; navegador com WebGL. A AI Software House exige OpenCode 1.19.6+, runner no host, acesso NVIDIA e variáveis (`OFFICE_WORKBENCH_URL`, `OFFICE_WORKBENCH_PASSWORD_FILE`, `OFFICE_WORKBENCH_ROOT`, `NVIDIA_MODEL`, arquivo de chave). Sem elas, Workbench/Software House ficam desabilitados.

EC2 (ver [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) e [deploy/DEPLOYMENT.md](deploy/DEPLOYMENT.md)):

```bash
sudo docker compose -f compose.ec2.yaml up -d --no-build office
npm run software-house:config
# aguardar ocioso; ativação segura exige sudo:
sudo python3 scripts/apply-team-when-idle.py
```

Nenhuma credencial está no repositório. O `compose.ec2.yaml` do repositório fixa `.71` (sincronizado com a release de referência; a divergência `.57` foi corrigida nesta versão).

## Exemplos

- **Pedir um projeto:** abra **Perguntar ao Alex**, envie o briefing; ele cria o projeto, inicia o cronômetro e delega à Marina. O caso Arkanoid (`test.slax.com.br`) está em [STATUS.md](docs/STATUS.md).
- **Gerenciar:** **Software House** → Tarefas (quadro, retomar, interromper, entrega), Aprovações, Recursos (ajustes, deploy, autonomia, tentativas/tempo).
- **Responder agente:** clique no bonequinho → **Decisão necessária**; ou **Avisos**. Em `.57`, perguntas/permissões técnicas dos 23 são automáticas; decisões de negócio seguem com você.
- **Demo local:** `http://127.0.0.1:4317/#/office?demo=1`.

## Segurança

Modelo de confiança: um proprietário confiável e um host confiável. Nginx TLS + app login + loopback + tokens; porém os agentes executam no host como `ubuntu` com acesso técnico total em `.57`; sem sandbox por agente; risco de prompt injection e segredos; sem banco; sem lock por tarefa; credenciais Git herdadas do host; auditoria JSON não imutável. Leia [docs/SECURITY.md](docs/SECURITY.md). Não exponha `:14521`, `:14522` ou `:4097` diretamente; não use Acesso total com repositórios não confiáveis.

## Capacidades e limitações

A matriz completa e o cenário complexo (Postiz, MoneyPrinterTurbo, yt-dlp, Whisper, FFmpeg, APIs sociais, IA, Docker, PostgreSQL, Redis, EC2) estão em **[docs/CAPABILITIES.md](docs/CAPABILITIES.md)** (EN). Veredito: **não está pronto para entrega autônoma de produção desse cenário**; serve com supervisão e endurecimento.

| Capacidade | Status |
| --- | --- |
| App web pequeno/médio: design → build → QA → deploy | Implementada e testada (Aurora, Arkanoid, Service Desk) |
| Deploy Linux/EC2/Nginx | Implementada e testada |
| Autonomia de permissões/perguntas `.57` | Implementada e testada |
| Git clone/commit/push | Depende de configuração via shell; sem governança GitHub |
| Múltiplos projetos | Parcial: host/agentes compartilhados, concorrência padrão 2 |
| Monitoramento de produção, DB/Redis, fila durável | Não embutidos no Agent Office |
| Modelo por agente | Não implementado; fallback opcional ao nível da fila é configurável (padrão desligado) |

Limitações principais: um modelo/fila NVIDIA e timeouts do provedor; sem sandbox por agente/projeto; sem locks/worktrees/branches; estado JSON (sem transações); sem GitHub/CI embutidos; sem observabilidade de produção; não existe roster de 24 agentes.

## Roadmap

O roadmap original está em [ROADMAP.md](ROADMAP.md). Próximos passos recomendados (não são funcionalidades já entregues):

1. Release/deploy reproduzíveis (sincronizar pin do compose; checagens automáticas).
2. Isolamento por projeto/tarefa, credenciais de menor privilégio e gerenciador de segredos.
3. Branch/worktree + PR/CI e locks; testes obrigatórios nos projetos entregues.
4. Fallback/opções de modelo e cotas por agente; observabilidade e orçamento.
5. Banco/fila/backups se houver múltiplos projetos/operadores; mídia/worker/GPU e Postgres/Redis antes do cenário complexo.
6. Testes de navegador/carga/segurança/migração/recuperação.

## Documentação

- [README.md](README.md) (EN, principal) · [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/AGENTS.md](docs/AGENTS.md) · [docs/AGENTES.md](docs/AGENTES.md) · [docs/AGENT-ARCHITECTURE.md](docs/AGENT-ARCHITECTURE.md)
- [docs/OPENCODE.md](docs/OPENCODE.md) · [docs/AI_PROVIDERS.md](docs/AI_PROVIDERS.md) · [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) · [docs/SECURITY.md](docs/SECURITY.md) · [docs/CAPABILITIES.md](docs/CAPABILITIES.md) · [docs/TECHNICAL_AUDIT.md](docs/TECHNICAL_AUDIT.md)
- [docs/STATUS.md](docs/STATUS.md) · [docs/original-architecture.md](docs/original-architecture.md) · [docs/installation.md](docs/installation.md) · [docs/nvidia-opencode.md](docs/nvidia-opencode.md) · [docs/team.md](docs/team.md) · [docs/software-house.md](docs/software-house.md) · [docs/software-house-report.md](docs/software-house-report.md) · [deploy/DEPLOYMENT.md](deploy/DEPLOYMENT.md)

## Testes

```bash
npm run check     # typecheck + lint + testes + build
npm test          # Vitest
```

Resultado mais recente: **525 aprovados, 2 ignorados**, 42 arquivos de teste (a auditoria `.57` tinha 524/40). Ver [docs/TECHNICAL_AUDIT.md](docs/TECHNICAL_AUDIT.md).

## Licença

MIT — [LICENSE](LICENSE) e [ATTRIBUTIONS.md](ATTRIBUTIONS.md) para os avisos de copyright upstream. Mantido por [leandroslax](https://github.com/leandroslax) em [leandroslax/agent-office-slax](https://github.com/leandroslax/agent-office-slax). Veja [ATTRIBUTIONS.md](ATTRIBUTIONS.md).
