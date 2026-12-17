# AI Software House — estado atual

**Atualizado:** 17/12/2026 (UTC) · **Imagem:** `agent-office-3d:software-house-20261217.59` · **Código:** `main` (`139742c` + correções `.58`/`.59`) · **Validação:** `npm run check` → **527 testes aprovados, 2 ignorados**

## O que está no ar

- **23 agentes nomeados**, **6 departamentos**, hierarquia **Alex → Marina → Rafael/Sofia/Bruno → especialistas**. Catálogo detalhado: [AGENTES.md](AGENTES.md).
- **Autonomia permanente (`.57`):** Modo Autônomo ativo; Acesso total dos 23; permissões técnicas sensíveis autoaprovadas; perguntas técnicas auto-respondidas; o prompt-base e o prompt de tarefa não pedem permissão técnica.
- **Decisões de negócio irreversíveis/fora do escopo** continuam registradas para o proprietário; o proprietário pode revogar o Acesso total ou desligar o Modo Autônomo.
- **Presença:** Alex, Marina, Rafael, Sofia e Bruno ficam no escritório quando há projeto ativo/pausado ou um gestor trabalhando; a equipe mínima (Camila e Isabela) e o time do projeto entram até o limite de 10 mesas.
- **Fluxo web:** requisitos → design → build → QA proporcional → deploy verificado → validação pós-publicação → entrega. Líderes recebem a tarefa; o **dono da fase** é acionado como filho automático (QA → Thiago; deploy → Felipe; pós-deploy → Renata; design → Julia; docs → Clara etc.) e o líder revisa. Deploy sempre antes do pós-deploy.
- **Avisos + balão:** permissões, perguntas e aprovações aparecem no Avisos/3D e podem ser resolvidas no painel do agente (`.55`), no chat do agente (`.56`) ou no Avisos. Com a autonomia `.57`, o que é técnico não bloqueia.
- **Arquivamento:** projetos concluídos podem ser arquivados e saem do quadro/recursos; a entrega e o site são preservados.

## Último caso de uso (snapshot)

- Projeto **`arkanoid-test`** — “Arkanoid de Teste — https://test.slax.com.br” — **ativo**.
- O jogo está servido em **https://test.slax.com.br** (HTML do Arkanoid); o HTTPS respondeu 200, mas o cliente de teste reportou validação de certificado pendente.
- A **validação pós-publicação** está com a **Renata** (SRE); a raiz ainda aguarda o fechamento das tarefas de pós-deploy. O relógio de entrega foi iniciado em **17:44:26 UTC**.
- O DNS foi corrigido pelo proprietário (`test.slax.com.br` → `18.191.27.52`).

## Histórico recente

| Imagem | Entrega |
| --- | --- |
| `.59` | Auto-closeout usa o deploy concluído (ignora tentativas canceladas); listas/filtros e Home Office priorizam quem está trabalhando. |
| `.58` | Corrige o loop de roteamento de especialistas após filha concluída; o projeto volta a fechar e o auto-closeout consegue registrar a entrega. |
| `.57` | Autonomia permanente dos agentes; perguntas técnicas auto-respondidas; permissões sensíveis técnicas autoaprovadas. |
| `.56` | Card de decisão também no chat do agente. |
| `.55` | Decisão no painel lateral do agente (permissão/pergunta/decisão do proprietário). |
| `.54` | Deploy antes do pós-deploy; guarda não confunde fases. |
| `.53` | Especialista dono da fase recebe filho automático; líder revisor; alerta de bloqueio externo. |
| `.52` | URL inferida do briefing; duplicatas de deploy canceladas. |
| `.51` | Deploy roteado ao DevOps; tentativas duplicadas. |
| `.50` | Tarefas de projetos arquivados ocultas no quadro. |
| `.49` | Alex e líderes no escritório durante projeto ativo. |

## Documentos

- [Catálogo dos 23 agentes](AGENTES.md) — gerado de `shared/software-house.json` + `SH_PHASES`.
- [Arquitetura dos agentes](AGENT-ARCHITECTURE.md) — camadas, fases, permissões, autonomia e validação.
- [Relatório técnico](software-house-report.md) — histórico de entrega e validação.
- [Operações](OPERATIONS.md) e [Deploy](../deploy/DEPLOYMENT.md).
- Repositório: [leandroslax/agent-office-slax](https://github.com/leandroslax/agent-office-slax).

## Comandos

```bash
npm run check
npm run software-house:config
npm run software-house:agents
```
