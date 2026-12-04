import { describe, expect, test } from 'bun:test';
import { transcriptFromStored, transcriptFromUpdate } from '../../src/lib/transcriptUpdate';
import type { TranscriptUpdate } from '../../src/types';

const update: TranscriptUpdate = {
  text: 'Bom dia, pessoal.',
  timestamp: '10:00:01',
  source: 'mic',
  sequence_id: 7,
  chunk_start_time: 1.25,
  is_partial: false,
  confidence: 0.9,
  audio_start_time: 1.25,
  audio_end_time: 2.5,
  duration: 1.25,
  speaker_key: 'mic:0',
  speaker_label: 'Você',
};

describe('fala salva a partir do evento', () => {
  test('leva quem falou até o banco', () => {
    const saved = transcriptFromUpdate(update, 'x');
    expect(saved).toMatchObject({ id: 'x', speaker: 'Você', speaker_key: 'mic:0', audio_start_time: 1.25, sequence_id: 7 });
  });

  test('sem voz separada, fica o canal', () => {
    const saved = transcriptFromUpdate({ ...update, speaker_key: undefined, speaker_label: undefined, source: 'system' }, 'y');
    expect(saved.speaker).toBe('system');
    expect(saved.speaker_key).toBeUndefined();
  });

  test('a recuperação do IndexedDB também leva quem falou', () => {
    const stored = { ...update, id: 3, meetingId: 'm', storedAt: 1 };
    expect(transcriptFromStored(stored, 0, 'z')).toMatchObject({ id: '3', speaker: 'Você', speaker_key: 'mic:0', sequence_id: 7 });
  });
});
