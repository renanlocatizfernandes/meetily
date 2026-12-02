/**
 * Texto de um trecho da transcrição como aparece na tela, sem as hesitações
 * ("uh", "um", "eh"...). A busca no documento procura neste texto, para que as
 * posições batam com o que está desenhado.
 */
const STOP_WORDS = ['uh', 'um', 'er', 'ah', 'hmm', 'hm', 'eh', 'oh'];
const STOP_PATTERNS = STOP_WORDS.map((word) => new RegExp(`\\b${word}\\b[,\\s]*`, 'gi'));

export function cleanStopWords(text: string): string {
  let cleanedText = text;
  for (const pattern of STOP_PATTERNS) {
    cleanedText = cleanedText.replace(pattern, ' ');
  }
  return cleanedText.replace(/\s+/g, ' ').trim();
}

export function transcriptDisplayText(text: string): string {
  return cleanStopWords(text) || (text.trim() === '' ? '[Silêncio]' : text);
}
