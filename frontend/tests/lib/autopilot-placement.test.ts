import { describe, expect, test } from 'bun:test';
import { autopilotPlacement, autopilotStartsOpen, type AutopilotResult } from '../../src/lib/autopilot';

function result(partial: Partial<AutopilotResult>): AutopilotResult {
  return {
    meetingId: 'meeting-nortec',
    status: 'done',
    note: null,
    steps: { summary: 'off', tasks: 'done' },
    tasks: [],
    decisions: [],
    pending: [],
    suggestedTitle: null,
    titleApplied: false,
    suggestedTags: [],
    tagsApplied: false,
    emailSubject: null,
    emailBody: null,
    provider: null,
    model: null,
    leavesMachine: false,
    createdAt: '2026-12-04T12:00:00Z',
    updatedAt: '2026-12-04T12:05:00Z',
    ...partial,
  };
}

describe('onde fica o cartão do piloto automático', () => {
  test('sem resultado, ou sem nada a mostrar, não há cartão', () => {
    expect(autopilotPlacement(false, null)).toBe('none');
    expect(autopilotPlacement(true, null)).toBe('none');
    expect(autopilotPlacement(false, result({}))).toBe('none');
  });

  test('sem resumo e sem listas, o cartão vem antes do vazio', () => {
    expect(autopilotPlacement(false, result({ suggestedTitle: 'Revisão Nortec' }))).toBe('top');
    expect(autopilotPlacement(false, result({ status: 'running' }))).toBe('top');
    expect(autopilotPlacement(false, result({ status: 'failed', note: 'Sem provedor configurado.' }))).toBe('top');
  });

  test('com listas do piloto, o cartão fica no fim do bloco', () => {
    expect(autopilotPlacement(false, result({ decisions: ['Fechar o escopo com a Cedro'] }))).toBe('below');
  });

  test('com resumo, o cartão fica embaixo do resumo', () => {
    expect(autopilotPlacement(true, result({ suggestedTitle: 'Revisão Nortec' }))).toBe('below');
    expect(autopilotPlacement(true, result({ status: 'running' }))).toBe('below');
  });
});

describe('o cartão começa aberto quando algo deu errado', () => {
  test.each([
    ['failed', true],
    ['partial', true],
    ['done', false],
    ['running', false],
  ] as const)('%s → %p', (status, open) => {
    expect(autopilotStartsOpen(result({ status }))).toBe(open);
  });

  test('sem resultado fica fechado', () => {
    expect(autopilotStartsOpen(null)).toBe(false);
  });
});
