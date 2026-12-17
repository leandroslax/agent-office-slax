# Central e equipe da Slax

> A Central de projetos e a equipe de 6 papéis continuam disponíveis. A **AI Software House** é uma camada separada com 23 funcionários nomeados, hierarquia, quadro de tarefas, aprovações e dashboard próprios. O canal executivo com o proprietário é o chat com **Alex**; a Central continua sendo o hub de produto e escopo. Veja [AI Software House](software-house.md), o [catálogo dos 23 agentes](AGENTES.md) e o [estado atual](STATUS.md).

Use **Central de projetos**, no topo do Office, para conversar com o especialista
em projetos e produto. O botão sempre reabre a mesma sessão; não cria um novo
coordenador a cada clique. O histórico da Central fica salvo no OpenCode.

| Perfil | Responsabilidade |
| --- | --- |
| Projetos e produto | Problema, público, viabilidade, escopo, prioridades e backlog entre projetos. |
| Coordenação técnica | Arquitetura, dependências, delegação e integração dentro de um projeto. |
| Frontend e experiência | Interface, acessibilidade, formulários e integração com APIs. |
| Backend e dados | APIs, regras de negócio, autorização e persistência. |
| QA e qualidade | Critérios de aceite, testes, regressões e evidências. |
| DevOps e operação | Ambientes, publicação, observabilidade, backup e recuperação. |

## Da ideia à execução

1. Abra a Central e explique o problema, ou peça para avaliar a ideia do dia.
2. A Central consulta as sugestões já salvas quando necessário e prepara um
   briefing: objetivo, público, MVP, prioridades e critérios de aceite.
3. Copie o briefing. No Chat de trabalho, crie ou selecione o projeto de destino
   e envie o pedido em Executar para sua coordenação técnica.
4. A coordenação técnica aciona somente os especialistas necessários, integra
   os resultados e apresenta o que foi validado e o que falta.

A Central não implementa nem publica: ela organiza o portfólio, sem misturar os
arquivos de projetos diferentes. Em sua conversa, o modo **Analisar com Projetos**
usa o perfil especializado de produto. Planejar continua sem alteração de arquivos.

## Sessões e nomes

Os perfis da equipe são permanentes na configuração. As sessões dos especialistas
são criadas por tarefa/projeto; não são funcionários globais compartilhando todos
os contextos. O coordenador é orientado a reutilizar o task_id de um especialista
na mesma conversa e a não lançar vários agentes para a mesma função sem necessidade.
Nova conversa pode precisar de uma nova sessão de especialista.

O papel é mostrado a partir dos metadados reais do OpenCode, sem adivinhar a função
pelo nome do personagem. Conversar diretamente com um especialista retoma seu
próprio perfil e histórico. Nomes e aparência personalizados continuam salvos
para seu identificador, separados do papel técnico.

Projetos pequenos podem ser resolvidos pela coordenação sem abrir quatro agentes.
Os especialistas não criam novos subagentes; a equipe usa a fila NVIDIA existente.
O acesso total continua sendo uma escolha da sessão no Office e não é concedido
pela criação da Central ou dos perfis.
