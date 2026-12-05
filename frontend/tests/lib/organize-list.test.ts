import { describe, expect, test } from 'bun:test';
import { meetingListCategory, meetingListDetail, meetingListTitle, meetingMatchesQuery, normalizeMeetingOrg, type MeetingOrg } from '../../src/lib/organize';
import { clientColorVar } from '../../src/lib/speakerColors';

const now = new Date(2026, 11, 4, 18, 0);

function meeting(overrides: Partial<MeetingOrg>): MeetingOrg {
  return {
    id: 'm1',
    title: 'Nortec · Piloto do portal web · 04/12/2026',
    createdAt: new Date(2026, 11, 4, 11, 37).toISOString(),
    client: 'Nortec',
    project: null,
    category: 'Outros',
    tags: [],
    titleSource: 'auto',
    classificationSource: 'auto',
    pinned: false,
    durationSeconds: 42 * 60,
    subject: 'piloto do portal web',
    ...overrides,
  };
}

describe('lista de conversas', () => {
  test('título automático mostra só o assunto', () => {
    expect(meetingListTitle(meeting({}))).toBe('Piloto do portal web');
  });

  test('título manual, de origem ou sem assunto fica como está', () => {
    expect(meetingListTitle(meeting({ titleSource: 'manual', title: 'Kickoff com a Nortec' }))).toBe('Kickoff com a Nortec');
    expect(meetingListTitle(meeting({ titleSource: 'default', title: 'Microsoft Teams (gravação automática)' }))).toBe(
      'Microsoft Teams (gravação automática)',
    );
    expect(meetingListTitle(meeting({ subject: null }))).toBe('Nortec · Piloto do portal web · 04/12/2026');
    expect(meetingListTitle(meeting({ subject: null, title: '  ' }))).toBe('Reunião sem título');
  });

  test('segunda linha sem o cliente, sem "Outros", com hora e duração', () => {
    expect(meetingListDetail(meeting({}), now)).toBe('11:37 · 42 min');
    expect(meetingListDetail(meeting({ client: null, category: 'Suporte', durationSeconds: null }), now)).toBe('Suporte · 11:37');
    expect(meetingListDetail(meeting({ client: null, category: 'Outros', durationSeconds: null }), now)).toBe('11:37');
    // Com cliente, a categoria não aparece.
    expect(meetingListDetail(meeting({ category: 'Suporte', durationSeconds: null }), now)).toBe('11:37');
  });

  test('o assunto vem do backend e entra na busca', () => {
    const parsed = normalizeMeetingOrg({ id: 'x', title: 'Cedro · Custos · 01/12/2026', subject: 'Revisão de custos', titleSource: 'auto' });
    expect(parsed?.subject).toBe('Revisão de custos');
    expect(meetingMatchesQuery(meeting({ title: 'Outro título' }), 'portal')).toBe(true);
  });

  test('cada cliente tem sempre a mesma cor', () => {
    expect(clientColorVar('Nortec')).toBe(clientColorVar('nortec'));
    expect(clientColorVar('Nortec')).toMatch(/^hsl\(var\(--speaker-\d+\)\)$/);
  });
});

describe('categoria ao lado do título curto', () => {
  test('sem cliente, a categoria aparece', () => {
    expect(meetingListCategory(meeting({ client: null, category: 'Suporte' }))).toBe('Suporte');
  });

  test('"Outros" e "Cliente" não dizem nada', () => {
    expect(meetingListCategory(meeting({ client: null, category: 'Outros' }))).toBeNull();
    expect(meetingListCategory(meeting({ client: null, category: 'cliente' }))).toBeNull();
  });

  test('com cliente, o cliente toma o lugar da categoria', () => {
    expect(meetingListCategory(meeting({ client: 'Cedro', category: 'Suporte' }))).toBeNull();
  });
});
