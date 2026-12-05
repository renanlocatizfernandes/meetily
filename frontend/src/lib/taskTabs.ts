import { dueState, type Task, type TaskDirection } from './workspace';

export type TaskTab = TaskDirection | 'done';
export type TaskGroups = Record<TaskTab, Task[]>;

/** Abas de tarefas abertas, na ordem em que aparecem. */
export const OPEN_TABS: TaskDirection[] = ['mine', 'theirs', 'unassigned'];

/** Quantas tarefas atrasadas há em cada aba aberta ("Concluídas" nunca conta). */
export function overdueByTab(groups: TaskGroups, today = new Date()): Record<TaskDirection, number> {
  const count = (tasks: Task[]) => tasks.filter((task) => dueState(task, today) === 'overdue').length;
  return { mine: count(groups.mine), theirs: count(groups.theirs), unassigned: count(groups.unassigned) };
}

/** A primeira aba com tarefa atrasada, ou null quando nada está atrasado. */
export function firstOverdueTab(groups: TaskGroups, today = new Date()): TaskDirection | null {
  const overdue = overdueByTab(groups, today);
  return OPEN_TABS.find((tab) => overdue[tab] > 0) ?? null;
}
