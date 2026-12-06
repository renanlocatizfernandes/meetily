import { useCallback, useEffect, useMemo, useState } from 'react';
import { invoke as invokeTauri } from '@tauri-apps/api/core';

export interface SpeakerNameSuggestion {
  speaker_key: string;
  label: string;
  name: string;
  confidence: number;
  reason: string;
  /** As palavras que entregaram o nome, encurtadas; vazio quando a sugestão vem por eliminação. */
  excerpt?: string;
}

/** Nome sugerido de cada voz, para o seletor de nomes oferecer primeiro. */
export function suggestedNameByVoice(suggestions: readonly SpeakerNameSuggestion[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const item of suggestions) {
    if (!(item.speaker_key in map)) map[item.speaker_key] = item.name;
  }
  return map;
}

/** Drops suggestions the person already dismissed in this session. */
export function visibleSuggestions(
  suggestions: SpeakerNameSuggestion[],
  dismissed: ReadonlySet<string>,
): SpeakerNameSuggestion[] {
  return suggestions.filter((item) => !dismissed.has(`${item.speaker_key}:${item.name}`));
}

/**
 * Name suggestions for the speakers of a saved meeting. They are only
 * suggestions: `confirm` renames through the caller's own rename function.
 */
export function useSpeakerSuggestions(
  meetingId: string | undefined,
  transcriptCount: number,
  rename: (speakerKey: string, displayName: string) => Promise<void>,
  /** Muda quando as vozes da reunião foram recuperadas: procura de novo. */
  refreshKey = 0,
) {
  const [suggestions, setSuggestions] = useState<SpeakerNameSuggestion[]>([]);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());

  useEffect(() => {
    setDismissed(new Set());
    if (!meetingId || transcriptCount === 0) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const found = await invokeTauri('api_suggest_speaker_names', { meetingId }) as SpeakerNameSuggestion[];
        if (!cancelled) setSuggestions(found);
      } catch (error) {
        // A convenience only: no suggestions is the same as none found.
        console.error('Speaker name suggestions failed:', error);
        if (!cancelled) setSuggestions([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [meetingId, transcriptCount > 0, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const dismiss = useCallback((item: SpeakerNameSuggestion) => {
    setDismissed((previous) => new Set(previous).add(`${item.speaker_key}:${item.name}`));
  }, []);

  const dismissAll = useCallback(() => {
    setDismissed(new Set(suggestions.map((item) => `${item.speaker_key}:${item.name}`)));
  }, [suggestions]);

  const confirm = useCallback(
    async (item: SpeakerNameSuggestion) => {
      await rename(item.speaker_key, item.name);
      setSuggestions((previous) => previous.filter((other) => other.speaker_key !== item.speaker_key));
    },
    [rename],
  );

  // Lista estável entre renderizações: o seletor de nomes depende dela.
  const visible = useMemo(() => visibleSuggestions(suggestions, dismissed), [suggestions, dismissed]);

  return {
    suggestions: visible,
    confirm,
    dismiss,
    dismissAll,
  };
}
