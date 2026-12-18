import type { Messages } from './index.ts';

/** Shared keys: agent states (used by the 3D scene, sidebar and panels). */
export const commonMessages: Messages = {
  en: {
    'state.available': 'Available',
    'state.planning': 'Planning',
    'state.working': 'Working',
    'state.meeting': 'In a meeting',
    'state.waiting': 'Waiting',
    'state.reviewing': 'Reviewing',
    'state.testing': 'Testing',
    'state.blocked': 'Blocked',
    'state.done': 'Done',
    'state.error': 'Error',
    'state.disconnected': 'Disconnected',
    'state.unknown': 'Unknown',
    'demo.badge': 'DEMO MODE — SIMULATED DATA',
    'brand.name': 'Slax AI Data Services',
    'brand.slogan': 'Onde ideias encontram agentes e viram realidade',
  },
  'pt-BR': {
    'state.available': 'Disponível',
    'state.planning': 'Planejando',
    'state.working': 'Trabalhando',
    'state.meeting': 'Em reunião',
    'state.waiting': 'Aguardando',
    'state.reviewing': 'Revisando',
    'state.testing': 'Testando',
    'state.blocked': 'Bloqueado',
    'state.done': 'Finalizado',
    'state.error': 'Erro',
    'state.disconnected': 'Desconectado',
    'state.unknown': 'Desconhecido',
    'demo.badge': 'MODO DEMONSTRAÇÃO — DADOS SIMULADOS',
    'brand.name': 'Slax AI Data Services',
    'brand.slogan': 'Onde ideias encontram agentes e viram realidade',
  },
};
