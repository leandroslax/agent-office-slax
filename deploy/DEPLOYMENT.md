# Agent Office 3D — EC2 + NVIDIA

## Chat de trabalho pela web — 16/12/2026

O botão **Chat de trabalho** agora cria projetos e sessões reais do OpenCode,
envia pedidos em Planejar/Executar, mostra histórico e resultados de ferramentas,
recebe aprovações/perguntas e permite interromper a execução.
Veja [como usar](../docs/work-chat.md).

- Imagem atual: `agent-office-3d:workbench-20261216`.
- Runner: `agent-office-3d-opencode-1`, OpenCode 1.19.6 em container separado,
  API privada em `127.0.0.1:14522`. Sem pastas de sistemas produtivos ou Docker socket.
- Modelo NVIDIA e credenciais do site preservados. Senha interna do runner em
  arquivo protegido no EC2, sem exportação para o Mac.
- Projetos: volume `agent-office-3d_work_projects`; histórico e estado do runner:
  `agent-office-3d_opencode_data`. Registro: `~ubuntu/.agent-office-3d/workbench.json`.
- O container Office compartilha somente a área de projetos e acessa a API
  interna com autenticação. O runner não recebe diretórios dos demais sistemas.
- Limites: até duas execuções simultâneas entre projetos; comandos pedem
  aprovação, com permitir uma vez/negar. As permissões são validadas por sessão.
- 396 testes aprovados e 2 ignorados; lint, TypeScript e build aprovados.
- Validação real em instância temporária: criou `prova.md` com
  `WEB_CHAT_ETAPA_1`; uma segunda mensagem na mesma sessão alterou para
  `WEB_CHAT_ETAPA_2`; o comando inofensivo `printf WEB_CHAT_BASH_OK` aguardou
  aprovação e completou após a resposta `once`.
- A atividade da execução foi recebida pelo monitor: OpenCode/NVIDIA real,
  ferramentas write/read/edit e `simulated: false`.
- Formulário publicado testado no Chrome: pedido enviado pela interface, resposta
  real `WEB_CHAT_BROWSER_OK`, histórico recuperado após recarregar, sem erros JavaScript.
- Permissões e perguntas de subagentes são aceitas somente depois de verificar
  a relação com a sessão raiz e o diretório do projeto, inclusive após reinício.
- Fonte e Compose anteriores preservados em `backups/before-workbench-*`.
  A imagem anterior `agent-office-3d:nvidia-20261216` foi mantida.

As seções abaixo registram a instalação inicial anterior ao chat de trabalho.

Substituição preparada e validada em 16/12/2026 para Leandro Santos.

## Instalação

- URL: https://office.slax.com.br
- Repositório: https://github.com/vitormenoli/agent-office-3d
- Base: `922afd8f4e34ec80b1d780f22f28bc10cc809b94`, versão 0.2.0, licença MIT.
- Fonte no EC2: `/opt/agent-office-3d`; branch `codex/nvidia-opencode`.
- Compose: `compose.ec2.yaml`; projeto `agent-office-3d`.
- Container: `agent-office-3d-office-1`; bind `127.0.0.1:14521`.
- Imagem: `agent-office-3d:nvidia-20261216`.
- HTTPS, certificado e usuário/senha foram preservados da publicação anterior.
- A raiz abre o escritório ao vivo. O modo de demonstração continua separado.

## NVIDIA e OpenCode

- OpenCode instalado: 1.19.6, em `/home/ubuntu/.opencode/bin/opencode`.
- Plugin: `/home/ubuntu/.config/opencode/plugins/agent-office.js`.
- Modelo: `nvidia/nemotron-3-ultra-550b-a55b`.
- Chave: arquivo existente `/home/ubuntu/.config/opencode/nvidia.key`, montado
  somente para leitura no container. A chave não foi exportada para o Mac.
- O OpenCode passou a referenciar esse arquivo protegido, substituindo a
  dependência de `NVIDIA_API_KEY` no ambiente. A configuração anterior ficou em
  `/home/ubuntu/.agent-office-3d/backups/` com acesso restrito.
- O chat usa metadados da atividade e seu próprio histórico. Não acessa a
  conversa original do terminal nem executa ferramentas. A interface explica
  esse limite em português e inglês.
- Hooks novos são carregados nas novas sessões do OpenCode. A sessão que já
  estava aberta antes da instalação não foi encerrada.

## Validação

- `npm run check`: lint, TypeScript, 388 testes aprovados, 2 ignorados e builds
  do aplicativo, servidor e GitHub Pages.
- Build e testes também executados em estágio Docker isolado no EC2.
- Plugin testado para sessões, subagentes, ferramentas, modelo e privacidade;
  mensagens, argumentos, resultados e chaves não entram no monitor.
- Sessão OpenCode real, com ferramentas negadas, respondeu `NVIDIA_OFFICE_OK`.
- O monitor registrou provedor `opencode`, modelo NVIDIA e `simulated: false`.
- Chat real respondeu `NVIDIA_CHAT_OK` pelo endpoint do novo serviço.
- Site público verificado no Chrome: raiz abre `#/office`, WebSocket conectado,
  uma sessão real do OpenCode presente e nenhuma exceção JavaScript.
- Autenticação externa: 401 sem login, 403 com Origin de outro domínio e 200
  pelo domínio autorizado. O endpoint de ingestão é bloqueado externamente.
- Container anterior parado após a troca; novo container saudável. Credenciais
  do site preservadas.
- Estado do monitor fica em memória conforme o projeto original; reiniciar
  limpa a visualização até novos eventos, sem apagar sessões do OpenCode.

## Preservação e retorno

A instalação anterior, suas notas e tarefas permanecem em `/opt/agents-office`
e nos volumes Docker `agents-office_office_data` e `agents-office_office_brain`.
Ela não foi misturada ao novo monitor, cujo formato e finalidade são diferentes.

Backups privados no EC2:

- `/opt/agent-office-3d/backups/agents-office-before-replacement.tar.gz`
- `/opt/agent-office-3d/backups/nginx-before-replacement.conf`

Para retornar à versão anterior, inicie seu Compose, restaure o proxy anterior,
execute `nginx -t` e recarregue o Nginx. Depois pare apenas o container novo.
Não remova os volumes antigos. Veja [uso e detalhes técnicos](../docs/nvidia-opencode.md).
