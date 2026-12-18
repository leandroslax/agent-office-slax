# AI Software House — relatório técnico de entrega e validação

**Data:** 17/12/2026 (UTC) — atualizado após autonomia permanente (`.57`)
**Status geral:** AI Software House **operando** na imagem `.68` (`139742c` + correções `.58`–`.68`), com **23 agentes**, **6 departamentos**, **521 testes aprovados** (2 ignorados), Modo Autônomo ativo e os 23 agentes com Acesso total. O estado corrente, o catálogo dos agentes e a política vigente estão em [STATUS.md](STATUS.md), [AGENTES.md](AGENTES.md) e [AGENT-ARCHITECTURE.md](AGENT-ARCHITECTURE.md).
**Pendências de sistema conhecidas:** nenhuma. Decisões de negócio irreversíveis continuam com o proprietário. O caso Arkanoid está **concluído** (entrega registrada, 0 tarefas abertas, site `test.slax.com.br`); os loops de roteamento (`.58`) e auto-closeout (`.59`) foram corrigidos.
**Nota:** as seções abaixo preservam o histórico das imagens `.22`–`.57`; onde houver divergência, vale o estado corrente em [STATUS.md](STATUS.md).

## 0. Otimização operacional e autonomia — `.22` (histórico)

- **Equipe mínima permanente:** 1 coordenador + 2 analistas configuráveis (padrão Marina, Camila e Isabela); 3 no escritório, 20 em home office, limite de 10 mesas, substituição automática. Localização e estado operacional são independentes; filtros não movem agentes.
- **Indicadores clicáveis:** Total, Trabalhando, Ociosos, Aguardando, Bloqueados, Disponíveis, No escritório, Home office, com lista expansível por agente (cargo, departamento, localização, estado, projeto, tarefa, tempo no estado, motivo).
- **Permissões persistentes:** Permitir uma vez, Permitir sempre esta operação, Permitir todas as operações autorizadas deste projeto, Permitir todas as operações autorizadas da Software House, Permitir tudo (legado) e Negar. O acesso total legado também protege operações destrutivas/sensíveis; a exceção é uma tarefa de deploy coberta pelo autoDeploy. Auditoria em `permissions.json`, persistência entre reinícios/novas sessões, revogação, isolamento por projeto/empresa e Modo Autônomo. Operações destrutivas/sensíveis não são cobertas por autorizações amplas de projeto/Software House. **(Histórico `.22`; a política vigente `.57` está no topo e em [STATUS.md](STATUS.md).)**
- **Recuperação:** backoff exponencial (30/60/120… até 10 min), checkpoint por tarefa, retomada na mesma sessão persistente, recuperação de tarefas interrompidas após restart, prevenção de duplicadas, prioridade/caminho crítico, concorrência adaptativa, redistribuição para par disponível, tratamento de falhas NVIDIA/OpenCode.
- **Monitoramento:** fila de inferência, tarefas em execução/aguardando, tempo médio, retries, falhas do provedor, sessões interrompidas, motivos de bloqueio, última atividade e tokens por agente/projeto.
- **Entrega automática:** resumo, agentes, diretório absoluto, repositório, URL, portas, containers, testes, status verificado do deploy e pendências no painel do projeto e no snapshot do Alex; conclusão exige todas as tarefas done/cancelled.
- **Validação:** `npm run check` com **488 testes aprovados e 2 ignorados**; 6 novos testes de recuperação/permissões/entrega e testes de UI dos indicadores.

## 1. Resumo

O Slax AI Data Services foi transformado em uma **AI Software House** operando sobre o OpenCode/NVIDIA existente, sem recriar a base. A empresa tem **23 agentes nomeados**, hierarquia explícita, orquestração persistente, aprovações, auditoria, dashboard e chat oficial com **Alex**.

O proprietário decidiu, após a implementação, que **parte dos agentes ficaria em home office** e que não era necessário estruturar salas por departamento. O resultado final é:

- **Equipe mínima permanente:** 1 coordenador + 2 analistas sempre no escritório (3 agentes), com até 10 mesas; os demais 20 começam em home office e podem escolher o escritório com `softwarehouse_set_workplace`.
- A empresa (23) aparece na visão **Software House** e em `Todos`; não é misturada em filtros de projetos específicos do usuário. A meta `Central de projetos` fica fora de `Todos`. Os home office têm um **painel Home Office** explícito, com nome, estado e tarefa.
- **23 sessões persistentes** e 23 funcionários orquestrados, independentemente de estarem presenciais ou remotos.

