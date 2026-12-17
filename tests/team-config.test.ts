import fs from 'node:fs';
import { expect, it } from 'vitest';
import { TEAM } from '../shared/team.ts';

it('configures a product hub, technical coordination and four specialists without recursive delegation', () => {
  const config = JSON.parse(fs.readFileSync('deploy/host-runner/opencode.json', 'utf8'));
  expect(config.provider.nvidia.options.baseURL).toBe('http://127.0.0.1:4097/v1');
  for (const role of TEAM) {
    const agent = config.agent[role.id];
    expect(agent.description).toBeTruthy(); expect(agent.prompt.length).toBeGreaterThan(200);
    if (role.id === 'build') {
      expect(agent.mode).toBe('primary');
      expect(agent.permission.task['*']).toBe('deny');
      for (const name of ['frontend','backend','qa','devops']) expect(agent.permission.task[name]).toBe('allow');
    } else if (role.id === 'projetos') {
      expect(agent.mode).toBe('primary'); expect(agent.permission.task).toBe('deny');
    } else {
      expect(agent.mode).toBe('subagent'); expect(agent.permission.task).toBe('deny'); expect(agent.permission.bash).toBe('ask');
    }
  }
  expect(config.agent.projetos.permission.edit).toBe('deny');
  expect(config.agent.projetos.permission.bash).toBe('deny');
  expect(config.agent.plan.permission).toEqual({ edit: 'deny', bash: 'deny', task: 'deny' });
});
