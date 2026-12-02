'use client';

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { TranscriptSegmentData } from '@/types';
import type { TranscriptFindState } from '@/components/VirtualizedTranscriptView';
import {
  clampIndex,
  findInPieces,
  findInPreparedItems,
  formatFindStatus,
  groupRangesByItem,
  normalizeQuery,
  prepareText,
  registerDocumentFind,
  stepIndex,
  type TextPiece,
} from '@/lib/documentFind';
import { transcriptDisplayText } from '@/lib/transcriptText';

const MATCH_HIGHLIGHT = 'find-match';
const CURRENT_HIGHLIGHT = 'find-current';
const BLOCK_SELECTOR = '.bn-block-content, p, li, h1, h2, h3, h4, h5, h6, td, th, pre, blockquote';
const IGNORE_SELECTOR = 'button, script, style, [aria-hidden="true"], [data-find-ignore]';

/** CSS Custom Highlight API (WebKit do macOS atual e WebView2). Sem ela, a busca conta e rola, sem pintar. */
function highlightsSupported(): boolean {
  return typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined';
}

function clearHighlights() {
  if (!highlightsSupported()) return;
  CSS.highlights.delete(MATCH_HIGHLIGHT);
  CSS.highlights.delete(CURRENT_HIGHLIGHT);
}

/** Ocorrências no resumo, lidas do DOM do editor (BlockNote), como Ranges. */
function findInSummary(container: HTMLElement | null, query: string): Range[] {
  const content = container?.querySelector<HTMLElement>('[data-find-root="summary"] [data-find-content="summary"]');
  if (!content || !normalizeQuery(query)) return [];
  const root = content.querySelector<HTMLElement>('.ProseMirror') ?? content;
  const pieces: TextPiece<Text>[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    const parent = text.parentElement;
    if (!parent || !text.data || parent.closest(IGNORE_SELECTOR)) continue;
    pieces.push({ node: text, text: text.data, block: parent.closest(BLOCK_SELECTOR) ?? parent });
  }
  return findInPieces(pieces, query).map((match) => {
    const range = document.createRange();
    range.setStart(match.startNode, match.startOffset);
    range.setEnd(match.endNode, match.endOffset);
    return range;
  });
}

interface UseDocumentFindOptions {
  /** Elemento da página da reunião; o resumo é procurado dentro dele. */
  containerRef: RefObject<HTMLElement>;
  segments: TranscriptSegmentData[];
  hasMoreTranscript: boolean;
  onLoadAllTranscript?: () => void | Promise<void>;
  /** Mostra a aba da ocorrência (em janelas estreitas só uma aparece). */
  onRevealTab: (tab: 'transcript' | 'summary') => void;
}

/**
 * Busca dentro da reunião aberta (⌘F / Ctrl+F): transcrição e resumo, nessa
 * ordem (a transcrição fica à esquerda). A transcrição é virtualizada, então a
 * busca nela usa os dados; o resumo é procurado no DOM do editor e destacado
 * pela CSS Custom Highlight API, sem mexer no documento do BlockNote.
 */
