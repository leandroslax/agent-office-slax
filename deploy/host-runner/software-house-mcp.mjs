#!/usr/bin/env node
// Minimal MCP (stdio) bridge for the AI Software House operational tools.
// OpenCode spawns this process; it forwards tool calls to the Agent Office API.
import fs from 'node:fs';
import readline from 'node:readline';

const arg = (name, fallback) => {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
};
const url = arg('--url', 'http://127.0.0.1:14521/api/software-house/mcp');
const tokenFile = arg('--token-file', '/home/ubuntu/.agent-office-3d/software-house-token');
const protocolDefault = '2024-11-05';
const agentSchema = { type: 'string', description: 'Seu ID operacional na empresa (ex.: alex, marina, rafael, lucas). Obrigatório.' };
const tool = (name, description, properties, required = []) => ({
  name, description,
  inputSchema: { type: 'object', properties: { agent: agentSchema, ...properties }, required: ['agent', ...required], additionalProperties: false },
});
const tools = [
  tool('get_state', 'Consulta o estado real da empresa: projetos, tarefas, agentes, status, bloqueios, aprovações, decisões e consumo. Use antes de qualquer afirmação operacional.', {
    projectId: { type: 'string', description: 'Filtra o estado por um projeto.' },
  }),
  tool('get_project', 'Retorna um projeto e todas as suas tarefas.', {
    projectId: { type: 'string', description: 'ID do projeto.' },
  }, ['projectId']),
  tool('create_project', 'Cria um projeto no workspace da empresa. Somente Alex pode usar.', {
    name: { type: 'string', description: 'Nome curto do projeto (letras, números, hífen).' },
    title: { type: 'string', description: 'Título do projeto.' },
    brief: { type: 'string', description: 'Pedido, objetivo, escopo e restrições.' },
    priority: { type: 'string', enum: ['low', 'normal', 'high', 'urgent'] },
  }, ['title']),
  tool('update_project', 'Atualiza dados operacionais do projeto (repositório, URL, containers, portas, comandos, entregáveis, status). Use status completed somente quando todas as tarefas estiverem concluídas.', {
    projectId: { type: 'string' }, status: { type: 'string', enum: ['active', 'paused', 'completed', 'archived'] },
    title: { type: 'string' }, brief: { type: 'string' }, priority: { type: 'string', enum: ['low', 'normal', 'high', 'urgent'] },
    repo: { type: 'string' }, url: { type: 'string' }, containers: { type: 'array', items: { type: 'string' } },
    ports: { type: 'array', items: { type: 'string' } }, start: { type: 'string' }, stop: { type: 'string' }, restart: { type: 'string' },
    deliverables: { type: 'array', items: { type: 'string' } }, notes: { type: 'string' },
  }, ['projectId']),
  tool('create_task', 'Cria uma tarefa para um subordinado direto. Gestores devem criar tarefas-filhas com parentId igual à tarefa-mãe em execução. Tarefas de deploy exigem aprovação humana automaticamente.', {
    projectId: { type: 'string' }, title: { type: 'string' }, description: { type: 'string' }, phase: {
      type: 'string', enum: ['intake', 'requirements', 'scope', 'backlog', 'architecture', 'design', 'build', 'integration', 'review', 'test', 'security', 'deploy', 'postdeploy', 'docs', 'delivery'],
    }, assigneeId: { type: 'string', description: 'ID do subordinado direto responsável.' }, priority: { type: 'string', enum: ['low', 'normal', 'high', 'urgent'] },
    parentId: { type: 'string' }, dependencies: { type: 'array', items: { type: 'string' } }, acceptance: { type: 'array', items: { type: 'string' } },
    focus: { type: 'string' }, status: { type: 'string', enum: ['backlog', 'ready'] }, requiresApproval: { type: 'boolean' },
  }, ['projectId', 'title', 'phase', 'assigneeId']),
  tool('update_task', 'Atualiza o andamento de uma tarefa (bloqueio, foco etc.). Use status blocked com blockedReason. Não use para concluir: use complete_task; não use para aprovar: use approve_task.', {
    taskId: { type: 'string' }, status: { type: 'string', enum: ['backlog', 'ready', 'in_progress', 'waiting', 'blocked', 'cancelled'] },
    blockedReason: { type: 'string' }, focus: { type: 'string' },
    checkpoint: { type: 'string', description: 'Estado consistente para retomada: o que já está pronto/verificado e o próximo passo. Use antes de pausar ou ao receber retry.' },
    progress: { type: 'number', minimum: 0, maximum: 100, description: 'Percentual real de conclusão da tarefa (0 a 100). Informe nos marcos; complete_task implica 100.' },
  }, ['taskId']),
  tool('complete_task', 'Envia sua tarefa para revisão com resumo e evidências verificáveis. Seu gestor valida; você não pode marcar done. Informe arquivos, comandos, testes, URLs ou artefatos.', {
    taskId: { type: 'string' }, summary: { type: 'string' }, evidence: {
      type: 'object', properties: {
        files: { type: 'array', items: { type: 'string' } }, artifacts: { type: 'array', items: { type: 'string' } },
        urls: { type: 'array', items: { type: 'string' } }, commands: { type: 'array', items: { type: 'string' } },
        tests: { type: 'array', items: { type: 'object', properties: { command: { type: 'string' }, result: { type: 'string', enum: ['passed', 'failed', 'partial'] }, summary: { type: 'string' } } } },
        notes: { type: 'string' },
      },
    },
  }, ['taskId', 'summary']),
  tool('approve_task', 'Valida uma tarefa em revisão. Somente o gestor responsável. Aprove apenas depois de ler evidências e testes. Ao rejeitar, explique o motivo.', {
    taskId: { type: 'string' }, decision: { type: 'string', enum: ['approve', 'reject'] }, note: { type: 'string' },
  }, ['taskId', 'decision']),
  tool('request_approval', 'Solicita aprovação humana do proprietário para publicação, ação destrutiva ou alteração externa. Não execute a ação antes de aprovada.', {
    action: { type: 'string' }, reason: { type: 'string' }, projectId: { type: 'string' }, taskId: { type: 'string' },
  }, ['action', 'reason']),
  tool('decide_approval', 'Registra a decisão do proprietário sobre uma aprovação pendente. Só Alex, e somente depois de o proprietário confirmar explicitamente no chat. Nunca chame antes da confirmação; após chamar, confira o resultado com get_state antes de afirmar que registrou.', { approvalId: { type: 'string' }, decision: { type: 'string', enum: ['approved', 'rejected'] }, ownerConfirmation: { type: 'string' }, note: { type: 'string' } }, ['approvalId', 'decision', 'ownerConfirmation']),
  tool('record_decision', 'Registra uma decisão técnica ou de produto relevante.', {
    projectId: { type: 'string' }, taskId: { type: 'string' }, title: { type: 'string' }, rationale: { type: 'string' },
  }, ['title', 'rationale']),
  tool('record_test', 'Registra o resultado real de um teste.', {
    taskId: { type: 'string' }, projectId: { type: 'string' }, command: { type: 'string' }, result: { type: 'string', enum: ['passed', 'failed', 'partial'] }, summary: { type: 'string' },
  }, ['result', 'summary']),
  tool('record_artifact', 'Registra um arquivo, URL, container, porta, comando ou entregável do projeto/tarefa.', {
    taskId: { type: 'string' }, projectId: { type: 'string' }, kind: { type: 'string', enum: ['file', 'artifact', 'url', 'command', 'container', 'port', 'deliverable', 'note'] }, value: { type: 'string' }, label: { type: 'string' },
  }, ['kind', 'value']),
  tool('set_workplace', 'Use office para uma visita ao lounge (agente ocioso, até 2 no lounge) ou home para voltar. Quem está atuando fica no escritório automaticamente; home office só quando as 10 mesas estão ocupadas.', { workplace: { type: 'string', enum: ['office', 'home'] } }, ['workplace']),
  tool('get_usage', 'Consulta o consumo acumulado de tokens e custo, por agente e total.', {}),
];

