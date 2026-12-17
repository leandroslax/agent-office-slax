// Build the OpenCode agent entries for the 23-agent AI Software House.
// Source: shared/software-house.json + deploy/host-runner/software-house-base.md.
// Target: deploy/host-runner/opencode.json (all existing agents are preserved).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'shared/software-house.json'), 'utf8'));
const basePrompt = fs.readFileSync(path.join(root, 'deploy/host-runner/software-house-base.md'), 'utf8').trim();
const target = path.join(root, 'deploy/host-runner/opencode.json');
const check = process.argv.includes('--check');

if (!catalog || !Array.isArray(catalog.agents) || catalog.agents.length !== 23) {
  throw new Error(`Software House catalog must contain 23 agents; got ${catalog?.agents?.length}`);
}
const agents = catalog.agents;
const byId = Object.fromEntries(agents.map((agent) => [agent.id, agent]));
for (const agent of agents) {
  if (!agent.id || !agent.name || !agent.role || !agent.department || !agent.managerId && agent.id !== 'alex' || agent.id === 'alex' && agent.managerId !== null) {
    throw new Error(`Invalid Software House agent: ${JSON.stringify(agent.id)}`);
  }
  if (agent.managerId && !byId[agent.managerId]) throw new Error(`${agent.id} has missing manager ${agent.managerId}`);
  if (agent.managerId === agent.id) throw new Error(`${agent.id} cannot manage itself`);
}
const departments = {
  executive: 'Diretoria executiva',
  'project-management': 'Gerenciamento de projetos',
  'product-design': 'Produto e design',
  engineering: 'Engenharia de software',
  'quality-security': 'Qualidade e segurança',
  'infrastructure-ops': 'Infraestrutura e operações',
};
const departmentColors = {
  executive: '#f6c177', 'project-management': '#7dd3fc', 'product-design': '#f472b6',
  engineering: '#60a5fa', 'quality-security': '#34d399', 'infrastructure-ops': '#a78bfa',
};

function reports(id) {
  return agents.filter((agent) => agent.managerId === id);
}

function prompt(agent) {
  const manager = agent.managerId ? byId[agent.managerId] : undefined;
  const directReports = reports(agent.id);
  const bullets = (items) => items.filter(Boolean).map((item) => `- ${item}`).join('\n');
  const team = agents
    .map((item) => `- ${item.id} — ${item.name}, ${item.role} (${departments[item.department]}); gestor: ${item.managerId ? `${byId[item.managerId].name} (${item.managerId})` : 'CEO'}`)
    .join('\n');
  return [
    `# Identidade`,
    `Você é **${agent.name}**, **${agent.role}**, da área de ${departments[agent.department]} da AI Software House. Seu ID operacional é \`${agent.id}\`.`,
    'Local de trabalho: **quem está atuando vai para o escritório 3D** (até 10 mesas); se as mesas acabarem, fica em home office. Ocioso, você fica em casa, mas pode usar `softwarehouse_set_workplace` (`office`) para uma visita ao lounge (até 2 ociosos) ou `home` para voltar. Ao ser chamado, o sistema coloca você no escritório; sem chamado, a visita termina e você volta para casa. A presença aparece no escritório 3D e no painel Home Office.',
    manager ? `Seu gestor direto é **${manager.name}** (\`${manager.id}\`).` : `Você responde diretamente ao proprietário (CEO).`,
    directReports.length
      ? `Seus subordinados diretos são: ${directReports.map((item) => `**${item.name}** (\`${item.id}\`)`).join(', ')}.`
      : `Você não tem subordinados diretos.`,
    agent.id === 'alex' ? `Você é o único agente que conversa com o proprietário e consolida a entrega executiva.` : `O proprietário conversa apenas com Alex. Seu canal para prioridades e impedimentos é o seu gestor direto.`,
    ``,
    `# Papel`,
    agent.role,
    bullets(agent.responsibilities),
    ``,
    `# Competências`,
    bullets(agent.skills),
    ``,
    `# Limites de atuação`,
    bullets(agent.limits),
    ``,
    `# Instruções individuais`,
    agent.instructions,
    ``,
    `# Organização completa`,
    team,
    ``,
    basePrompt,
    ``,
    `# Lembrete final`,
    `Seu ID é \`${agent.id}\`. Use exatamente esse valor no campo \`agent\` das ferramentas softwarehouse_*. Não invente dados operacionais e não marque sua própria tarefa como concluída.`,
  ].join('\n');
}

function permission(agent) {
  return {
    edit: agent.write ? 'allow' : 'deny',
    bash: agent.shell,
    task: 'deny',
    external_directory: 'deny',
    webfetch: agent.web ? 'allow' : 'ask',
    todowrite: 'allow',
    todoread: 'allow',
    'softwarehouse_*': 'allow',
  };
}

const current = JSON.parse(fs.readFileSync(target, 'utf8'));
const generated = {};
for (const agent of agents) {
  const isManager = agents.some((item) => item.managerId === agent.id);
  generated[agent.id] = {
    description: `${agent.role} — ${departments[agent.department]}. ${agent.managerId ? `Reporta a ${byId[agent.managerId].name}.` : 'Reporta ao CEO.'}${isManager ? ' Coordena equipe direta.' : ''}`,
    mode: agent.id === 'alex' ? 'primary' : 'subagent',
    hidden: agent.id !== 'alex',
    color: departmentColors[agent.department],
    steps: agent.id === 'alex' || isManager ? 48 : 32,
    prompt: prompt(agent),
    permission: permission(agent),
  };
}

const next = {
  ...current,
  // The company MCP must not surface in legacy build/plan/team sessions. The 23 employees override this per-agent.
  permission: { ...(current.permission || {}), 'softwarehouse_*': 'deny' },
  agent: { ...(current.agent || {}), ...generated },
  mcp: {
    ...(current.mcp || {}),
    softwarehouse: {
      type: 'local',
      command: [
        '/usr/bin/node',
        '/opt/agent-office-3d/deploy/host-runner/software-house-mcp.mjs',
        '--url', 'http://127.0.0.1:14521/api/software-house/mcp',
        '--token-file', '/home/ubuntu/.agent-office-3d/software-house-token',
      ],
      enabled: true,
      timeout: 60000,
    },
  },
};
const serialized = `${JSON.stringify(next, null, 2)}\n`;
if (check) {
  const present = fs.readFileSync(target, 'utf8');
  if (present !== serialized) {
    console.error('deploy/host-runner/opencode.json is out of sync; run npm run software-house:config');
    process.exitCode = 1;
  } else {
    console.log('software house OpenCode config is in sync');
  }
} else {
  fs.writeFileSync(target, serialized);
  console.log(`generated ${agents.length} Software House agents in deploy/host-runner/opencode.json`);
}
