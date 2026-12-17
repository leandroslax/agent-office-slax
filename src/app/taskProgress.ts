import type { SHTask } from '../../shared/software-house.ts';

/** Completion of a task card: done child tasks for parents, done state for leaves. */
export function taskProgress(task: SHTask, tasks: SHTask[]): { done: number; total: number; percent: number } {
  const children = tasks.filter((item) => item.parentId === task.id);
  if (children.length === 0) {
    if (task.status === 'done') return { done: 1, total: 1, percent: 100 };
    if (typeof task.progress === 'number') {
      const percent = Math.max(0, Math.min(100, Math.round(task.progress)));
      return { done: percent === 100 ? 1 : 0, total: 1, percent };
    }
    // Before the agent reports a measured percentage, estimate from the state.
    if (task.status === 'review') return { done: 0, total: 1, percent: 90 };
    if (task.status === 'in_progress') return { done: 0, total: 1, percent: 50 };
    return { done: 0, total: 1, percent: 0 };
  }
  const done = children.filter((item) => item.status === 'done').length;
  return { done, total: children.length, percent: Math.round((done / children.length) * 100) };
}
