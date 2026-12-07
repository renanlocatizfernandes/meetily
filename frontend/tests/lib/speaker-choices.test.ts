import { describe, expect, test } from 'bun:test';
import { MAX_CHOICES, namesOfOtherVoices, speakerChoices } from '../../src/lib/speakerChoices';

describe('nomes oferecidos para uma voz', () => {
  test('a sugestão vem primeiro, depois participantes e vozes salvas', () => {
    const choices = speakerChoices({
      currentName: 'Pessoa 2',
      suggestion: 'Carla Souza',
      participants: ['Bruno Reis', 'Carla Souza'],
      savedVoices: ['Ana Lima'],
    });
    expect(choices.map((choice) => [choice.name, choice.kind])).toEqual([
      ['Carla Souza', 'suggested'],
      ['Bruno Reis', 'participant'],
      ['Ana Lima', 'saved'],
    ]);
    expect(choices[0].hint).toBe('Sugerido');
    expect(choices[1].hint).toBeNull();
    expect(choices[2].hint).toBe('Voz salva');
  });

  test('nome de outra voz vai para o fim, avisando que junta as duas', () => {
    const choices = speakerChoices({
      participants: ['Bruno Reis', 'Ana Lima'],
      takenByOthers: ['bruno reis'],
    });
    expect(choices.map((choice) => choice.name)).toEqual(['Ana Lima', 'Bruno Reis']);
    expect(choices[1]).toEqual({ name: 'Bruno Reis', kind: 'taken', hint: 'Já é outra voz: junta as duas' });
  });

  test('não repete nomes (sem acento e caixa) nem oferece o nome atual', () => {
    const choices = speakerChoices({
      currentName: 'Célia Prado',
      participants: ['celia prado', 'Davi Souza'],
      savedVoices: ['DAVI SOUZA', 'Rita Alves'],
    });
    expect(choices.map((choice) => choice.name)).toEqual(['Davi Souza', 'Rita Alves']);
  });

  test('rótulos padrão e vazios não viram opção', () => {
    expect(speakerChoices({ suggestion: '  ', participants: ['Pessoa 3', 'Você', ''], savedVoices: [] })).toEqual([]);
  });

  test('a lista tem um limite', () => {
    const many = Array.from({ length: 30 }, (_, index) => `Pessoa Teste ${index}`);
    expect(speakerChoices({ savedVoices: many })).toHaveLength(MAX_CHOICES);
  });
});

describe('nomes das outras vozes', () => {
  test('pega só nomes escolhidos de outras vozes, sem repetir', () => {
    const segments = [
      { speaker: 'Ana Lima', speakerKey: 'system:1' },
      { speaker: 'ana lima', speakerKey: 'system:4' },
      { speaker: 'Pessoa 2', speakerKey: 'system:2' },
      { speaker: 'Bruno Reis', speakerKey: 'system:3' },
      { speaker: 'Você', speakerKey: 'mic:0' },
    ];
    expect(namesOfOtherVoices(segments, 'system:3')).toEqual(['Ana Lima']);
    expect(namesOfOtherVoices(segments, 'system:2')).toEqual(['Ana Lima', 'Bruno Reis']);
  });
});

describe('nome sugerido por voz', () => {
  test('a primeira sugestão de cada voz vale', async () => {
    const { suggestedNameByVoice } = await import('../../src/hooks/meeting-details/useSpeakerSuggestions');
    const base = { label: 'Pessoa 1', confidence: 0.8, reason: '' };
    expect(suggestedNameByVoice([
      { ...base, speaker_key: 'system:1', name: 'Carla Souza' },
      { ...base, speaker_key: 'system:1', name: 'Rita Alves' },
      { ...base, speaker_key: 'system:2', name: 'Bruno Reis' },
    ])).toEqual({ 'system:1': 'Carla Souza', 'system:2': 'Bruno Reis' });
    expect(suggestedNameByVoice([])).toEqual({});
  });
});
