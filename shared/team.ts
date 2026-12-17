export const TEAM = [
  { id: 'projetos', title: 'Projetos e produto', description: 'Ideias, viabilidade, escopo, prioridades e backlog entre projetos.' },
  { id: 'build', title: 'Coordenação técnica', description: 'Arquitetura, divisão do trabalho, integração e entrega de cada projeto.' },
  { id: 'frontend', title: 'Frontend e experiência', description: 'Interface, acessibilidade, experiência e integração com APIs.' },
  { id: 'backend', title: 'Backend e dados', description: 'APIs, regras de negócio, autenticação, banco e migrações.' },
  { id: 'qa', title: 'QA e qualidade', description: 'Testes, regressões, critérios de aceite e evidências de validação.' },
  { id: 'devops', title: 'DevOps e operação', description: 'Ambientes, publicação, observabilidade e recuperação.' },
] as const;
export type TeamAgent = typeof TEAM[number]['id'];
export const teamRole = (id: string | undefined) => TEAM.find(role => role.id === id);
export const CENTRAL_PROJECT = 'central-projetos';
