import { describe, expect, test } from 'bun:test';
import { firstOverdueTab, overdueByTab, type TaskGroups } from '../../src/lib/taskTabs';
import type { Task } from '../../src/lib/workspace';

const TODAY = new Date(2026, 11, 5, 10, 0, 0);

function task(id: string, partial: Partial<Task>): Task {
  return {
    id,
    meetingId: null,
    meetingTitle: 'Revisão com a Nortec',
    meetingDate: null,
    client: 'Nortec',
    text: `Tarefa ${id}`,
    owner: null,
    due: null,
    dueDate: null,
    direction: 'mine',
    status: 'open',
    source: 'auto',
    evidence: null,
    createdAt: '2026-12-01T12:00:00Z',
    doneAt: null,
    ...partial,
  } as Task;
}

function groups(partial: Partial<TaskGroups>): TaskGroups {
  return { mine: [], theirs: [], unassigned: [], done: [], ...partial };
}

describe('abas de tarefas', () => {
  test('atrasadas só em "Aguardando retorno" levam a essa aba', () => {
    const g = groups({
      mine: [task('1', { dueDate: '2026-12-09' })],
      theirs: [
        task('2', { direction: 'theirs', client: 'Cedro', dueDate: '2026-12-01' }),
        task('3', { direction: 'theirs', dueDate: '2026-12-04' }),
        task('4', { direction: 'theirs' }),
      ],
    });
    expect(overdueByTab(g, TODAY)).toEqual({ mine: 0, theirs: 2, unassigned: 0 });
    expect(firstOverdueTab(g, TODAY)).toBe('theirs');
  });

  test('a ordem das abas decide quando há atrasadas em mais de uma', () => {
    const g = groups({
      mine: [task('1', { dueDate: '2026-12-02' })],
      unassigned: [task('2', { direction: 'unassigned', dueDate: '2026-11-30' })],
    });
    expect(firstOverdueTab(g, TODAY)).toBe('mine');
  });

  test('prazo de hoje não é atraso, e sem atraso não há aba', () => {
    const g = groups({ mine: [task('1', { dueDate: '2026-12-05' })] });
    expect(firstOverdueTab(g, TODAY)).toBeNull();
  });

  test('concluídas nunca contam como atrasadas', () => {
    const g = groups({ done: [task('1', { status: 'done', dueDate: '2026-11-20', doneAt: '2026-11-21T10:00:00Z' })] });
    expect(overdueByTab(g, TODAY)).toEqual({ mine: 0, theirs: 0, unassigned: 0 });
    expect(firstOverdueTab(g, TODAY)).toBeNull();
  });
});
