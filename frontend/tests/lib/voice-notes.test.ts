import { describe, expect, test } from 'bun:test';
import { voiceNotes, type ConversationVoices } from '../../src/lib/workspace';

const base: ConversationVoices = {
  people: 2,
  hasUncertain: false,
  hasMine: true,
  hasVoices: true,
  hasGuessedVoices: false,
};

const cases: Array<[string, Partial<ConversationVoices>, string[]]> = [
  ['vozes não separadas', { hasVoices: false, people: 0 }, ['As vozes desta reunião não foram separadas.']],
  ['microfone sem fala', { hasMine: false }, ['O microfone não gravou nenhuma fala nesta reunião.']],
  ['voz não identificada', { hasUncertain: true }, ['“Participante ?” é uma voz não identificada. Clique no nome para dizer quem é.']],
  ['vozes só por timbre', { hasGuessedVoices: true }, ['Clique num nome para dizer quem é.']],
  ['tudo identificado', {}, []],
  [
    'microfone sem fala e voz não identificada',
    { hasMine: false, hasUncertain: true, hasGuessedVoices: true },
    ['O microfone não gravou nenhuma fala nesta reunião.', '“Participante ?” é uma voz não identificada. Clique no nome para dizer quem é.'],
  ],
];

describe('aviso da Conversa', () => {
  for (const [name, voices, expected] of cases) {
    test(name, () => {
      const notes = voiceNotes({ ...base, ...voices });
      expect(notes).toEqual(expected);
      expect(notes.length).toBeLessThanOrEqual(2);
    });
  }
});
