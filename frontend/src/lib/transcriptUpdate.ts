import type { Transcript, TranscriptUpdate } from '@/types';

/**
 * Converte um evento `transcript-update` do Rust na fala que a tela guarda e
 * que vai para o banco ao parar a gravação.
 *
 * Quem falou (`speaker_label` e `speaker_key`) precisa ir junto: sem isso a
 * reunião é salva sem vozes e a Conversa mostra todo mundo como "Participante".
 */
export function transcriptFromUpdate(update: TranscriptUpdate, id: string): Transcript {
  const source = update.source === 'mic' || update.source === 'system' ? update.source : undefined;
  return {
    id,
    text: update.text,
    timestamp: update.timestamp,
    sequence_id: update.sequence_id,
    chunk_start_time: update.chunk_start_time,
    is_partial: update.is_partial,
    confidence: update.confidence,
    audio_start_time: update.audio_start_time,
    audio_end_time: update.audio_end_time,
    duration: update.duration,
    speaker: update.speaker_label || source,
    speaker_key: update.speaker_key,
  };
}

/** Falas guardadas no IndexedDB (o evento inteiro) para salvar na recuperação. */
export function transcriptFromStored(stored: Record<string, any>, index: number, fallbackId: string): Transcript {
  return {
    id: stored.id?.toString() || fallbackId,
    text: stored.text,
    timestamp: stored.timestamp,
    sequence_id: stored.sequenceId ?? stored.sequence_id ?? index,
    chunk_start_time: stored.chunk_start_time,
    is_partial: stored.is_partial || false,
    confidence: stored.confidence,
    audio_start_time: stored.audio_start_time,
    audio_end_time: stored.audio_end_time,
    duration: stored.duration,
    speaker: stored.speaker_label || stored.speaker || undefined,
    speaker_key: stored.speaker_key || undefined,
  };
}