A validação de ponta a ponta foi feita com um projeto web simples real, criado pelo Alex via MCP, delegado e executado pelos agentes, validado por gestores e pelo proprietário no board.

## 2. Agentes participantes da validação

- **Alex** — criou o projeto e a tarefa-mãe; aprovou a entrega final.
- **Marina** — coordenação, tarefas-filhas e aprovação do teste.
- **Rafael** — coordenação técnica, implementação/aprovação do HTML.
- **Sofia** — coordenação de produto/documentação, aprovação do README.
- **Bruno** — coordenação de qualidade, aprovação do teste.
- **Lucas** — implementou `index.html`.
- **Clara** — redigiu `README.md`.
- **Thiago** — criou e executou `test_validation.sh`.

Os demais funcionários permanecem no catálogo dos 23 e na operação da empresa.

## 3. Funcionalidades entregues

- **23 agentes nomeados** com papel, responsabilidades, competências, limites, instruções, gestor direto e permissões individuais.
- Hierarquia: Alex → Marina → Rafael/Sofia/Bruno → especialistas.
- **Orquestração própria** sobre sessões OpenCode persistentes: fila, dependências, concorrência configurável, timeout, tentativas, evidências, validação pelo gestor, aprovação do proprietário e auditoria.
- **MCP `softwarehouse`** com 15 ferramentas operacionais (incluindo `set_workplace`), usado pelos 23 agentes; `task` nativo negado.
- **Dashboard Software House**: organograma, projetos, Kanban, agentes, atividades, decisões, erros/bloqueios, aprovações, consumo, entregas e chat com Alex.
- **Alex** como canal oficial do proprietário; botão **Perguntar ao Alex** no topo, no aviso dos workers e no chat de agente ocupado. Os 22 funcionários não têm chat direto por desenho.
- **Governança**: aprovações individuais das sessões ocultas (Allow/Deny, sem full access), aprovação de publicação, interrupção de tarefa, pausa do despacho, decisões e auditoria. O proprietário decide; o Alex registra a decisão via `softwarehouse_decide_approval` somente após confirmação explícita, com nota e auditoria. Revisões com 3 avisos escalam para a gerência superior (Marina → Alex) em vez de ficar paradas.
- **Prevenção de loops**: handoff de gestor com filhas abertas; guard de revisor preso; scheduler não considera `waiting`/`review` como ocupação.
- **Persistência** de estado, tarefas, sessões e evidências em `~/.agent-office-3d/software-house.json`; sobrevive a reinícios do Office e do runner.
- **3D**: equipe mínima permanente (1 coordenador + 2 analistas) nas mesas; demais que escolherem o escritório; cores por departamento, cargo, tarefa e estado; painel Home Office com os demais; 23 sessões persistentes.
- **Preservação**: Central de projetos, equipe de 6 papéis, Workbench, projetos legados e OpenCode/NVIDIA continuam operando.

## 4. Validação real

**Projeto:** `software-house-demo`
**Caminho absoluto:** `/workspace/software-house/projects/software-house-demo`
**ID:** `prj_mxqvndvd_2a5df8`
**Status:** `completed`

Entregáveis:

- `index.html` — página estática com “AI Software House OK”.
- `README.md` — descrição e instruções de abertura/validação.
- `test_validation.sh` — teste automatizado.

Evidência registrada:

- Teste `test_validation.sh` executado com **passed**, exit code 0, validando o texto “AI Software House OK”.
- Cadeia de aprovação: Thiago → Bruno → Marina → Alex.
- Projeto fechado com os três entregáveis e nota de validação.

O projeto é estático e não expõe porta pública; a URL de operação da empresa é a do Agent Office.

## 5. Testes e publicação

- `npm run check`: **458 testes aprovados, 2 ignorados**, incluindo lint, TypeScript, build do app, servidor e páginas.
- Docker `verify`: build verificado; imagem `.10`.
- Contêiner: `agent-office-3d-office-1`, imagem `agent-office-3d:software-house-20261217.10`, saudável.
- Runner systemd: `agent-office-runner.service` ativo.
- OpenCode `127.0.0.1:14522`; fila NVIDIA `127.0.0.1:4097`; Office `127.0.0.1:14521`.
- Fonte EC2: `/opt/agent-office-3d`; Mac: `/Users/leandrosantos/Documents/ChatGPT/AgentsOffice/agent-office-3d`.
- Repositório: `https://github.com/leandroslax/agent-office-slax.git`, branch `codex/web-opencode-chat`.
- Commit da configuração atual: `7c7f76a` (documentação pode ter commits posteriores).
- URL: `https://office.slax.com.br/#/office` (Basic Auth do Nginx).

