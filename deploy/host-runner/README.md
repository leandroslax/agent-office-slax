# Runner OpenCode no host

Esta é a execução usada na EC2: OpenCode, fila NVIDIA e ferramentas rodam como
o usuário `ubuntu` no host Linux, fora do container do runner. O Agent Office
continua em container, mas o workbench aponta para `127.0.0.1:14522`.

Arquivos:
- `opencode.json`: config do OpenCode com NVIDIA via fila local e
  `external_directory: ask`.
- `runner-entry.mjs`: inicia a fila NVIDIA (4097) e o OpenCode (14522).
- `agent-office-runner.service`: unidade systemd.

Diretórios de runtime:
- `/workspace`: projetos e oficina do workbench.
- `/opt/agent-office-host/config/opencode`: config instalada.
- `/opt/agent-office-host/data/opencode`: banco e histórico do OpenCode.
- `/opt/agent-office-host/state` e `/opt/agent-office-host/cache`.

A configuração de permissão mantém `bash` e `external_directory` como `ask`.
O recurso **Permitir tudo** do Agent Office aprova esses pedidos automaticamente
para a sessão principal e seus subagentes. Como o processo roda no host como
`ubuntu`, essas aprovações podem executar comandos e alterar arquivos fora do
workspace. Mantenha o acesso total desligado quando não estiver publicando.
