# Código e backup do Slax Agent Office

Repositório privado: https://github.com/leandroslax/agent-office-slax

Esta versão deriva de https://github.com/vitormenoli/agent-office-3d.
A licença MIT e os créditos originais permanecem no projeto. O remoto `upstream`
aponta para o original e `origin` aponta para o repositório privado da Slax.

## Cópias

- Mac: `/Users/leandrosantos/Documents/ChatGPT/AgentsOffice/agent-office-3d`.
- EC2: `/opt/agent-office-3d`.
- GitHub: branch `main`; a branch de trabalho `codex/web-opencode-chat` também é preservada.
- Arquivos locais de recuperação: pasta `backups/`, ignorada pelo Git.

A publicação inicial foi conferida comparando SHA-256 de todos os arquivos
versionados entre Mac e EC2. O commit Git identifica a versão de cada cópia.
Builds, dependências e arquivos de execução são específicos de cada máquina.

## Recuperar o código

Com acesso à conta do GitHub:

```sh
gh repo clone leandroslax/agent-office-slax
cd agent-office-slax
npm ci
npm run build
```

Sem GitHub, use o arquivo `.bundle` salvo no Mac:

```sh
git clone /caminho/office-COMMIT.bundle agent-office-restaurado
cd agent-office-restaurado
git switch main
npm ci
npm run build
```

O `.tar.gz` guarda os arquivos do código; o `.bundle` guarda também o histórico
Git. O arquivo `.sha256` permite conferir a integridade dos dois.

## Atualizações futuras

Faça as alterações na cópia do Mac, valide, faça commit e envie para `origin`.
Publique no EC2 a mesma revisão e confira `git rev-parse HEAD` nas duas máquinas.
Se uma alteração for feita diretamente no EC2, traga-a para o Mac e confira os
arquivos antes de criar o próximo commit. Não há sincronização automática que
sobrescreva alterações locais ou tarefas em execução.

## Dados de execução

Senhas, chaves NVIDIA, arquivos `.env`, projetos criados pelos usuários e o banco
de conversas do OpenCode não fazem parte deste backup do código. Permanecem nos
respectivos diretórios protegidos do servidor. A restauração completa do serviço
também depende desses dados e das credenciais. Veja `deploy/DEPLOYMENT.md` e
`deploy/host-runner/` para a configuração da publicação.