Evidências visuais:

- `docs/evidence/ask-alex-owner-channel.png`
- `docs/evidence/software-house-home-office-3d.png`
- `docs/evidence/software-house-home-office-dashboard.png`

## 6. Operação

Iniciar/recriar o Office:

```bash
cd /opt/agent-office-3d
sudo docker compose -f compose.ec2.yaml up -d
```

Parar/reiniciar o Office:

```bash
cd /opt/agent-office-3d
sudo docker compose -f compose.ec2.yaml stop office
sudo docker compose -f compose.ec2.yaml restart office
```

Runner OpenCode:

```bash
sudo systemctl status agent-office-runner
sudo systemctl restart agent-office-runner
```

Aplicar o instalador seguro de OpenCode (requer janela ociosa; cria backup e restaura em falha):

```bash
sudo python3 /opt/agent-office-3d/scripts/apply-team-when-idle.py
```

Estado da empresa: `/home/ubuntu/.agent-office-3d/software-house.json`
Token MCP: `/home/ubuntu/.agent-office-3d/software-house-token` (modo 0600)
Config ativa do runner: `/opt/agent-office-host/config/opencode/opencode.json`
Backups: `/opt/agent-office-3d/backups/software-house-pre-20261217` e `/opt/agent-office-3d/backups/team-*`

## 7. Pendências reais (não considerar a entrega encerrada)

1. **Service Desk SLAX** (projeto separado `servicedesk-slax`): backend/frontend em fila; a publicação aguarda aprovação do proprietário; há um comando amplo pendente (`node server.js` + `pkill -f "node server.js"`) que não foi aprovado automaticamente por poder atingir outros processos.
2. **Worktrees/isolamento de edição** por tarefa: evolução futura; hoje os agentes compartilham o diretório do projeto.
3. **3D por departamentos** foi substituído por decisão do proprietário por um escritório de 10 mesas **dinâmico**: equipe mínima permanente (1 coordenador + 2 analistas) sempre presente e os demais escolhendo escritório/home office, sem salas/ala departamental.

## 8. Limitações conhecidas

- O OpenCode 1.19.6 não suporta delegação nativa aninhada; a hierarquia é garantida pela orquestração/MCP.
- O custo em USD pode não ser preenchido pela NVIDIA; tokens são registrados quando disponíveis.
- O chat direto dos 22 funcionários permanece desativado por desenho; Alex é o canal do proprietário.
- O chat de um agente legado (ex.: Linus) fica bloqueado enquanto a própria sessão executa um turno; use **Interromper** ou **Perguntar ao Alex**.
- O projeto de validação é estático, sem servidor/porta próprios.

## 9. Conclusão

A AI Software House está implementada, publicada e **validada com um projeto real**. O proprietário já pode consultar status, pedir mudanças, aprovar/negar permissões, acompanhar tarefas e conversar com Alex.

A AI Software House está entregue e validada. O projeto Service Desk SLAX, adicional ao escopo da empresa, aguarda a decisão de publicação do proprietário; o comando amplo com `pkill` foi rejeitado por segurança.

## 10. Configuração do runner aplicada

Em 17/12/2026 02:5x UTC, na janela ociosa (0 sessões ativas, 0 pendências, 0 tarefas), o instalador seguro aplicou `c213979`: 30 agentes (23 da empresa + 6 legados + Alex), `softwarehouse_*: deny` global, permissões individuais dos 23 com `allow`, 13 prompts de home office, MCP `softwarehouse` conectado e 35 agentes reportados pelo runner. O backup/rollback permanece em `/opt/agent-office-3d/backups/software-house-pre-20261217`.

## 11. Política dinâmica de escritório/home office (17/12/2026 00:20 UTC)

- **Gestão no escritório:** Alex, Marina, Rafael, Sofia e Bruno permanecem sempre no escritório 3D.
- **Demais 20:** começam em home office e decidem via `softwarehouse_set_workplace` (`office`/`home`). Há até 5 vagas extras (total de 10 mesas).
- **Visibilidade:** os 23 funcionários da empresa são sempre exibidos, inclusive sob o filtro legado `servide-desk`; o caso que mostrava apenas Ada/Linus foi corrigido.
- **Home Office:** painel próprio no 3D com nome, estado e tarefa; sidebar/topbar/dashboard também mostram o status.
- **Runner:** configuração aplicada com a ferramenta `set_workplace` nos 23, prompts atualizados e 30 agentes configurados (35 reportados).
- **Testes:** 460 aprovados, 2 ignorados; imagem `software-house-20261217.11` saudável.

