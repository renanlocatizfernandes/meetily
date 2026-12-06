'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { visibleSuggestions, type SpeakerNameSuggestion } from '@/hooks/meeting-details/useSpeakerSuggestions';
import {
  LIVE_SUGGESTION_GAP_MS,
  callLineCount,
  liveTurnsFrom,
  shouldAskForNames,
  type LiveTurnInput,
} from '@/lib/liveSpeakerSuggestions';

const NONE: SpeakerNameSuggestion[] = [];

/**
 * Sugestões de nome enquanto a reunião é gravada. Procura de tempos em tempos
 * (não a cada fala) e só quando chegaram falas novas da chamada. Confirmar
 * usa o mesmo `rename` do clique no nome; dispensar vale até o fim da gravação.
 */
export function useLiveSpeakerSuggestions(
  transcripts: readonly LiveTurnInput[],
  isRecording: boolean,
  rename: (speakerKey: string, displayName: string) => Promise<void>,
) {
  const [suggestions, setSuggestions] = useState<SpeakerNameSuggestion[]>([]);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const transcriptsRef = useRef(transcripts);
  transcriptsRef.current = transcripts;
  const lastAskedAt = useRef<number | null>(null);
  const lastLineCount = useRef(0);
  const busy = useRef(false);

  // Nova gravação, nada herdado da anterior.
  useEffect(() => {
    setSuggestions([]);
    setDismissed(new Set());
    lastAskedAt.current = null;
    lastLineCount.current = 0;
  }, [isRecording]);

  const ask = useCallback(async () => {
    const current = transcriptsRef.current;
    const lineCount = callLineCount(current);
    const now = Date.now();
    if (busy.current || !shouldAskForNames({ now, lastAskedAt: lastAskedAt.current, lastLineCount: lastLineCount.current, lineCount })) {
      return;
    }
    busy.current = true;
    lastAskedAt.current = now;
    lastLineCount.current = lineCount;
    try {
      const found = await invoke<SpeakerNameSuggestion[]>('api_suggest_speaker_names_live', { turns: liveTurnsFrom(current) });
      setSuggestions(Array.isArray(found) ? found : []);
    } catch {
      // Conveniência: sem sugestão é o mesmo que nenhuma encontrada.
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    if (!isRecording) return;
    const timer = window.setInterval(() => void ask(), Math.round(LIVE_SUGGESTION_GAP_MS / 5));
    return () => window.clearInterval(timer);
  }, [isRecording, ask]);

  const dismiss = useCallback((item: SpeakerNameSuggestion) => {
    setDismissed((previous) => new Set(previous).add(`${item.speaker_key}:${item.name}`));
  }, []);

  const confirm = useCallback(async (item: SpeakerNameSuggestion) => {
    await rename(item.speaker_key, item.name);
    setSuggestions((previous) => previous.filter((other) => other.speaker_key !== item.speaker_key));
  }, [rename]);

  // Lista estável entre renderizações: as linhas da transcrição dependem dela.
  const visible = useMemo(
    () => (isRecording ? visibleSuggestions(suggestions, dismissed) : NONE),
    [isRecording, suggestions, dismissed],
  );

  return { suggestions: visible, confirm, dismiss };
}
