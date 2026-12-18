# Arquitetura dos 23 agentes — fluxo, autonomia e camadas

> **Estado atual:** imagem `.69`, 523 testes, Modo Autônomo ativo. Catálogo detalhado dos 23: [AGENTES.md](AGENTES.md); estado corrente: [STATUS.md](STATUS.md).

## Camadas

1. **Proprietário** — define prioridades, aprova decisões de negócio e pode revogar a autonomia. Acompanha em **Avisos**, no 3D e no painel do agente.
2. **Avisos + balão** — permissões/perguntas técnicas aparecem e são resolvidas automaticamente (`.57`); decisões de negócio e aprovações da Software House continuam visíveis e acionáveis no Avisos, no painel lateral (`.55`) e no chat do agente (`.56`).
3. **Alex** — diretor executivo, único interlocutor do proprietário; cria o projeto, registra o cronômetro, delega a Marina, consolida a entrega.
4. **Marina** — gerente de projetos; backlog, fases, dependências, time, revisão e fechamento.
5. **Líderes** — Rafael (Engenharia), Sofia (Produto/Design) e Bruno (Qualidade/Operações); recebem a tarefa da fase e **revisam**; o dono da fase executa.
6. **Especialistas** — executam no workspace/host real, com evidências; são acionados pelo dono da fase.
7. **Orquestrador** (`server/software-house.ts`) — despacha tarefas, preserva checkpoint, aplica timeout/backoff, roteia fases, escala bloqueios, cobra revisões e registra a entrega.
8. **Workbench/OpenCode** — sessões persistentes, permissões, perguntas e uso real da NVIDIA; 23 sessões de funcionários.
9. **3D/UI** — estado real, etiquetas, balões, Avisos, painel lateral e chat.

## Hierarquia

`Proprietário → Alex → Marina → [Rafael + equipe de engenharia] [Sofia + produto/design] [Bruno + qualidade/operações] → especialistas`

Os 23 e o que cada um faz: [AGENTES.md](AGENTES.md). Fases e donos: `SH_PHASES` em `shared/software-house.ts` (resumo abaixo).

## Fases e donos

| Fase | Dono | Fase | Dono |
| --- | --- | --- | --- |
| `intake` | Alex | `security` | André |
| `requirements` | Camila | `deploy` | Felipe |
| `scope` | Marina | `postdeploy` | Renata |
| `backlog` | Marina | `docs` | Clara |
| `architecture` | Victor | `review` | Gustavo |
| `design` | Julia | `test` | Thiago |
| `build` | Rafael | `integration` | Pedro |
| `delivery` | Alex | | |

## Fluxo web

`pedido → requisitos/escopo → backlog → design → build/front-end/back-end → QA proporcional → deploy/publicação verificado → validação pós-publicação → entrega final`

Garantias do orquestrador:

- **Especialista por fase (`.53`):** o líder recebe a tarefa; se não houver filho do dono da fase, o orquestrador cria a filha especialista, marca o pai como `waiting` e mantém o líder como revisor. Deploy tem roteamento próprio (`.51`).
- **Deploy antes do pós-deploy (`.54`):** a validação pós-publicação só nasce depois do deploy concluído; uma pós-deploy prematura é cancelada e o deploy do Felipe é recriado.
- **Deploy obrigatório (`.45`):** se o projeto web fechar tudo sem deploy, o orquestrador cria a tarefa; Felipe (DevOps) executa; a aprovação de publicação é registrada automaticamente com `autoDeploy`.
- **Publicação verificada (`.44`):** compara o `index.html`/assets do build local com a URL; HTTP 200 de site antigo não é publicado.
- **Entrega final:** deploy concluído + build verificado ⇒ `project.completed` e `delivery` registrados. O site permanece.
- **Sem QA duplicado:** QA proporcional; dividir desde o início e cancelar a original; sem Playwright/screenshots extras além do pedido.
- **Nada em espera silenciosa:** bloqueios escalam; revisões limitadas; timeout/backoff; sessão presa é abortada; decisões do proprietário aplicadas; watchdog reconsidera sessões ociosas.
- **Duplicatas (`.52`):** tentativas repetidas de deploy são canceladas quando já existe caminho DevOps ativo; URL vazia é inferida do título/briefing.
- **Auditoria:** eventos `task.owner_retry`, `task.review_escalated`, `task.owner_review_needed`, `task.stale_session_aborted`, `task.specialist_routed`, `task.deploy_routed`, `task.superseded`, `project.delivery`, `project.publish_pending`, `approval.decided`, `QuestionAutoAnswered`.

## Permissões, autonomia e decisões

- **Autonomia permanente (`.57`):** com Acesso total, os 23 agentes da Software House têm permissões técnicas — inclusive `sudo`, `/etc/nginx`, vhost, DNS, SSL e deploy — autoaprovadas; perguntas técnicas são respondidas automaticamente (opção afirmativa ou “Sim, pode prosseguir”). O prompt-base e o prompt de tarefa não pedem permissão técnica.
- **Fronteira preservada:** decisões de negócio irreversíveis/fora do escopo continuam registradas para o proprietário; o agente não decide gasto, contratação, exclusão de dados de produção ou acesso a segredos além do necessário.
- **Revogação:** o proprietário pode revogar o Acesso total ou desligar o Modo Autônomo em **Software House → Recursos e entregas**.
- **Avisos/bubble:** o que ainda exige decisão aparece no **Avisos**, no **balão** do agente, no painel lateral (`.55`) e no chat do agente (`.56`), com botões para agir ali.
- **Decisão do proprietário:** aprovações da Software House (ex.: bloqueio externo de DNS/vhost) são pedidas por Alex; o proprietário decide em Avisos/Aprovações/painel. O agente não registra a decisão em nome do proprietário.
- **Histórico:** permissões/perguntas técnicas antigas foram exibidas e respondidas pelo proprietário; com `.57`, o tratamento técnico é automático e auditado. O restante continua exigindo decisão humana.
- **Presença (`.61`):** só quem está atuando ocupa as 10 mesas; excedente e ociosos ficam em casa; visitas ocasionais ao lounge (máx. 2). Sem equipe mínima/gestores fixos no escritório.
- **Paralelismo (`.63`):** gestores de design/QA decompõem em filhos paralelos por parte independente; prompt exige divisão; deploy/pós-deploy mantêm roteamento seguro.
- **Segurança de segredos:** tokens/credenciais continuam fora do 3D e do git; nunca são impressos.

## Validação

`npm run check` → **523 testes aprovados, 2 ignorados** (typecheck, lint, build). Cobertura em `tests/software-house.test.ts` (fluxo, fases, deploy, duplicatas, entrega, publicação), `tests/workbench.test.ts` (fullAccess, autonomia, perguntas, permissões sensíveis), `src/app/agentDecisions.test.ts`, `src/app/office-integration.test.tsx`, `src/app/workContext.test.ts`.

Guias operacionais: [OPERATIONS.md](OPERATIONS.md), [DEPLOYMENT](../deploy/DEPLOYMENT.md), [STATUS](STATUS.md), [AGENTES](AGENTES.md).