export function useDocumentFind({
  containerRef,
  segments,
  hasMoreTranscript,
  onLoadAllTranscript,
  onRevealTab,
}: UseDocumentFindOptions) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const activeQuery = isOpen ? deferredQuery : '';
  const [current, setCurrent] = useState(-1);
  const [focusNonce, setFocusNonce] = useState(0);
  const [revealTranscriptNonce, setRevealTranscriptNonce] = useState(0);
  // Ocorrências do resumo e o termo para o qual foram calculadas.
  const [summary, setSummary] = useState<{ query: string; ranges: Range[] }>({ query: '', ranges: [] });
  const inputRef = useRef<HTMLInputElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  // Transcrição: procura no texto como ele aparece na tela. O texto é limpo e
  // dobrado uma vez por carga (só com a barra aberta); cada tecla só faz indexOf.
  const preparedSegments = useMemo(() => {
    if (!isOpen) return [];
    return segments.map((segment) => ({ id: segment.id, prepared: prepareText(transcriptDisplayText(segment.text)) }));
  }, [isOpen, segments]);
  const transcriptMatches = useMemo(
    () => findInPreparedItems(preparedSegments, activeQuery),
    [preparedSegments, activeQuery],
  );
  const transcriptRanges = useMemo(() => groupRangesByItem(transcriptMatches), [transcriptMatches]);

  const summaryReady = summary.query === activeQuery;
  const summaryRanges = useMemo(() => (summaryReady ? summary.ranges : []), [summaryReady, summary.ranges]);
  const total = transcriptMatches.length + summaryRanges.length;

  // Resumo: procura agora e de novo quando o texto muda (edição, resumo gerado).
  useEffect(() => {
    if (!isOpen || !normalizeQuery(activeQuery)) {
      setSummary({ query: activeQuery, ranges: [] });
      return;
    }
    const search = () => setSummary({ query: activeQuery, ranges: findInSummary(containerRef.current, activeQuery) });
    search();
    const observed = containerRef.current?.querySelector('[data-find-root="summary"]');
    if (!observed) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(search, 200);
    });
    observer.observe(observed, { childList: true, subtree: true, characterData: true });
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [isOpen, activeQuery, containerRef]);

  // Termo novo: vai para a primeira ocorrência. Total mudou por outro motivo: só corrige o índice.
  const lastQueryRef = useRef('');
  useEffect(() => {
    // Espera o resumo ser procurado com o termo novo, para a contagem não piscar.
    if (!summaryReady) return;
    if (activeQuery !== lastQueryRef.current) {
      lastQueryRef.current = activeQuery;
      setCurrent(total > 0 ? 0 : -1);
      if (total > 0) setFocusNonce((n) => n + 1);
      return;
    }
    setCurrent((value) => clampIndex(value, total));
  }, [activeQuery, total, summaryReady]);

  const currentInTranscript = current >= 0 && current < transcriptMatches.length;
  const currentTranscriptMatch = currentInTranscript ? transcriptMatches[current] : null;
  const currentSummaryRange = !currentInTranscript && current >= 0 ? summaryRanges[current - transcriptMatches.length] ?? null : null;

  // Mostra a aba e a visão certas no mesmo render em que a rolagem é pedida.
  const lastFocusRef = useRef(0);
  useEffect(() => {
    if (focusNonce === lastFocusRef.current) return;
    lastFocusRef.current = focusNonce;
    if (currentTranscriptMatch) {
      onRevealTab('transcript');
      setRevealTranscriptNonce((n) => n + 1);
    } else if (currentSummaryRange) {
      onRevealTab('summary');
      let frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          const element = currentSummaryRange.startContainer.parentElement;
          element?.scrollIntoView({ block: 'center', inline: 'nearest' });
        });
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [focusNonce, currentTranscriptMatch, currentSummaryRange, onRevealTab]);

  // Destaque do resumo.
  useEffect(() => {
    if (!highlightsSupported()) return;
    if (!isOpen || summaryRanges.length === 0) {
      clearHighlights();
      return;
    }
    const others = summaryRanges.filter((range) => range !== currentSummaryRange);
    CSS.highlights.set(MATCH_HIGHLIGHT, new Highlight(...others));
    if (currentSummaryRange) CSS.highlights.set(CURRENT_HIGHLIGHT, new Highlight(currentSummaryRange));
    else CSS.highlights.delete(CURRENT_HIGHLIGHT);
  }, [isOpen, summaryRanges, currentSummaryRange]);
  useEffect(() => clearHighlights, []);

  const transcriptFind: TranscriptFindState | undefined = useMemo(() => {
    if (!isOpen || transcriptMatches.length === 0) return undefined;
    return {
      ranges: transcriptRanges,
      currentSegmentId: currentTranscriptMatch?.itemId ?? null,
      currentOccurrence: currentTranscriptMatch?.occurrence ?? -1,
      focusIndex: currentTranscriptMatch?.itemIndex ?? -1,
      // Muda só quando a busca vai para uma ocorrência da transcrição.
      focusNonce: revealTranscriptNonce,
    };
  }, [isOpen, transcriptMatches.length, transcriptRanges, currentTranscriptMatch, revealTranscriptNonce]);

  // Comandos (⌘F, ⌘G, ⇧⌘G e os botões da barra). Lidos por ref: o registro é feito uma vez.
  const stateRef = useRef({ isOpen, current, total, hasMoreTranscript, onLoadAllTranscript });
  stateRef.current = { isOpen, current, total, hasMoreTranscript, onLoadAllTranscript };

  const focusInput = useCallback(() => {
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }, []);

  const open = useCallback(() => {
    const state = stateRef.current;
    if (!state.isOpen) {
      const active = document.activeElement;
      returnFocusRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
      setIsOpen(true);
      // A busca vale para a transcrição inteira, não só para as páginas já carregadas.
      if (state.hasMoreTranscript) void state.onLoadAllTranscript?.();
    }
    focusInput();
  }, [focusInput]);

  const close = useCallback(() => {
    setIsOpen(false);
    clearHighlights();
    const target = returnFocusRef.current;
    returnFocusRef.current = null;
    requestAnimationFrame(() => {
      if (target && target.isConnected) target.focus();
    });
  }, []);

  const go = useCallback((direction: 1 | -1) => {
    const state = stateRef.current;
    // Barra fechada: reabre com o último termo, já na primeira ocorrência.
    if (!state.isOpen) {
      open();
      return;
    }
    if (state.total === 0) return;
    setCurrent(stepIndex(state.current, state.total, direction));
    setFocusNonce((n) => n + 1);
  }, [open]);

  const next = useCallback(() => go(1), [go]);
  const previous = useCallback(() => go(-1), [go]);

  useEffect(() => registerDocumentFind({ open, next, previous }), [open, next, previous]);

  const status = formatFindStatus(current, total, activeQuery);
  const loadingTranscript = isOpen && hasMoreTranscript;
  // Texto da região aria-live (montada sempre, para o leitor anunciar ao reabrir).
  const announcement = !isOpen
    ? ''
    : loadingTranscript && status.spoken
      ? `${status.spoken}. Carregando o restante da transcrição.`
      : status.spoken;

  return {
    isOpen,
    query,
    setQuery,
    open,
    close,
    next,
    previous,
    status,
    total,
    inputRef,
    transcriptFind,
    revealTranscriptNonce,
    loadingTranscript,
    announcement,
  };
}
