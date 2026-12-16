# Integração OpenCode + NVIDIA

Adaptação para a instalação de Leandro Santos em `office.slax.com.br`.

O Agent Office 3D monitora agentes de programação reais. Ele não contém os
departamentos nem o executor de tarefas do projeto anteriormente instalado.
O adaptador OpenCode mostra sessões, subagentes, atividade de ferramentas,
solicitações de permissão, conclusão e falhas recebidas do OpenCode.

## Como usar

Na EC2, abra uma nova sessão do OpenCode em um projeto:

```sh
cd /caminho/do/projeto
/home/ubuntu/.opencode/bin/opencode
```

A configuração existente do OpenCode escolhe o modelo NVIDIA. O plugin em
`~/.config/opencode/plugins/agent-office.js` é carregado nas novas sessões.
Sessões que já estavam abertas antes da instalação podem precisar ser reabertas
pelo usuário para carregar o plugin; o processo atual não é interrompido.

Abra o escritório no navegador. O modo ao vivo mostra apenas eventos reais,
enquanto o modo de demonstração permanece explicitamente identificado.
Você pode selecionar um agente e usar **Conversar**, ou entrar no escritório
com **F**, aproximar-se dele e pressionar **E**.

Para sessões criadas pelo **Chat de trabalho**, **Conversar** abre a conversa
real da sessão principal do OpenCode: envia mensagens, mostra o histórico e
permite aprovar permissões (inclusive **Permitir tudo** para a sessão principal e
seus subagentes, com revogação). Enquanto o acesso total estiver ativo, ele fica
visível na conversa e na tela principal. Veja
[como usar](../docs/work-chat.md#conversa-real-e-tela-principal).

## Chat NVIDIA para sessões sem workbench

Para uma sessão `opencode` que não pertence ao Chat de trabalho (por exemplo,
aberta apenas no terminal), **Conversar** usa o chat de observação pela NVIDIA.
Ele envia à API NVIDIA somente a mensagem, as últimas oito mensagens do próprio
chat e os metadados de atividade do agente.
Ele **não** recupera a conversa original do terminal, não lê arquivos, não
executa comandos e não envia instruções ao agente em execução. A interface
informa essa diferença em português e inglês.

O modelo é definido por `NVIDIA_MODEL`. A chave pode vir de `NVIDIA_API_KEY_FILE`
(preferido) ou `NVIDIA_API_KEY`. No EC2, o arquivo NVIDIA já existente é montado
somente para leitura. A chave não é compilada no frontend, incluída na imagem
nem copiada para o Mac. O Nemotron Ultra usa `enable_thinking: false` no chat
para responder dentro do limite curto; a configuração do OpenCode permanece
independente.

O chat limita a resposta, aplica timeout de três minutos e aceita cancelamento.
Falhas temporárias recebem no máximo duas novas tentativas. Corpos de erro do
provedor não são enviados ao navegador. As mensagens de chat consomem a cota
da mesma chave NVIDIA dos seus outros projetos.

## Telemetria e segurança

O plugin usa os hooks de OpenCode 1.19.6: `event`, `chat.message`,
`tool.execute.before` e `tool.execute.after`. Não transmite prompts, conteúdo
de arquivos, comandos, argumentos, resultados de ferramentas, títulos derivados
de prompts ou mensagens de erro brutas. O serviço revalida os campos aceitos
usando as regras do normalizador original, com o provedor `opencode`.

O envio é não bloqueante, tem timeout de um segundo e limite de requisições em
andamento. Se o escritório estiver parado, o trabalho no OpenCode continua.
Os estados derivam de eventos reais: não são criadas tarefas ou sessões falsas.

O servidor escuta somente em `127.0.0.1:14521`. O Nginx é a única entrada pública,
exige a senha existente, permite somente Origin vazio ou o domínio autorizado,
encaminha WebSocket e bloqueia `/api/events/` externamente. Depois de verificar
Origin, o proxy reescreve Host/Origin para a origem loopback que o servidor
valida. Os hooks enviam diretamente para loopback com um token privado.

Por padrão do projeto, o estado do monitor fica em memória. Reiniciar o serviço
limpa a visualização até receber novos eventos; isso não apaga as sessões do
OpenCode. O histórico do Chat de trabalho e da conversa real fica persistido no
serviço OpenCode do host, em `/opt/agent-office-host/data/opencode`. O histórico
do chat de observação NVIDIA continua somente na aba do navegador.

## Operação

```sh
cd /opt/agent-office-3d
sudo systemctl status agent-office-runner.service
sudo journalctl -u agent-office-runner.service -n 100 --no-pager
sudo docker compose -p agent-office-3d -f compose.ec2.yaml ps
sudo docker compose -p agent-office-3d -f compose.ec2.yaml logs --tail 100 office
sudo docker compose -p agent-office-3d -f compose.ec2.yaml up -d --build
```

O OpenCode de trabalho roda no host como serviço systemd, com a fila NVIDIA
privada em `127.0.0.1:4097`. O container do Agent Office usa 1 CPU, até 768 MiB e
reinício automático. A configuração local com o token e `chat: true` fica em
`/home/ubuntu/.agent-office-3d/config.json`.
Não imprima nem compartilhe esse arquivo. Backups e segredos são excluídos do
contexto de build e do Git.

## Retorno à versão anterior

O projeto anterior permanece em `/opt/agents-office`, com os volumes Docker e
um backup privado da fonte. O proxy anterior está em
`/opt/agent-office-3d/backups/nginx-before-replacement.conf`.
Para retornar, inicie o Compose anterior, restaure esse arquivo no site
`office.slax.com.br`, execute `nginx -t` e recarregue o Nginx. Pare apenas o novo
container após verificar a restauração. Não remova os volumes antigos.
