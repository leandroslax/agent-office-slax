import { describe, expect, it } from 'vitest';
import type { SHTask } from '../../shared/software-house.ts';
import { taskProgress } from './taskProgress.ts';

const task = (id: string, status: string, parentId?: string): SHTask => ({ id, projectId: 'prj_1', title: id, description: '', phase: 'build', assigneeId: 'bruno', createdBy: 'marina', status: status as SHTask['status'], priority: 'normal', acceptance: [], dependencies: [], attempt: 1, maxAttempts: 2, createdAt: 1, updatedAt: 1, ...(parentId ? { parentId } : {}) });

describe('taskProgress', () => {
  it('shows the fraction of completed child tasks for a parent', () => {
    const parent = task('parent', 'waiting');
    const tasks = [parent, task('a', 'done', 'parent'), task('b', 'in_progress', 'parent'), task('c', 'ready', 'parent'), task('d', 'in_progress', 'parent')];
    expect(taskProgress(parent, tasks)).toEqual({ done: 1, total: 4, percent: 25 });
  });

  it('shows 100% when every child is done', () => {
    const parent = task('parent', 'done');
    expect(taskProgress(parent, [parent, task('a', 'done', 'parent'), task('b', 'done', 'parent')]).percent).toBe(100);
  });

  it('uses the status for leaf tasks', () => {
    expect(taskProgress(task('todo', 'backlog'), []).percent).toBe(0);
    expect(taskProgress(task('done', 'done'), []).percent).toBe(100);
  });
});
