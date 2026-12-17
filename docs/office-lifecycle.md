# Projetos, personagens e sugestões

## Concluir e arquivar

Concluir uma resposta do OpenCode não conclui automaticamente todo o projeto.
Quando terminar, abra **Chat de trabalho**, selecione o projeto e clique em
**Arquivar projeto concluído**. O arquivamento só ocorre quando não há tarefas,
permissões ou perguntas pendentes. Ele revoga o acesso total daquele projeto,
oculta seus agentes e mantém os arquivos e as conversas.

Para voltar, marque **Mostrar arquivados**, selecione o projeto e clique em
**Restaurar projeto**. Enquanto arquivado, seu histórico pode ser consultado,
mas novos pedidos e novas conversas ficam bloqueados.

O filtro Projeto vale para a sala 3D, lista e contador. Todos mostra os projetos
não arquivados. Ao abrir o Office, é selecionado o projeto ativo com a conversa
mais recente. Escolher um projeto no Chat de trabalho também seleciona sua sala.
Permissões pendentes continuam visíveis mesmo quando pertencem a outro projeto.

## Lazer e saída

Personagens disponíveis ou que terminaram o trabalho podem passear, descansar,
ler, jogar fliperama ou pingue-pongue. Cada personagem tem uma escolha visual
estável: alguns saem após 30–60 segundos; outros ficam por 2–5 minutos e depois
vão embora. A animação de saída pode levar mais alguns segundos. Agentes com
trabalho, erro ou permissão pendente não saem por essa rotina.

A saída tira somente o personagem da sala. Sua sessão continua na lista e o
histórico fica salvo. Uma nova atividade real faz o personagem retornar. A
escolha de lazer é uma simulação local e não consome chamadas NVIDIA. Um navegador
em segundo plano pode pausar as animações.

## Ideia do dia

O botão **Ideia do dia**, no topo, mostra até uma nova proposta diária. Com a
opção automática ligada, o Office pesquisa às **09h de São Paulo**; se o serviço
estiver desligado, tenta após a próxima inicialização nesse mesmo dia. A geração
aguarda as tarefas do OpenCode. Há também o botão para pesquisar a ideia de hoje,
sem gerar uma segunda proposta caso ela já esteja salva.

As fontes são destaques recentes do [Hacker News](https://github.com/HackerNews/API)
e [repositórios novos do GitHub](https://docs.github.com/en/rest/search/search#search-repositories)
com estrelas. Esses sinais abrangem tecnologia, não toda a internet, e não provam
demanda comercial. A NVIDIA prepara oportunidade, público, MVP e uma forma de
validar a demanda. Os links e a data de coleta ficam junto da sugestão.

A rotina não cria projetos, não executa comandos nem publica aplicações. Use
**Copiar briefing para um projeto**, abra Chat de trabalho e decida se deseja
planejar ou executar. O histórico guarda até 30 sugestões. A rotina pode ser
pausada pelo checkbox de sugestão automática.

Em falhas de rede ou da NVIDIA, não é exibida uma ideia inventada. O serviço
mostra o problema e limita a três tentativas por dia, com pelo menos uma hora
entre tentativas automáticas. Uma tentativa manual pode antecipar a espera,
respeitando o mesmo limite total de três por dia. O estado fica no EC2 em `~ubuntu/.agent-office-3d/daily-ideas.json`;
é um dado de execução, fora do repositório de código.
