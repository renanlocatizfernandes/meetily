import { describe, expect, test } from 'bun:test';
import {
  LIVE_SUGGESTION_GAP_MS,
  callLineCount,
  liveTurnsFrom,
  shouldAskForNames,
} from '../../src/lib/liveSpeakerSuggestions';

describe('falas mandadas para a sugestão ao vivo', () => {
  test('só falas com voz e texto, com o rótulo atual', () => {
    expect(liveTurnsFrom([
      { speaker: 'Pessoa 1', speaker_key: 'system:1', text: ' Meu nome é Carla. ' },
      { speaker: 'Pessoa 2', speaker_key: '', text: 'sem voz' },
      { speaker: null, speaker_key: 'system:2', text: '   ' },
      { speaker: null, speaker_key: 'mic:0', text: 'Oi' },
    ])).toEqual([
      { speakerKey: 'system:1', label: 'Pessoa 1', text: 'Meu nome é Carla.' },
      { speakerKey: 'mic:0', label: '', text: 'Oi' },
    ]);
  });

  test('a contagem ignora o microfone e falas vazias', () => {
    expect(callLineCount([
      { speaker_key: 'system:1', text: 'a' },
      { speaker_key: 'mic:0', text: 'b' },
      { speaker_key: 'mic', text: 'c' },
      { speaker_key: 'system:2', text: ' ' },
      { speaker_key: 'system:2', text: 'd' },
    ])).toBe(2);
  });
});

describe('quando procurar nomes de novo', () => {
  test('a primeira procura espera algumas falas da chamada', () => {
    expect(shouldAskForNames({ now: 0, lastAskedAt: null, lastLineCount: 0, lineCount: 2 })).toBe(false);
    expect(shouldAskForNames({ now: 0, lastAskedAt: null, lastLineCount: 0, lineCount: 3 })).toBe(true);
  });

  test('depois, só com falas novas e passado o intervalo', () => {
    const asked = { lastAskedAt: 1_000, lastLineCount: 10 };
    expect(shouldAskForNames({ ...asked, now: 1_000 + LIVE_SUGGESTION_GAP_MS - 1, lineCount: 30 })).toBe(false);
    expect(shouldAskForNames({ ...asked, now: 1_000 + LIVE_SUGGESTION_GAP_MS, lineCount: 12 })).toBe(false);
    expect(shouldAskForNames({ ...asked, now: 1_000 + LIVE_SUGGESTION_GAP_MS, lineCount: 13 })).toBe(true);
  });
});
