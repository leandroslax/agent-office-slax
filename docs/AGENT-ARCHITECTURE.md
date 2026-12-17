# Arquitetura dos 23 agentes — fluxo e camadas

## Camadas

1. **Proprietário** — decide permissões, aprovações e prioridades. Vê tudo em **Avisos** e **Aprovações**.
2. **Avisos** — centro de alertas: permissões OpenCode pendentes, perguntas, decisões do proprietário (Software House) e acessos totais. O mesmo alerta vira **balão** sobre o agente em 3D.
3. **Alex** — diretor executivo, único interlocutor do proprietário; consolida a entrega.
4. **Marina** — gerente de projetos; decompõe o pedido, define dependências, acompanha e valida.
5. **Líderes** (Rafael, Sofia, Bruno) — engenharia, produto/design, qualidade; revisam e aprovam.
6. **Especialistas** — executam no workspace real, com evidências.
7. **Orquestrador** (`server/software-house.ts`) — despacha tarefas, preserva checkpoint, aplica timeout/backoff, valida aprovações, escala bloqueios, cobra revisões e faz a entrega.
8. **Workbench/OpenCode** — sessões persistentes, permissões e uso real da API NVIDIA.
9. **3D/UI** — estado real espelhado, etiquetas, balões, Avisos e painéis.

## Fluxo web (projeto com URL/repositório)

`pedido → requisitos/escopo → backlog → design → build/front-end/back-end → QA proporcional → deploy/publicação verificado → validação pós-publicação → entrega final`

Garantias do orquestrador:

- **Sem QA duplicado**: prompt exige dividir QA desde o início e cancelar a original substituída; o proprietário também pode encerrar a entrega.
- **QA proporcional**: build, assets, URL e critérios; Playwright/screenshots/acessibilidade/meta só se o projeto pedir.
- **Sem projeto web sem deploy**: se todas as tarefas fecharem sem deploy, cria automaticamente uma tarefa de deploy para DevOps (Felipe), com aprovação (automática se `autoDeploy`).
- **Publicação verificada**: `verifyPublishedBuild` compara o `index.html`/assets do build local com a URL; HTTP 200 de site antigo não é publicado.
- **Entrega final**: quando o deploy está concluído e o build confere, o projeto vira `completed` e o `delivery` é registrado; o site fica publicado.
- **Nada em espera silenciosa**: bloqueios escalam ao gestor; revisões limitadas; timeout com retry/backoff; sessão presa é abortada; decisão do proprietário aplicada à tarefa; aprovação do topo vira decisão do proprietário.
- **Auditoria**: eventos `task.owner_retry`, `task.review_escalated`, `task.owner_review_needed`, `task.stale_session_aborted`, `project.delivery`, `project.publish_pending`, `approval.decided`.

## Permissões e decisões do proprietário

- Permissão OpenCode sensível → Avisos (cartão) + balão no agente; permissões locais (`localhost`) não pedem aprovação.
- Pergunta OpenCode → Avisos + balão no agente.
- Aprovação/decisão da Software House → Avisos (“Decisões do proprietário”) + balão no agente solicitante.
- O agente **não presume** aprovação; o estado só muda após a decisão.

## Validação

`npm run check` (typecheck, lint, 500+ testes, build). Cobertura de fluxo em `tests/software-house.test.ts` (planejamento, dependências, QA, deploy, aprovação, entrega, publicação verificada), `src/app/ownerAlerts.test.ts`, `src/app/office-integration.test.tsx`, `src/app/workContext.test.ts`.

Guias operacionais: `docs/OPERATIONS.md` (incidentes/guardas) e `deploy/DEPLOYMENT.md`.
