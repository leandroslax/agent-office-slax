# Chat de trabalho pela web

No escritório, use **Chat de trabalho** na barra superior. Esse é o chat que
envia pedidos para uma sessão real do OpenCode usando a API NVIDIA.

1. Digite um nome como `site-da-empresa` e clique em **Criar projeto**.
2. Escolha **Planejar** para conversar sobre a solução ou **Executar** para
   criar e editar arquivos do projeto.
3. Escreva o pedido e clique em **Enviar**. Enter envia; Shift+Enter quebra linha.
4. Acompanhe a resposta e abra os detalhes das ferramentas para ver seus
   resultados. O agente também aparece no escritório 3D enquanto trabalha.
5. Quando houver uma permissão, confira o comando e escolha **Permitir**,
   **Permitir tudo** ou **Negar**. **Permitir** libera só aquela execução.
   **Permitir tudo** ativa o acesso total da sessão principal e dos seus
   subagentes até você revogar. Perguntas do agente podem ser respondidas no
   próprio painel.
6. Continue enviando mensagens na mesma conversa para pedir ajustes. Use
   **Nova conversa** para começar outro contexto no mesmo projeto.

**Interromper** pede ao OpenCode que pare a tarefa atual. Fechar o painel ou o
navegador não interrompe o trabalho: volte à conversa para acompanhar o resultado.
Projetos, arquivos e histórico são persistidos no EC2 e continuam disponíveis
após reiniciar o site.

Exemplo de primeiro pedido:

> Crie uma página inicial para minha empresa. Primeiro faça uma versão simples,
> explique quais arquivos criou e como posso testar.

Os projetos desse chat ficam em uma área própria, separada dos sistemas já
publicados no servidor. Para trabalhar em um repositório, crie um projeto e peça
ao OpenCode que clone o repositório dentro dele; aprove o comando quando solicitado.

## Conversa real e tela principal

O botão **Conversar** de um agente gerenciado pelo Chat de trabalho abre a
conversa real da sessão principal do OpenCode. Nela é possível ver o histórico,
pedir status, enviar o próximo pedido, interromper, responder perguntas e aprovar
permissões. Subagentes compartilham a conversa e as permissões do agente
principal; não é preciso abrir um chat para cada subagente.

As mesmas solicitações de permissão aparecem na tela principal, sobre o escritório
3D, com **Permitir**, **Permitir tudo** e **Negar** quando a sessão ainda não está
com acesso total. Enquanto o acesso total estiver ativo, ele fica visível na
conversa e na tela principal, com o botão para revogar.

- **Permitir** responde `once` ao OpenCode e vale só para aquela solicitação.
- **Permitir tudo** ativa o acesso total da sessão raiz: qualquer permissão futura
  do agente principal e dos subagentes é aprovada automaticamente. O estado é
  salvo no registro da sessão e continua valendo após recarregar a página.
- Enquanto o acesso total estiver ativo, os botões individuais de permissão ficam
  ocultos e um **Negar** avulso é recusado pelo servidor. Revogue o acesso total
  antes de negar uma solicitação específica.
- **Revogar acesso total** desliga essa aprovação automática imediatamente. Como o
  Agent Office responde `once` a cada pedido (sem usar o `always` persistente do
  OpenCode), as próximas solicitações voltam a aparecer.
- O acesso total nunca responde perguntas: só permissões de ferramenta. Perguntas
  continuam exigindo uma resposta explícita.
- O Chat de trabalho continua disponível para criar projetos, escolher conversas
  e consultar o histórico completo com os detalhes das ferramentas.

Para agentes OpenCode que não pertencem a uma sessão gerenciada pelo Chat de
trabalho (por exemplo, uma sessão aberta só no terminal), **Conversar** mantém o
chat de observação pela NVIDIA. Para executar trabalho e alterar arquivos nesses
casos, use o Chat de trabalho.

## Operação técnica

- Runner OpenCode 1.19.6 em container próprio, sem diretórios dos sistemas
  produtivos e sem acesso ao socket Docker.
- API do runner somente em `127.0.0.1:14522`, com senha interna protegida.
- O site encaminha somente as operações necessárias a projetos e sessões
  registrados pelo chat; não oferece um proxy aberto para a API OpenCode.
- Mutação exige token por execução, JSON e a verificação de Origin já usada
  pelo site. O login HTTPS existente permanece obrigatório.
- Pastas são limitadas a `/workspace/<nome-validado>`, sem atalhos por symlinks.
- Permissões e perguntas só podem ser respondidas quando pertencem à sessão raiz
  selecionada ou a um subagente comprovadamente ligado a ela no mesmo diretório.
  **Permitir** responde `once`; **Permitir tudo** salva a marca
  `fullAccess` no registro da sessão e o servidor aprova automaticamente, com
  `once`, as permissões futuras do agente principal e dos subagentes até a
  revogação. Enquanto `fullAccess` está ativo, os controles avulsos ficam ocultos
  e `reject` é recusado com HTTP 409. Perguntas nunca são aprovadas automaticamente. Como a aprovação
  automática é feita pelo Agent Office, ela só continua com o serviço no ar;
  isso preserva o botão de revogação.
- NVIDIA usa a chave existente, montada somente para leitura. Nenhuma senha
  interna ou chave é enviada ao navegador.
- Limites do runner: 1 CPU, 1,5 GiB e 256 processos. Até duas sessões podem
  estar executando trabalho ao mesmo tempo.
- Volumes: `agent-office-3d_work_projects` (arquivos) e
  `agent-office-3d_opencode_data` (histórico e estado OpenCode).
- Registro do painel: `/home/ubuntu/.agent-office-3d/workbench.json`.
- Eventos do runner são lidos por SSE e convertidos para o monitor. O feed 3D
  recebe apenas estados e nomes de ferramentas/modelo, sem conteúdo dos pedidos
  ou resultados. O histórico completo fica no chat autenticado.

Operação:

```sh
cd /opt/agent-office-3d
sudo docker compose -p agent-office-3d -f compose.ec2.yaml ps
sudo docker compose -p agent-office-3d -f compose.ec2.yaml logs --tail 100 office opencode
sudo docker compose -p agent-office-3d -f compose.ec2.yaml up -d --build
```

Faça backup dos dois volumes e do registro antes de atualizações. Não execute
`down -v`, pois apaga arquivos e histórico. O backup da versão anterior ao chat
está em `/opt/agent-office-3d/backups/before-workbench-*`.
