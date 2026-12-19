/**
 * Same rules as `src-tauri/src/transcript_hygiene.rs`: lines that only add noise
 * to model input. Echo is a microphone line that repeats a system line (the
 * other people coming out of the speakers); filler-only lines are "yeah.",
 * "mm-hmm.", "é." alone. The saved transcript is not changed.
 */

const ECHO_WINDOW_SECONDS = 4;
const ECHO_SIMILARITY = 0.6;
const SHORT_ECHO_WINDOW_SECONDS = 1.5;

const FILLERS = new Set([
  'yeah', 'yep', 'mm', 'mmm', 'hmm', 'mhm', 'mm-hmm', 'mmhmm', 'uh', 'uhm', 'um', 'uh-huh',
  'oh', 'ah', 'eh', 'okay', 'ok', 'é', 'ãh', 'aham', 'ahã', 'uhum', 'hum', 'hã', 'né', 'tá',
]);
const FRAGMENTS = new Set(['so', 'and', 'but', 'well', 'i', 'then', 'e', 'mas', 'então', 'aí']);

export function hygieneWords(text: string): string[] {
  const cleaned = Array.from(text)
    .map((ch) => (/[\p{L}\p{N}'-]/u.test(ch) ? ch.toLowerCase() : ' '))
    .join('');
  return cleaned
    .split(/\s+/)
    .map((word) => word.replace(/^[-']+|[-']+$/g, ''))
    .filter(Boolean);
}

export function isFillerOnly(text: string): boolean {
  const found = hygieneWords(text);
  if (found.length === 0) return false;
  const short = found.length <= 2;
  return found.every((word) => FILLERS.has(word) || (short && FRAGMENTS.has(word)));
}

function jaccard(left: string[], right: string[]): number {
  const a = new Set(left);
  const b = new Set(right);
  const union = new Set([...a, ...b]).size;
  if (union === 0) return 0;
  let shared = 0;
  a.forEach((word) => {
    if (b.has(word)) shared += 1;
  });
  return shared / union;
}

function sameWords(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((word, index) => word === right[index]);
}

export function isEcho(micWords: string[], micStart: number, systemWords: string[], systemStart: number): boolean {
  if (micWords.length === 0 || systemWords.length === 0) return false;
  const gap = Math.abs(micStart - systemStart);
  if (gap > ECHO_WINDOW_SECONDS) return false;
  if (micWords.length < 2 || systemWords.length < 2) {
    return gap <= SHORT_ECHO_WINDOW_SECONDS && sameWords(micWords, systemWords);
  }
  return sameWords(micWords, systemWords) || jaccard(micWords, systemWords) >= ECHO_SIMILARITY;
}

export interface HygieneLine {
  text: string;
  speaker_key?: string | null;
  audio_start_time?: number | null;
}

function channelOf(key?: string | null): string | undefined {
  return key ? key.split(':')[0] : undefined;
}

/** Lines in time order; true for the lines a model should see. */
export function keepMask(lines: HygieneLine[]): boolean[] {
  const tokens = lines.map((line) => hygieneWords(line.text));
  const keep = lines.map((line) => !isFillerOnly(line.text));
  lines.forEach((line, index) => {
    const start = line.audio_start_time;
    if (!keep[index] || channelOf(line.speaker_key) !== 'mic' || start == null) return;
    const echoes = (other: number) => {
      const candidate = lines[other];
      const otherStart = candidate.audio_start_time;
      return channelOf(candidate.speaker_key) === 'system'
        && otherStart != null
        && isEcho(tokens[index], start, tokens[other], otherStart);
    };
    for (let other = index - 1; other >= 0; other -= 1) {
      const value = lines[other].audio_start_time;
      if (value != null && start - value > ECHO_WINDOW_SECONDS) break;
      if (echoes(other)) {
        keep[index] = false;
        return;
      }
    }
    for (let other = index + 1; other < lines.length; other += 1) {
      const value = lines[other].audio_start_time;
      if (value != null && value - start > ECHO_WINDOW_SECONDS) break;
      if (echoes(other)) {
        keep[index] = false;
        return;
      }
    }
  });
  return keep;
}

/** The lines a model should see, in the same order. */
export function linesForModel<T extends HygieneLine>(lines: T[]): T[] {
  const keep = keepMask(lines);
  const kept = lines.filter((_, index) => keep[index]);
  // A transcript made only of fillers still goes as it is, so nothing that
  // used to produce a summary now fails for lack of text.
  return kept.length > 0 ? kept : lines;
}
