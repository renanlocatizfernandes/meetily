import { describe, expect, test } from 'bun:test';
import { digestFromAutopilot, type AutopilotResult } from '../../src/lib/autopilot';

function result(partial: Partial<AutopilotResult>): AutopilotResult {
  return {
    meetingId: 'meeting-cedro',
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

describe('o que o piloto tirou da conversa', () => {
  test('sem resultado não há nada a mostrar', () => {
    expect(digestFromAutopilot(null)).toBeNull();
  });

  test('enquanto roda, a aba mantém o vazio de sempre', () => {
    expect(digestFromAutopilot(result({ status: 'running', decisions: ['Fechar o escopo com a Boreal Sul'] }))).toBeNull();
  });

  test('listas vazias não contam, mesmo com nota', () => {
    expect(digestFromAutopilot(result({ note: 'Sem provedor configurado.', suggestedTitle: 'Revisão Nortec' }))).toBeNull();
  });

  test('com itens, devolve as três listas', () => {
    const digest = digestFromAutopilot(
      result({
        status: 'partial',
        tasks: [{ text: 'Enviar a proposta para a Cedro', owner: 'Ana', due: 'sexta' }],
        decisions: ['Fechar o escopo com a Boreal Sul'],
      }),
    );
    expect(digest).toEqual({
      tasks: [{ text: 'Enviar a proposta para a Cedro', owner: 'Ana', due: 'sexta' }],
      decisions: ['Fechar o escopo com a Boreal Sul'],
      pending: [],
    });
  });
});
