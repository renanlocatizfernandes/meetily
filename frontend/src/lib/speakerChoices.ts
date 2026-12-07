import { foldText } from '@/lib/agenda';
import { isDefaultSpeakerLabel } from '@/lib/workspace';

/**
 * Os nomes oferecidos quando alguém diz quem é uma voz, na ordem em que
 * ajudam mais: a sugestão desta voz, quem participa e ainda não tem voz, as
 * vozes salvas e, por último, nomes que já são de outra voz (escolher um
 * deles junta as duas vozes na mesma pessoa).
 */
export type SpeakerChoiceKind = 'suggested' | 'participant' | 'saved' | 'taken';

export interface SpeakerChoice {
  name: string;
  kind: SpeakerChoiceKind;
  /** Texto curto ao lado do nome; null quando o nome basta. */
  hint: string | null;
}

export interface SpeakerChoiceSources {
  /** Nome que esta voz mostra agora ("Pessoa 2", "Você" ou um nome). */
  currentName?: string | null;
  /** Nome sugerido para esta voz pelo que foi dito, se houver. */
  suggestion?: string | null;
  participants?: readonly string[];
  savedVoices?: readonly string[];
  /** Nomes que outras vozes desta reunião já usam. */
  takenByOthers?: readonly string[];
}

/** Nomes por lista no seletor: o bastante para achar alguém sem rolar muito. */
export const MAX_CHOICES = 12;

const HINTS: Record<SpeakerChoiceKind, string | null> = {
  suggested: 'Sugerido',
  participant: null,
  saved: 'Voz salva',
  taken: 'Já é outra voz: junta as duas',
};

export function speakerChoices(sources: SpeakerChoiceSources, limit = MAX_CHOICES): SpeakerChoice[] {
  const seen = new Set<string>();
  const current = sources.currentName?.trim();
  if (current && !isDefaultSpeakerLabel(current)) seen.add(foldText(current));
  const taken = new Set((sources.takenByOthers ?? []).map((name) => foldText(name.trim())).filter(Boolean));

  const out: SpeakerChoice[] = [];
  const later: SpeakerChoice[] = [];
  const offer = (raw: string | null | undefined, kind: SpeakerChoiceKind) => {
    const name = raw?.trim();
    if (!name || isDefaultSpeakerLabel(name)) return;
    const key = foldText(name);
    if (seen.has(key)) return;
    seen.add(key);
    if (taken.has(key)) later.push({ name, kind: 'taken', hint: HINTS.taken });
    else out.push({ name, kind, hint: HINTS[kind] });
  };

  offer(sources.suggestion, 'suggested');
  for (const name of sources.participants ?? []) offer(name, 'participant');
  for (const name of sources.savedVoices ?? []) offer(name, 'saved');
  return [...out, ...later].slice(0, limit);
}

/** Nomes que as outras vozes já mostram, sem repetir e sem os rótulos padrão. */
export function namesOfOtherVoices(
  segments: readonly { speaker?: string | null; speakerKey?: string | null }[],
  speakerKey: string,
): string[] {
  const names = new Map<string, string>();
  for (const segment of segments) {
    const name = segment.speaker?.trim();
    if (!name || !segment.speakerKey || segment.speakerKey === speakerKey || isDefaultSpeakerLabel(name)) continue;
    const key = foldText(name);
    if (!names.has(key)) names.set(key, name);
  }
  return [...names.values()];
}
