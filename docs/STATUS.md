# AI Software House — estado atual

**Atualizado:** 18/12/2026 (UTC) · **Imagem:** `agent-office-3d:software-house-20261217.71` · **Código:** `main` (`139742c` + correções `.58`–`.71`) · **Validação:** `npm run check` → **525 testes aprovados, 2 ignorados**

## O que está no ar

- **23 agentes nomeados**, **6 departamentos**, hierarquia **Alex → Marina → Rafael/Sofia/Bruno → especialistas**. Catálogo detalhado: [AGENTES.md](AGENTES.md).
- **Autonomia permanente (`.57`):** Modo Autônomo ativo; Acesso total dos 23; permissões técnicas sensíveis autoaprovadas; perguntas técnicas auto-respondidas; o prompt-base e o prompt de tarefa não pedem permissão técnica.
- **Decisões de negócio irreversíveis/fora do escopo** continuam registradas para o proprietário; o proprietário pode revogar o Acesso total ou desligar o Modo Autônomo.
- **Presença:** somente quem está atuando ocupa as 10 mesas; quem atua e não consegue mesa fica em home office. Ociosos ficam em casa, com visitas ocasionais ao lounge (até 2; 6 min a cada 20). Não há equipe mínima permanente nem gestor fixo no escritório.
- **Fluxo web:** requisitos → design → build → QA proporcional → deploy verificado → validação pós-publicação → entrega. Líderes recebem a tarefa; o **dono da fase** é acionado como filho automático (QA → Thiago; deploy → Felipe; pós-deploy → Renata; design → Julia; docs → Clara etc.) e o líder revisa. Deploy sempre antes do pós-deploy.
- **Avisos + balão:** permissões, perguntas e aprovações aparecem no Avisos/3D e podem ser resolvidas no painel do agente (`.55`), no chat do agente (`.56`) ou no Avisos. Com a autonomia `.57`, o que é técnico não bloqueia.
- **Arquivamento:** projetos concluídos podem ser arquivados e saem do quadro/recursos; a entrega e o site são preservados.

## Último caso de uso (snapshot)

- **`media-slax` (em andamento):** ficou parado porque a tarefa de Nginx dependia de um deploy cancelado. A `.67` passou a liberar dependências canceladas; a `.68` alinhou automaticamente título/brief/tarefas de `media.islax.com.br` para a URL oficial `https://media.slax.com.br` e reenfileirou a tarefa com o prompt corrigido; a `.69` aceitou cancelamento com motivo na mesma chamada, normalizou a tarefa antiga substituída por 4 tarefas granulares e retirou o pedido obsoleto de decisão do proprietário. Nenhum ajuste manual foi feito no projeto: tudo foi executado pela automação do Agent Office.
- Projeto **`arkanoid-test`** — “Arkanoid de Teste — https://test.slax.com.br” — **CONCLUÍDO**, com entrega registrada, deploy verificado e **0 tarefas abertas**.
- O jogo está servido em **https://test.slax.com.br**; HTTPS Let's Encrypt válido (até 17/03/2027). O logo e o card Open Graph foram publicados.
- O loop pós-deploy (`.58`) e o bloqueio de auto-closeout por deploy cancelado (`.59`) foram corrigidos; o projeto saiu de `active` e foi entregue automaticamente. Atraso total registrado: ~1h50min.
- O caso deixou 141 tarefas post-deploy duplicadas durante o loop; todas as tentativas antigas foram canceladas e a entrega registrada usa o deploy concluído (Felipe).

## Histórico recente

| Imagem | Entrega |
| --- | --- |
| `.71` | Botão **Sair** também no painel de Configurações (engrenagem), acessível em qualquer largura de desktop; no celular continua em Mais → Sair e no menu superior. |
| `.70` | Suporte a contas adicionais no mesmo ambiente: cada usuário tem senha própria (arquivo de senha no host) e vê/opera o mesmo escritório do proprietário. Lista opcional em `OFFICE_UI_EXTRA_USERS_FILE`; sem conta extra, o login único continua igual. |
| `.69` | Cancela com motivo na mesma chamada (`status='cancelled'` + `blockedReason`), normaliza tarefa bloqueada que o gestor já substituiu por tarefas granulares e retira automaticamente pedidos obsoletos de decisão do proprietário (DNS/vhost/SSL) quando o bloqueio deixou de existir. |
| `.68` | Alinha automaticamente título/brief do projeto e tarefas a domínios que são erro de digitação da URL oficial (ex.: `media.islax.com.br` → `media.slax.com.br`), reenfileira uma tarefa em execução/blocked uma vez com o prompt corrigido e mostra a URL oficial em todo prompt de tarefa. Corrige o rumo do `media-slax` sem editar nada manualmente. |
| `.67` | Auto-recuperação de dependências canceladas: uma dependência `cancelled` não prende mais a tarefa, o gestor ou o projeto; a tarefa dependente é liberada no próximo ciclo e o agente vê no prompt que a dependência foi cancelada. Corrige o `media-slax`, cuja tarefa de Nginx aguardava um deploy cancelado. |
| `.66` | Corrige autenticação do MCP: só `/api/software-house/mcp` usa o token próprio `x-agent-office-software-house`; o gate de sessão do navegador/API continua. |
| `.65` | Navegação inferior mobile (Escritório/Agentes/Empresa/Chat/Mais), painéis em tela cheia com safe-area, menu Mais com ações do desktop, quadro de tarefas empilhado no celular e avisos ajustados à tela. |
| `.64` | Tema escuro opcional (Configurações/menu mobile), iluminação escura do 3D e superfícies adaptadas; login permanece claro. Os ajustes de entrada/sessão e o rebrand estão na `.63`. |
| `.63` | Rebrand Slax AI Data Services, tema claro com paleta do logo, login/sessão do proprietário, mobile, chats maiores, avisos de acesso total discretos e landing antiga removida. |
| `.62` | Gestores de design/QA decompõem em ramos paralelos; prompt exige tarefas independentes em paralelo; deploy e pós-deploy mantêm roteamento seguro. |
| `.61` | Presença dinâmica: só quem atua ocupa mesas; excedente home; ociosos em casa com visitas ao lounge; sem equipe mínima forçada. |
| `.60` | Painel 1–8; fila NVIDIA `NVIDIA_QUEUE_CONCURRENCY` (padrão 1) e fallback `NVIDIA_FALLBACK_MODEL` opcional (padrão desligado). |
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
