/**
 * Busca dentro do documento aberto (REQUISITOS_DESKTOP.md §3 e §7: "Cmd/Ctrl+F
 * no documento"). Lógica pura: encontrar ocorrências, contar, navegar e
 * escrever o texto da contagem. A tela da reunião usa estas funções na
 * transcrição (dados, porque a lista é virtualizada) e no resumo (DOM do editor).
 *
 * Também guarda quem trata ⌘F no momento: a página da reunião se registra ao
 * abrir e sai ao fechar. Sem registro, ⌘F abre a busca nas reuniões.
 */

export interface FindRange {
  start: number;
  end: number;
}

/**
 * Texto em minúsculas e sem acentos, com o índice do caractere original de cada
 * unidade do texto dobrado. "Reunião" vira "reuniao" com o mapa [0,1,2,3,4,5,6].
 */
export function foldWithMap(text: string): { folded: string; map: number[] } {
  let folded = '';
  const map: number[] = [];
  let i = 0;
  while (i < text.length) {
    const code = text.codePointAt(i)!;
    // Caminho rápido para ASCII (a maior parte do texto): só minúsculas, mapa 1:1.
    if (code < 0x80) {
      folded += code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : text[i];
      map.push(i);
      i += 1;
      continue;
    }
    const char = String.fromCodePoint(code);
    const piece = char.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    for (let k = 0; k < piece.length; k++) {
      folded += piece[k];
      map.push(i);
    }
    i += char.length;
  }
  return { folded, map };
}

/** Termo de busca normalizado; vazio quando só há espaços. */
export function normalizeQuery(query: string): string {
  if (!query.trim()) return '';
  return foldWithMap(query).folded;
}

/**
 * Ocorrências de `query` em `text`, sem diferenciar maiúsculas nem acentos
 * ("reuniao" acha "Reunião"). Os índices são do texto original. Não sobrepõe
 * ocorrências e não monta expressão regular com o termo digitado.
 */
export function findMatches(text: string, query: string): FindRange[] {
  const needle = normalizeQuery(query);
  if (!needle || !text) return [];
  return findFolded({ text, ...foldWithMap(text) }, needle);
}

/** Texto já dobrado, para não dobrar de novo a cada tecla. */
export interface PreparedText {
  text: string;
  folded: string;
  map: number[];
}

export function prepareText(text: string): PreparedText {
  return { text, ...foldWithMap(text) };
}

/** Ocorrências de um termo já normalizado (`normalizeQuery`) num texto preparado. */
export function findFolded({ text, folded, map }: PreparedText, needle: string): FindRange[] {
  if (!needle || !text) return [];
  const result: FindRange[] = [];
  let from = 0;
  while (from <= folded.length - needle.length) {
    const at = folded.indexOf(needle, from);
    if (at === -1) break;
    const lastIndex = map[at + needle.length - 1];
    const lastChar = String.fromCodePoint(text.codePointAt(lastIndex)!);
    const range = { start: map[at], end: lastIndex + lastChar.length };
    // Um caractere que se expande ao dobrar (ex.: "ﬁ") não gera duas ocorrências.
    const previous = result[result.length - 1];
    if (!previous || range.start >= previous.end) result.push(range);
    from = at + needle.length;
  }
  return result;
}

/** Próximo índice (direção 1) ou anterior (-1), dando a volta nas pontas. */
export function stepIndex(current: number, total: number, direction: 1 | -1): number {
  if (total <= 0) return -1;
  if (current < 0 || current >= total) return direction === 1 ? 0 : total - 1;
  return (current + direction + total) % total;
}

/** Índice válido depois que o total mudou (edição do resumo, transcrição recarregada). */
export function clampIndex(current: number, total: number): number {
  if (total <= 0) return -1;
  if (current < 0) return 0;
  return Math.min(current, total - 1);
}

/** Texto visível ("3 de 12") e texto anunciado ao leitor de tela. */
export function formatFindStatus(current: number, total: number, query: string): { visual: string; spoken: string } {
  if (!query.trim()) return { visual: '', spoken: '' };
  if (total <= 0) return { visual: 'Nenhum resultado', spoken: 'Nenhum resultado' };
  const position = current >= 0 && current < total ? current + 1 : 0;
  const noun = total === 1 ? 'resultado' : 'resultados';
  return {
    visual: `${position} de ${total}`,
    spoken: position ? `Resultado ${position} de ${total}` : `${total} ${noun}`,
  };
}

/** Ocorrências de uma lista de trechos (segmentos da transcrição), na ordem da lista. */
export interface ItemMatch {
  itemIndex: number;
  itemId: string;
  /** Posição desta ocorrência entre as do mesmo trecho. */
  occurrence: number;
  range: FindRange;
}