const send = (message) => {
  process.stdout.write(`${JSON.stringify(message)}\n`);
};
const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });

async function callTool(name, args) {
  if (!tools.some((item) => item.name === name)) throw new Error(`Ferramenta desconhecida: ${name}`);
  const token = fs.readFileSync(tokenFile, 'utf8').trim();
  if (token.length < 32) throw new Error('Token local da Software House ausente.');
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-agent-office-software-house': token },
    body: JSON.stringify({ tool: name, args: args || {} }),
    signal: AbortSignal.timeout(45_000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || `A Software House respondeu ${response.status}.`);
  return data?.result;
}

async function handle(message) {
  const { id, method, params } = message;
  if (method === 'initialize') {
    return reply(id, {
      protocolVersion: typeof params?.protocolVersion === 'string' ? params.protocolVersion : protocolDefault,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'softwarehouse', version: '1.0.0' },
      instructions: 'Ferramentas da AI Software House. Use o seu ID no campo agent. Consulte o estado real antes de afirmar qualquer operação.',
    });
  }
  if (method === 'ping') return reply(id, {});
  if (method === 'tools/list') return reply(id, { tools });
  if (method === 'tools/call') {
    try {
      const result = await callTool(params?.name, params?.arguments || {});
      return reply(id, { content: [{ type: 'text', text: JSON.stringify(result ?? null) }], isError: false });
    } catch (error) {
      return reply(id, { content: [{ type: 'text', text: JSON.stringify({ error: error instanceof Error ? error.message : 'Falha na ferramenta.' }) }], isError: true });
    }
  }
  if (method === 'notifications/initialized' || method === 'notifications/cancelled') return;
  if (method === 'resources/list') return reply(id, { resources: [] });
  if (method === 'prompts/list') return reply(id, { prompts: [] });
  if (id !== undefined) fail(id, -32601, `Método não suportado: ${String(method)}`);
}

const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
lines.on('line', (line) => {
  if (!line.trim()) return;
  let message;
  try { message = JSON.parse(line); } catch { return; }
  void handle(message).catch((error) => {
    if (message.id !== undefined) fail(message.id, -32603, error instanceof Error ? error.message : 'Erro interno.');
  });
});
process.on('SIGTERM', () => process.exit(0));
process.on('SIGINT', () => process.exit(0));