## 12. Correção de aprovação e escalonamento de revisão (17/12/2026 00:40 UTC)

- **Falha observada:** o Alex afirmou ter registrado a aprovação de publicação do proprietário, mas `apr_mxqw9p3z_12286b` continuava `pending`. A aprovação explícita dada no chat em 00:29 foi registrada pela operação com nota de auditoria.
- **Correção:** nova ferramenta `softwarehouse_decide_approval`, exclusiva do Alex, exige a confirmação explícita do proprietário e grava a decisão com `decidedBy: owner`; o prompt proíbe afirmar registro sem chamar a ferramenta e conferir o estado.
- **Revisão parada:** após 3 avisos sem decisão, o revisor da tarefa passa automaticamente para o gestor do revisor (Rafael → Marina → Alex), com `task.review_escalated`; o sistema não abandona mais a revisão em `lastError`.
- **Testes:** 15 testes no módulo Software House; cobertura de aprovação (Marina bloqueada, Alex autorizado) e escalonamento Rafael → Marina.

## 13. Aprovação herdada e promoção (17/12/2026 00:45 UTC)

- O Bruno criou três subtarefas de deploy que geraram três aprovações duplicadas, apesar da aprovação do pai `54d885`.
- Correção: subtarefas herdam a aprovação do ancestral (`approvalId` do pai), não criam nova aprovação; `request_approval` reutiliza a aprovação herdada.
- Tarefas de deploy/críticas que estavam em `waiting` só por aprovação são promovidas automaticamente para `ready` quando a aprovação é concedida, sem depender de ação manual da gestão.
- Teste adicionado: aprovação do pai → subtarefa herda → é promovida e despachada.

## 14. Correção do canal Alex contra respostas obsoletas (17/12/2026 01:20 UTC)

- **Problema:** o Alex respondeu às 01:12 com o estado das 00:36 (`reviewNudges: 3`, Rafael em `waiting`), apesar de `e36b62` já estar `done`, a revisão ter sido escalada para Marina e o Service Desk estar em deploy. A sessão persistente repetiu o contexto antigo sem chamar `get_state`; o runner ainda estava com o prompt/ferramenta anuais.
- **Correção:** a cada pergunta do proprietário no canal do Alex, o app envia um **snapshot operacional atual** (tarefas abertas, últimas entregas, aprovações, agentes ativos, últimos eventos) no campo `system` do OpenCode; a mensagem do usuário permanece limpa. O prompt do Alex proíbe reutilizar estados anteriores e exige `get_state` para detalhes.
- **Verificação:** testes do snapshot e da injeção `system`; `.14` publicado. O runner com `decide_approval` + snapshot será aplicado na janela ociosa.

## 15. Permitir tudo para os agentes e fluxo sem interrupções (17/12/2026 01:25 UTC)

- **Botão Permitir tudo** agora disponível aos 23 funcionários (antes só para sessões comuns): concede `fullAccess` revogável ao agente, aprova automaticamente esta e as próximas permissões e mostra o banner de acesso total com revogação. O chat direto dos 22 continua indisponível.
- **Fluxo automático:** os 5 agentes ativos do deploy do Service Desk (Marina, Rafael, Bruno, Felipe e Renata) receberam acesso total para executar o restante do deploy sem novas solicitações.
- **Retaguarda:** revisões escalam (Rafael → Marina), aprovações de publicação são herdadas e revisões/aprovações aprovadas são promovidas; o orquestrador segue até o fim do projeto.
- **Testes:** cobertura de `Allow everything` para funcionário, sem exposição de chat, e de `fullAccess` concedido/revogado para sessões de funcionários.

## 16. Snapshot do Alex no servidor (17/12/2026 01:30 UTC)

- O snapshot operacional do canal executivo passou para o servidor: se o cliente não enviar `system`, o Workbench monta o snapshot atual com o estado da Software House antes de chamar o OpenCode. Assim um navegador antigo/cache não faz o Alex repetir revisões já concluídas.
- O app continua enviando o mesmo snapshot; o servidor usa como fallback e valida o tamanho.
- Teste adicionado: sessão Alex recebe snapshot do servidor sem contexto do cliente.

## 17. Filtro de status do agente e correções de ambiente (17/12/2026 02:25 UTC)

