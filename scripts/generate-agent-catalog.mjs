// Generate docs/AGENTES.md from the canonical catalog and phase list.
// Source: shared/software-house.json + shared/software-house.ts (SH_PHASES) + department names.
// Usage: npm run software-house:agents
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'shared/software-house.json'), 'utf8'));
const source = fs.readFileSync(path.join(root, 'shared/software-house.ts'), 'utf8');
const target = path.join(root, 'docs/AGENTES.md');
const agents = catalog.agents;
if (!Array.isArray(agents) || agents.length !== 23) throw new Error(`Expected 23 agents, got ${agents?.length}`);

const departments = {
  executive: 'Diretoria executiva',
  'project-management': 'Gerenciamento de projetos',
  engineering: 'Engenharia de software',
  'product-design': 'Produto e design',
  'quality-security': 'Qualidade e segurança',
  'infrastructure-ops': 'Infraestrutura e operações',
};
const phaseBlock = source.match(/export const SH_PHASES = \[([\s\S]*?)\] as const;/)?.[1] || '';
const phases = [...phaseBlock.matchAll(/\{ id: '([^']+)', title: '([^']+)', owner: '([^']+)'/g)]
  .map((match) => ({ id: match[1], title: match[2], owner: match[3] }));
if (phases.length < 10) throw new Error(`Could not read SH_PHASES (got ${phases.length})`);

const byId = Object.fromEntries(agents.map((agent) => [agent.id, agent]));
const childrenOf = (id) => agents.filter((agent) => agent.managerId === id);
const phasesOf = (id) => phases.filter((phase) => phase.owner === id).map((phase) => phase.id);
const nameOf = (id) => byId[id]?.name || id;
const access = (agent) => [
  agent.write ? 'escrita permitida' : 'somente leitura',
  agent.shell === 'deny' ? 'shell negado' : `shell ${agent.shell}`,
  agent.web ? 'web permitida' : 'web negada',
].join('; ');

function tree(id, depth = 0, lines = []) {
  const agent = byId[id];
  if (!agent) return lines;
  const prefix = depth === 0 ? '' : '  '.repeat(depth - 1) + '└─ ';
  lines.push(`${prefix}**${agent.name}** — ${agent.role} (${departments[agent.department] || agent.department})`);
  for (const child of childrenOf(id)) tree(child.id, depth + 1, lines);
  return lines;
}

const lines = [];
lines.push('# AI Software House — catálogo dos 23 agentes');
lines.push('');
lines.push('> **Gerado automaticamente** por `npm run software-house:agents` a partir de `shared/software-house.json`, de `SH_PHASES` e dos departamentos definidos em `shared/software-house.ts`. Não edite este arquivo manualmente.');
lines.push('> **Estado de referência:** imagem `.57` · 524 testes · Modo Autônomo ativo. O estado corrente completo está em [STATUS.md](STATUS.md); a arquitetura em [AGENT-ARCHITECTURE.md](AGENT-ARCHITECTURE.md).');
lines.push('');
lines.push('## Em uma frase');
lines.push('');
lines.push('A AI Software House tem **23 agentes** em **6 departamentos**, hierarquia Alex → Marina → Rafael/Sofia/Bruno → especialistas, um quadro de tarefas persistente e um único interlocutor do proprietário: **Alex**. Cada agente tem um papel, responsabilidades, limites, competências e uma ou mais fases de propriedade.');
lines.push('');
lines.push('## Hierarquia');
lines.push('');
lines.push('**Proprietário (CEO)**');
lines.push('');
for (const line of tree('alex')) lines.push(line);
lines.push('');
lines.push('## Como a tarefa chega ao agente');
lines.push('');
lines.push('1. O proprietário fala com **Alex**; Alex cria o projeto, registra o cronômetro e cria a tarefa de planejamento para **Marina**.');
lines.push('2. **Marina** (ou o gestor da área) cria tarefas para os líderes diretos: **Rafael** (Engenharia), **Sofia** (Produto/Design) e **Bruno** (Qualidade/Operações).');
lines.push('3. O orquestrador encaminha a filha da fase ao **dono da fase** (tabela abaixo). O líder que recebeu a tarefa permanece como **revisor**; o dono da fase executa.');
lines.push('4. O deploy é encaminhado ao **Felipe** (DevOps). A validação pós-publicação só nasce depois do deploy concluído e vai para a **Renata** (SRE).');
lines.push('5. Ao concluir, o executor envia para revisão; o revisor valida; o gestor conclui a tarefa-mãe; Alex consolida e entrega.');
lines.push('');
lines.push('## Fases e donos');
lines.push('');
lines.push('| Fase | Nome | Dono | Papel |');
lines.push('| --- | --- | --- | --- |');
for (const phase of phases) {
  const owner = byId[phase.owner];
  lines.push(`| \`${phase.id}\` | ${phase.title} | **${owner?.name || phase.owner}** (\`${phase.owner}\`) | ${owner?.role || '—'} |`);
}
lines.push('');
lines.push('## Departamentos');
lines.push('');
lines.push('| Departamento | Nome | Agentes |');
lines.push('| --- | --- | --- |');
for (const [id, title] of Object.entries(departments)) {
  lines.push(`| \`${id}\` | ${title} | ${agents.filter((agent) => agent.department === id).map((agent) => agent.name).join(', ')} |`);
}
lines.push('');
lines.push('## Política de autonomia (`.57`)');
lines.push('');
lines.push('- O proprietário concedeu **autorização permanente** aos 23 agentes: **Acesso total**, Modo Autônomo ativo, permissões técnicas sensíveis autoaprovadas e **perguntas técnicas auto-respondidas**.');
lines.push('- O prompt-base e o prompt de tarefa não pedem permissão técnica; o agente executa e registra evidências.');
lines.push('- **Decisões de negócio irreversíveis/fora do escopo** continuam sendo registradas para o proprietário. Os limites de papel abaixo continuam valendo como princípios de atuação; a autorização permanente não transfere ao agente a decisão de negócio.');
lines.push('- O proprietário pode **revogar** o Acesso total/Modo Autônomo. Em `Software House → Recursos e entregas` e nos cartões de decisão do agente.');
lines.push('');
lines.push('## Perfis');
lines.push('');
for (const agent of agents) {
  const manager = agent.managerId ? `${nameOf(agent.managerId)} (\`${agent.managerId}\`)` : 'Proprietário (CEO)';
  const team = childrenOf(agent.id).map((child) => child.name);
  const ownPhases = phasesOf(agent.id);
  lines.push(`### ${agent.name} — ${agent.role}`);
  lines.push('');
  lines.push(`- **ID:** \`${agent.id}\``);
  lines.push(`- **Departamento:** ${departments[agent.department] || agent.department}`);
  lines.push(`- **Gestor direto:** ${manager}`);
  lines.push(`- **Equipe:** ${team.length ? team.join(', ') : '—'}`);
  lines.push(`- **Nível:** ${agent.level}`);
  lines.push(`- **Fases que lidera:** ${ownPhases.length ? ownPhases.map((id) => `\`${id}\``).join(', ') : '— (atua como especialista/líder de revisão)'}`);
  lines.push(`- **Acesso no catálogo:** ${access(agent)}`);
  lines.push(`- **Localização base:** ${agent.workplace === 'office' ? 'escritório' : 'home office'} (líderes vão ao escritório durante projeto ativo; a política de presença é dinâmica)`);
  lines.push('');
  lines.push('**O que faz**');
  for (const item of agent.responsibilities || []) lines.push(`- ${item}`);
  lines.push('');
  lines.push('**Competências**');
  for (const item of agent.skills || []) lines.push(`- ${item}`);
  lines.push('');
  lines.push('**Limites de papel**');
  for (const item of agent.limits || []) lines.push(`- ${item}`);
  lines.push('');
  lines.push('> Instrução canônica completa: `shared/software-house.json` → `agents[].instructions`; o prompt-base está em `deploy/host-runner/software-house-base.md`.');
  lines.push('');
}
lines.push('## Verificação');
lines.push('');
lines.push('- `npm run software-house:agents` — regenera este documento.');
lines.push('- `npm run software-house:config` — regenera a configuração dos 23 agentes em `deploy/host-runner/opencode.json`.');
lines.push('- `npm run check` — typecheck, lint, testes e build.');
lines.push('');

fs.writeFileSync(target, lines.join('\n'), 'utf8');
console.log(`generated ${agents.length} agents in ${path.relative(root, target)}`);