export function findInItems(items: Array<{ id: string; text: string }>, query: string): ItemMatch[] {
  return findInPreparedItems(items.map((item) => ({ id: item.id, prepared: prepareText(item.text) })), query);
}

/** Igual a `findInItems`, com os textos já preparados uma vez (transcrições longas). */
export function findInPreparedItems(items: Array<{ id: string; prepared: PreparedText }>, query: string): ItemMatch[] {
  const needle = normalizeQuery(query);
  if (!needle) return [];
  const result: ItemMatch[] = [];
  items.forEach((item, itemIndex) => {
    findFolded(item.prepared, needle).forEach((range, occurrence) => {
      result.push({ itemIndex, itemId: item.id, occurrence, range });
    });
  });
  return result;
}

/** Ocorrências agrupadas por trecho, para cada trecho desenhar só as suas. */
export function groupRangesByItem(matches: ItemMatch[]): Map<string, FindRange[]> {
  const map = new Map<string, FindRange[]>();
  for (const match of matches) {
    const list = map.get(match.itemId) ?? [];
    list.push(match.range);
    map.set(match.itemId, list);
  }
  return map;
}

/** Pedaços de um texto com ou sem destaque; `match` é a posição da ocorrência no texto. */
export function splitByRanges(text: string, ranges: FindRange[] | undefined): Array<{ text: string; match: number | null }> {
  if (!ranges || ranges.length === 0) return [{ text, match: null }];
  const parts: Array<{ text: string; match: number | null }> = [];
  let cursor = 0;
  ranges.forEach((range, index) => {
    if (range.start > cursor) parts.push({ text: text.slice(cursor, range.start), match: null });
    parts.push({ text: text.slice(range.start, range.end), match: index });
    cursor = range.end;
  });
  if (cursor < text.length) parts.push({ text: text.slice(cursor), match: null });
  return parts;
}

/**
 * Busca em texto quebrado em vários nós (o editor do resumo divide uma frase em
 * nós de negrito, itálico, link). Os pedaços do mesmo bloco são juntados; uma
 * ocorrência não atravessa dois blocos. Devolve, para cada ocorrência, o pedaço
 * e o deslocamento do início e do fim, prontos para montar um Range.
 */
export interface TextPiece<T> {
  node: T;
  text: string;
  /** Pedaços com a mesma chave pertencem ao mesmo bloco (parágrafo, item, título). */
  block: unknown;
}

export interface PieceMatch<T> {
  startNode: T;
  startOffset: number;
  endNode: T;
  endOffset: number;
}

export function findInPieces<T>(pieces: TextPiece<T>[], query: string): PieceMatch<T>[] {
  if (!normalizeQuery(query)) return [];
  const result: PieceMatch<T>[] = [];
  let i = 0;
  while (i < pieces.length) {
    const block = pieces[i].block;
    const group: Array<{ piece: TextPiece<T>; offset: number }> = [];
    let joined = '';
    while (i < pieces.length && pieces[i].block === block) {
      group.push({ piece: pieces[i], offset: joined.length });
      joined += pieces[i].text;
      i++;
    }
    const locate = (position: number, isEnd: boolean) => {
      // Fim exato de um pedaço fica no próprio pedaço, não no começo do seguinte.
      for (let g = group.length - 1; g >= 0; g--) {
        const { piece, offset } = group[g];
        if (isEnd ? position > offset : position >= offset) {
          return { node: piece.node, offset: Math.min(position - offset, piece.text.length) };
        }
      }
      return { node: group[0].piece.node, offset: 0 };
    };
    for (const range of findMatches(joined, query)) {
      const start = locate(range.start, false);
      const end = locate(range.end, true);
      result.push({ startNode: start.node, startOffset: start.offset, endNode: end.node, endOffset: end.offset });
    }
  }
  return result;
}

/* ------------------------------------------------------------------------- */
/* Quem trata ⌘F, ⌘G e ⇧⌘G agora                                              */
/* ------------------------------------------------------------------------- */

export interface DocumentFindHandlers {
  open: () => void;
  next: () => void;
  previous: () => void;
}

let activeHandlers: DocumentFindHandlers | null = null;

/** A tela com documento se registra ao abrir; a função devolvida a retira. */
export function registerDocumentFind(handlers: DocumentFindHandlers): () => void {
  activeHandlers = handlers;
  return () => {
    if (activeHandlers === handlers) activeHandlers = null;
  };
}

export function getDocumentFind(): DocumentFindHandlers | null {
  return activeHandlers;
}
