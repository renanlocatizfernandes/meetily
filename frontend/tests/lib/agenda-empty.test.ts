import { describe, expect, test } from 'bun:test';
import { lastItemBefore, type AgendaItem } from '../../src/lib/agenda';
import type { MeetingOrg } from '../../src/lib/organize';

function item(id: string, start: Date): AgendaItem {
  const meeting = {
    id,
    title: `Boreal Sul · ${id}`,
    createdAt: start.toISOString(),
    client: 'Boreal Sul',
    project: null,
    category: 'Suporte',
    tags: [],
    titleSource: 'auto',
    classificationSource: 'auto',
    pinned: false,
    durationSeconds: 1800,
    subject: id,
  } as MeetingOrg;
  return { meeting, start, dayKey: '', startHour: start.getHours(), hours: 0.5 };
}

describe('última reunião antes de um período vazio', () => {
  const monday = new Date(2026, 10, 30, 10, 0);
  const wednesday = new Date(2026, 11, 2, 15, 0);
  const saturday = new Date(2026, 11, 5, 0, 0);
  const items = [item('planejamento', monday), item('revisão', wednesday), item('hoje', new Date(2026, 11, 5, 9, 0))];

  test('devolve a mais recente antes do início do período', () => {
    expect(lastItemBefore(items, saturday)?.meeting.id).toBe('revisão');
  });

  test('ignora reunião no próprio dia e depois dele', () => {
    expect(lastItemBefore(items, new Date(2026, 11, 2, 0, 0))?.meeting.id).toBe('planejamento');
  });

  test('sem reunião anterior devolve null', () => {
    expect(lastItemBefore(items, new Date(2026, 10, 30, 0, 0))).toBeNull();
    expect(lastItemBefore([], saturday)).toBeNull();
  });
});