- **Filtro de status** na sidebar: Disponível, Ocioso (disponível sem tarefa), Planejando, Trabalhando, Em reunião, Aguardando, Revisando, Testando, Bloqueado, Finalizado, Erro, Desconectado e Desconhecido. Aplica-se à lista, ao 3D, ao contador do topo e ao painel Home Office; “Limpar filtros” também limpa o status.
- **Service Desk:** o vhost público `sd.slax.com.br` ainda apontava para o app legado com login; o cutover para o novo proxy em 8443 foi feito às 05:17 UTC, com backup, `nginx -t` e reload. Verificado HTTP 200, título “Service Desk SLAX”, sem login, `/health` 200 e 18 chamados em `/api/tickets`.
- **Alex:** contexto de ambiente adicionado (runner/agentes na EC2, workspace real, `.pem` do Mac desnecessário, verificar `hostname`/`docker ps`/DNS/HTTP antes de afirmar que algo não está publicado).
- **Testes:** cobertura do filtro por estado e do derivado “Ocioso”.

## 18. Avisos de acesso total movidos para o topo (17/12/2026 02:35 UTC)

- Os banners “Acesso total ativo” não ficam mais empilhados sobre o 3D. O topo agora tem o botão **Avisos** com contador; o popover lista as sessões com acesso total, permite revogar e, para sessões comuns, abrir a conversa.
- Os cartões de **pedido de permissão** continuam na tela porque exigem decisão imediata.
- Testes atualizados: o aviso de acesso total é verificado na área de Avisos, e o “Permitir tudo” continua validado pelo request de `access`.

## 19. Separação de projetos e visibilidade dos agentes (17/12/2026 02:45 UTC)

- **Empresa separada:** os 23 da AI Software House agora só aparecem no filtro `software-house`; não entram em “Todos” nem nos projetos do usuário. “Central de projetos” também não é misturado no visão geral.
- **3D:** somente agentes ativos aparecem no escritório; ociosos/disponíveis ficam no painel/lista, não no piso.
- **Projetos criados:** `central-projetos` e `software-house` são internos e não aparecem na lista de projetos do Workbench; o “Site Legal”, que estava como subpasta do Central, virou projeto próprio `/workspace/site-legal`.
- **Chat do Alex:** rascunho persistido por conversa e histórico carregado até 300 mensagens; trocar de tela não perde o texto/histórico recente.

## 20. Deploy automático e motivo real de espera (17/12/2026 08:55 UTC)

- **Autorização permanente de deploy:** `settings.autoDeploy` (padrão ligado) faz o sistema registrar automaticamente a aprovação de publicação com o proprietário como decisor e nota de auditoria (“Aprovação automática: autorização permanente do proprietário para publicação (deploy automático)”). Alex e a equipe são instruídos a não pedir nova confirmação e seguir até o deploy após os testes; o proprietário pode desligar em Software House → Configurações.
- **Alvo de publicação:** o caminho registrado no projeto (`repo`/`url`) passa a ser permitido somente em tarefa de deploy autorizada; outros diretórios externos continuam proibidos. O projeto Aurora Coffee foi apontado para `/home/ubuntu/projects/site` e `https://coffee.slax.com.br`.
- **Motivo de espera:** `SHAgentStatus.waitingReason` e o `stateReason` do engine deixam de usar o rótulo genérico `software-house.permission`; mostram bloqueio (ex.: acesso negado), tarefas-filhas, aprovação pendente/rejeitada, dependências, revisão ou erro do provedor. A sidebar, o Home Office e o painel de detalhes exibem o motivo.
- **Testes:** novo caso de autoaprovação de deploy e de motivo real para agentes bloqueados/aguardando.

## 21. Correção do loop de revisão (17/12/2026 09:45 UTC)

- **Problema:** o `nudgeReviews` considerava o revisor “travado” quando a sessão estava ocupada e a tarefa de revisão não estava atribuída a ele; abortava o turno do revisor a cada 45s. Como a revisão e o chat do proprietário usam a mesma sessão do Alex, as mensagens do proprietário também apareciam como `Aborted` (`MessageAbortedError`).
- **Correção:** após enviar o prompt de revisão, o revisor tem uma janela de `reviewTurnMs` (padrão 5 min) para concluir o turno antes de qualquer handoff. O revisor do topo (sem gestor) continua recebendo a validação após o limite de três avisos, em vez de a tarefa ficar abandonada.
- **Testes:** novos casos garantem que um revisor ativo não é abortado e que o topo recebe nova validação.
