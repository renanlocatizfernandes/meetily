import { describe, expect, test } from 'bun:test';
import {
  clampIndex,
  findInItems,
  findInPieces,
  findMatches,
  foldWithMap,
  formatFindStatus,
  getDocumentFind,
  groupRangesByItem,
  registerDocumentFind,
  splitByRanges,
  stepIndex,
} from '../../src/lib/documentFind';
import { transcriptDisplayText } from '../../src/lib/transcriptText';

const slice = (text: string, query: string) => findMatches(text, query).map((r) => text.slice(r.start, r.end));

describe('documentFind: ocorrências', () => {
  test('ignora maiúsculas e acentos, com índices do texto original', () => {
    expect(slice('Reunião de revisão; REUNIAO semanal', 'reuniao')).toEqual(['Reunião', 'REUNIAO']);
    expect(slice('Ação e ação', 'AÇÃO')).toEqual(['Ação', 'ação']);
    expect(findMatches('café, cafe', 'cafe')).toEqual([{ start: 0, end: 4 }, { start: 6, end: 10 }]);
  });

  test('texto em forma decomposta (NFD) também é achado', () => {
    const nfd = 'reunião';
    expect(slice(nfd, 'reunião')).toEqual([nfd]);
  });

  test('termo vazio ou só com espaços não acha nada', () => {
    expect(findMatches('qualquer coisa', '')).toEqual([]);
    expect(findMatches('qualquer coisa', '   ')).toEqual([]);
    expect(findMatches('', 'a')).toEqual([]);
  });

  test('não sobrepõe ocorrências e trata o termo como texto, não expressão regular', () => {
    expect(findMatches('aaaa', 'aa')).toEqual([{ start: 0, end: 2 }, { start: 2, end: 4 }]);
    expect(slice('custo (R$ 10.00) e (r$ 10.00)', '(r$ 10.00)')).toEqual(['(R$ 10.00)', '(r$ 10.00)']);
    expect(findMatches('abc', '.*')).toEqual([]);
  });

  test('emoji e outros caracteres fora do plano básico mantêm os índices', () => {
    const text = '👍 Prazo: sexta';
    expect(slice(text, 'prazo')).toEqual(['Prazo']);
    expect(foldWithMap('👍a').map).toEqual([0, 0, 2]);
  });
});

describe('documentFind: navegação e contagem', () => {
  test('próximo e anterior dão a volta nas pontas', () => {
    expect(stepIndex(0, 3, 1)).toBe(1);
    expect(stepIndex(2, 3, 1)).toBe(0);
    expect(stepIndex(0, 3, -1)).toBe(2);
    expect(stepIndex(-1, 3, 1)).toBe(0);
    expect(stepIndex(-1, 3, -1)).toBe(2);
    expect(stepIndex(0, 0, 1)).toBe(-1);
  });

  test('índice continua válido quando o total muda', () => {
    expect(clampIndex(5, 3)).toBe(2);
    expect(clampIndex(-1, 3)).toBe(0);
    expect(clampIndex(1, 0)).toBe(-1);
  });

  test('texto da contagem e anúncio', () => {
    expect(formatFindStatus(2, 12, 'prazo')).toEqual({ visual: '3 de 12', spoken: 'Resultado 3 de 12' });
    expect(formatFindStatus(-1, 0, 'prazo')).toEqual({ visual: 'Nenhum resultado', spoken: 'Nenhum resultado' });
    expect(formatFindStatus(-1, 0, '  ')).toEqual({ visual: '', spoken: '' });
    expect(formatFindStatus(-1, 1, 'x').spoken).toBe('1 resultado');
  });
});

describe('documentFind: transcrição (dados)', () => {
  const segments = [
    { id: 'a', text: 'O prazo é sexta' },
    { id: 'b', text: 'sem nada' },
    { id: 'c', text: 'Prazo, prazo e PRAZO' },
  ];

  test('ocorrências na ordem dos trechos, com a posição dentro de cada trecho', () => {
    const matches = findInItems(segments, 'prazo');
    expect(matches.map((m) => [m.itemId, m.itemIndex, m.occurrence])).toEqual([
      ['a', 0, 0],
      ['c', 2, 0],
      ['c', 2, 1],
      ['c', 2, 2],
    ]);
    const byItem = groupRangesByItem(matches);
    expect(byItem.get('b')).toBeUndefined();
    expect(byItem.get('c')?.length).toBe(3);
  });

  test('procura no texto como aparece na tela (sem hesitações)', () => {
    const shown = transcriptDisplayText('uh então, um, o prazo');
    expect(shown).toBe('então, o prazo');
    expect(findInItems([{ id: 'x', text: shown }], 'um')).toEqual([]);
    expect(transcriptDisplayText('   ')).toBe('[Silêncio]');
  });

  test('divide o texto em pedaços com e sem destaque', () => {
    const text = 'O prazo e o Prazo';
    expect(splitByRanges(text, findMatches(text, 'prazo'))).toEqual([
      { text: 'O ', match: null },
      { text: 'prazo', match: 0 },
      { text: ' e o ', match: null },
      { text: 'Prazo', match: 1 },
    ]);
    expect(splitByRanges(text, undefined)).toEqual([{ text, match: null }]);
  });
});

describe('documentFind: resumo (texto quebrado em nós)', () => {
  test('ocorrência que atravessa negrito vira um intervalo único', () => {
    const p1 = {};
    const pieces = [
      { node: 'n1', text: 'Próximos ', block: p1 },
      { node: 'n2', text: 'pas', block: p1 },
      { node: 'n3', text: 'sos da equipe', block: p1 },
    ];
    expect(findInPieces(pieces, 'passos')).toEqual([
      { startNode: 'n2', startOffset: 0, endNode: 'n3', endOffset: 3 },
    ]);
  });

  test('ocorrência não atravessa dois blocos', () => {
    const pieces = [
      { node: 'n1', text: 'termina com pra', block: 'p1' },
      { node: 'n2', text: 'zo no outro', block: 'p2' },
    ];
    expect(findInPieces(pieces, 'prazo')).toEqual([]);
  });

  test('fim exato de um nó fica nele, não no começo do seguinte', () => {
    const pieces = [
      { node: 'n1', text: 'prazo', block: 'p' },
      { node: 'n2', text: ' final', block: 'p' },
    ];
    expect(findInPieces(pieces, 'prazo')).toEqual([
      { startNode: 'n1', startOffset: 0, endNode: 'n1', endOffset: 5 },
    ]);
  });
});

describe('documentFind: quem trata ⌘F', () => {
  test('registro da tela com documento e saída ao fechar', () => {
    expect(getDocumentFind()).toBeNull();
    const handlers = { open: () => {}, next: () => {}, previous: () => {} };
    const unregister = registerDocumentFind(handlers);
    expect(getDocumentFind()).toBe(handlers);
    unregister();
    expect(getDocumentFind()).toBeNull();
  });

  test('sair de uma tela antiga não apaga o registro da nova', () => {
    const first = { open: () => {}, next: () => {}, previous: () => {} };
    const second = { open: () => {}, next: () => {}, previous: () => {} };
    const unregisterFirst = registerDocumentFind(first);
    const unregisterSecond = registerDocumentFind(second);
    unregisterFirst();
    expect(getDocumentFind()).toBe(second);
    unregisterSecond();
    expect(getDocumentFind()).toBeNull();
  });
});
