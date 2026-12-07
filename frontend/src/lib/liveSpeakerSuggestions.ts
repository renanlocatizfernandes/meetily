import { isMineKey } from '@/lib/workspace';

/**
 * Sugestões de nome durante a gravação: a cada tanto tempo, o que foi dito até
 * ali vai para o Rust, que procura apresentações, agradecimentos e "passo a
 * palavra para…". Nada é renomeado sem o clique em Confirmar.
 */

/** Intervalo mínimo entre duas procuras. */
export const LIVE_SUGGESTION_GAP_MS = 25_000;
/** Falas novas de outras vozes (não do microfone) antes de procurar de novo. */
export const LIVE_SUGGESTION_MIN_NEW_LINES = 3;

export interface LiveTurnInput {
  speaker?: string | null;
  speaker_key?: string | null;
  text: string;
}

export interface LiveTurn {
  speakerKey: string;
  label: string;
  text: string;
}

/** Falas que interessam: com voz conhecida e com texto. */
export function liveTurnsFrom(transcripts: readonly LiveTurnInput[]): LiveTurn[] {
  const turns: LiveTurn[] = [];
  for (const item of transcripts) {
    const speakerKey = item.speaker_key?.trim();
    const text = item.text?.trim();
    if (!speakerKey || !text) continue;
    turns.push({ speakerKey, label: item.speaker?.trim() ?? '', text });
  }
  return turns;
}

/** Quantas falas vieram de vozes da chamada (o microfone não ganha sugestão). */
export function callLineCount(transcripts: readonly LiveTurnInput[]): number {
  let count = 0;
  for (const item of transcripts) {
    const key = item.speaker_key?.trim();
    if (key && !isMineKey(key) && item.text?.trim()) count += 1;
  }
  return count;
}

/** Procura de novo só com falas novas da chamada e depois do intervalo. */
export function shouldAskForNames(input: {
  now: number;
  lastAskedAt: number | null;
  lastLineCount: number;
  lineCount: number;
}): boolean {
  if (input.lineCount - input.lastLineCount < LIVE_SUGGESTION_MIN_NEW_LINES) return false;
  return input.lastAskedAt === null || input.now - input.lastAskedAt >= LIVE_SUGGESTION_GAP_MS;
}
