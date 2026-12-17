import type { SHTask } from '../../shared/software-house.ts';

/** Completion of a task card: done child tasks for parents, done state for leaves. */
export function taskProgress(task: SHTask, tasks: SHTask[]): { done: number; total: number; percent: number } {
  const children = tasks.filter((item) => item.parentId === task.id);
  if (children.length === 0) {
    const done = task.status === 'done' ? 1 : 0;
    return { done, total: 1, percent: done * 100 };
  }
  const done = children.filter((item) => item.status === 'done').length;
  return { done, total: children.length, percent: Math.round((done / children.length) * 100) };
}
