'use client';

import { useCallback, useRef, useReducer, startTransition, useEffect, useState, memo } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useAutoScroll } from "@/hooks/useAutoScroll";
import { useTranscriptStreaming } from "@/hooks/useTranscriptStreaming";
import { ConfidenceIndicator } from "./ConfidenceIndicator";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";
import { RecordingStatusBar } from "./RecordingStatusBar";
import { motion, AnimatePresence } from "framer-motion";
import { TranscriptSegmentData } from "@/types";
import { speakerDisplay } from "@/lib/speakerLabel";
import { namesOfOtherVoices, speakerChoices, type SpeakerChoice } from "@/lib/speakerChoices";
import { SpeakerNamePicker } from "@/components/Speakers/SpeakerNamePicker";
import { transcriptDisplayText } from "@/lib/transcriptText";
import { splitByRanges, type FindRange } from "@/lib/documentFind";

/** Busca no documento: ocorrências por trecho, a atual e o pedido de rolagem. */
export interface TranscriptFindState {
    /** Ocorrências de cada trecho, pelo id do trecho. */
    ranges: Map<string, FindRange[]>;
    /** Trecho e posição (dentro do trecho) da ocorrência atual. */
    currentSegmentId: string | null;
    currentOccurrence: number;
    /** Índice do trecho a mostrar; `focusNonce` muda a cada pedido. */
    focusIndex: number;
    focusNonce: number;
}

export interface VirtualizedTranscriptViewProps {
    /** Transcript segments to display */
    segments: TranscriptSegmentData[];
    /** Whether recording is in progress */
    isRecording?: boolean;
    /** Whether recording is paused */
    isPaused?: boolean;
    /** Whether processing/finalizing transcription */
    isProcessing?: boolean;
    /** Whether stopping */
    isStopping?: boolean;
    /** Enable streaming effect for latest segment */
    enableStreaming?: boolean;
    /** Show confidence indicators */
    showConfidence?: boolean;
    /** Completely disable auto-scroll behavior (for meeting details page) */
    disableAutoScroll?: boolean;

    // Pagination props (infinite scroll)
    hasMore?: boolean;
    isLoadingMore?: boolean;
    totalCount?: number;
    loadedCount?: number;
    onLoadMore?: () => void;
    onRenameSpeaker?: (speakerKey: string, displayName: string) => void;
    /** De onde vêm os nomes oferecidos ao dizer quem é uma voz. */
    speakerNameSources?: SpeakerNameSources;
    /** Frase do seletor de nome; diz até onde o nome vale. */
    renameScope?: string;
    /** Busca dentro da reunião (⌘F / Ctrl+F). */
    find?: TranscriptFindState;
}

export interface SpeakerNameSources {
    participants?: readonly string[];
    savedVoices?: readonly string[];
    /** Nome sugerido para cada voz (chave da voz → nome). */
    suggestions?: Readonly<Record<string, string>>;
}

// Threshold for enabling virtualization (below this, use simple rendering)
const VIRTUALIZATION_THRESHOLD = 10;

// Helper function to format seconds as recording-relative time [MM:SS]
function formatRecordingTime(seconds: number | undefined): string {
    if (seconds === undefined) return '[--:--]';

    const totalSeconds = Math.floor(seconds);
    const minutes = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;

    return `[${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}]`;
}

// Memoized transcript segment component
const TranscriptSegment = memo(function TranscriptSegment({
    id,
    timestamp,
    text,
    confidence,
    isStreaming,
    showConfidence,
    speaker,
    speakerKey,
    onRenameSpeaker,
    getSpeakerChoices,
    renameScope,
    findRanges,
    currentOccurrence = -1,
}: {
    id: string;
    timestamp: number;
    text: string;
    confidence?: number;
    isStreaming: boolean;
    showConfidence: boolean;
    speaker?: string;
    speakerKey?: string;
    onRenameSpeaker?: (speakerKey: string, displayName: string) => void;
    getSpeakerChoices?: (speakerKey: string, currentName: string) => SpeakerChoice[];
    renameScope?: string;
    findRanges?: FindRange[];
    /** Posição da ocorrência atual neste trecho; -1 quando ela está em outro. */
    currentOccurrence?: number;
}) {
    const speakerLabel = speakerDisplay(speaker);
    const displayText = transcriptDisplayText(text);
    const content = findRanges && findRanges.length > 0
        ? splitByRanges(displayText, findRanges).map((part, index) =>
            part.match === null ? (
                part.text
            ) : (
                <mark
                    key={index}
                    className="find-match"
                    data-find-current={part.match === currentOccurrence ? 'true' : undefined}
                >
                    {part.text}
                </mark>
            ))
        : displayText;

    return (
        <div id={`segment-${id}`} className="mb-3">
            <div className="flex items-start gap-2">
                <Tooltip>
                    <TooltipTrigger>
                        <span className="text-xs text-muted-foreground/80 mt-1 flex-shrink-0 min-w-[50px]">
                            {formatRecordingTime(timestamp)}
                        </span>
                    </TooltipTrigger>
                    <TooltipContent>
                        {confidence !== undefined && showConfidence && (
                            <ConfidenceIndicator confidence={confidence} showIndicator={showConfidence} />
                        )}
                    </TooltipContent>
                </Tooltip>
                <div className="flex-1">
                    {speakerLabel && (
                        speakerKey && onRenameSpeaker ? (
                            <SpeakerNamePicker
                                choices={() => getSpeakerChoices?.(speakerKey, speakerLabel) ?? []}
                                onPick={(name) => onRenameSpeaker(speakerKey, name)}
                                scope={renameScope}
                                title="Dizer quem é esta voz"
                                ariaLabel={`${speakerLabel}. Dizer quem é esta voz`}
                                triggerClassName="mb-0.5 text-[11px] font-medium text-muted-foreground underline decoration-dotted underline-offset-2 hover:text-foreground focus-visible:text-foreground focus-visible:outline-none"
                            >
                                {speakerLabel}
                            </SpeakerNamePicker>
                        ) : (
                            <p className="text-[11px] font-medium text-muted-foreground mb-0.5">{speakerLabel}</p>
                        )
                    )}
                    {isStreaming ? (
                        <div className="bg-muted border border-border rounded-lg px-3 py-2">
                            <p className="text-base text-foreground leading-relaxed">{content}</p>
                        </div>
                    ) : (
                        <p className="text-base text-foreground leading-relaxed">{content}</p>
                    )}
                </div>
            </div>
        </div>
    );
});

export const VirtualizedTranscriptView: React.FC<VirtualizedTranscriptViewProps> = ({
    segments,
    isRecording = false,
    isPaused = false,
    isProcessing = false,
    isStopping = false,
    enableStreaming = false,
    showConfidence = true,
    disableAutoScroll = false,
    hasMore = false,
    isLoadingMore = false,
    totalCount = 0,
    loadedCount = 0,
    onLoadMore,
    onRenameSpeaker,
    speakerNameSources,
    renameScope,
    find,
}) => {
    // Os nomes oferecidos são calculados quando o seletor abre, sobre as falas
    // daquele momento: a função fica estável e as linhas memorizadas não refazem.
    const segmentsRef = useRef(segments);
    segmentsRef.current = segments;
    const getSpeakerChoices = useCallback(
        (speakerKey: string, currentName: string) => speakerChoices({
            currentName,
            suggestion: speakerNameSources?.suggestions?.[speakerKey],
            participants: speakerNameSources?.participants,
            savedVoices: speakerNameSources?.savedVoices,
            takenByOthers: namesOfOtherVoices(segmentsRef.current, speakerKey),
        }),
        [speakerNameSources],
    );
    // Create scroll ref first - shared between virtualizer and auto-scroll hook
    const scrollRef = useRef<HTMLDivElement>(null);
    // Ref for infinite scroll trigger element
    const loadMoreTriggerRef = useRef<HTMLDivElement>(null);

    // Force re-render without flushSync (avoids React warning)
    const [, rerender] = useReducer((x: number) => x + 1, 0);

    // Setup virtualizer for efficient rendering of large lists
    const virtualizer = useVirtualizer({
        count: segments.length,
        getScrollElement: () => scrollRef.current,
        estimateSize: () => 60, // Estimated height per segment
        // PERFORMANCE: measured heights follow the segment, not its index, so
        // loading older pages or re-sorting does not re-measure every row.
        getItemKey: (index) => segments[index]?.id ?? index,
        overscan: 10, // Render extra items above/below viewport
        onChange: () => {
            startTransition(() => {
                rerender();
            });
        },
    });

    // Custom hook for auto-scrolling (supports both virtualized and non-virtualized)
    useAutoScroll({
        scrollRef,
        segments,
        isRecording,
        isPaused,
        virtualizer,
        virtualizationThreshold: VIRTUALIZATION_THRESHOLD,
        disableAutoScroll,
    });

    // Streaming text effect hook (typewriter animation for new transcripts)
    const { streamingSegmentId, getDisplayText } = useTranscriptStreaming(
        segments,
        isRecording,
        enableStreaming
    );

    // Infinite scroll: IntersectionObserver to trigger loading more
    useEffect(() => {
        if (!onLoadMore || !hasMore || isLoadingMore || isRecording || segments.length === 0) {
            return;
        }

        const triggerElement = loadMoreTriggerRef.current;
        if (!triggerElement) return;

        const observer = new IntersectionObserver(
            (entries) => {
                if (entries[0].isIntersecting && hasMore && !isLoadingMore) {
                    onLoadMore();
                }
            },
            {
                root: null,
                rootMargin: '100px',
                threshold: 0,
            }
        );

        observer.observe(triggerElement);

        return () => observer.disconnect();
    }, [hasMore, isLoadingMore, onLoadMore, isRecording, segments.length]);

    // Scroll-based fallback for fast scrolling
    useEffect(() => {
        if (!onLoadMore || !hasMore || isLoadingMore || isRecording) return;

        const scrollElement = scrollRef.current;
        if (!scrollElement) return;

        let ticking = false;

        const handleScroll = () => {
            if (ticking || isLoadingMore || !hasMore) return;

            ticking = true;
            requestAnimationFrame(() => {
                const { scrollTop, scrollHeight, clientHeight } = scrollElement;
                const scrollBottom = scrollHeight - scrollTop - clientHeight;

                // Trigger load when within 200px of bottom
                if (scrollBottom < 200 && hasMore && !isLoadingMore) {
                    onLoadMore();
                }
                ticking = false;
            });
        };

        scrollElement.addEventListener('scroll', handleScroll, { passive: true });
        return () => scrollElement.removeEventListener('scroll', handleScroll);
    }, [onLoadMore, hasMore, isLoadingMore, isRecording]);

    // Use simple rendering for small lists, virtualization for large lists
    const useVirtualization = segments.length >= VIRTUALIZATION_THRESHOLD;

    // Busca no documento: leva a ocorrência atual para a área visível. Numa
    // lista virtualizada o trecho pode nem estar no DOM; o virtualizador rola
    // até ele e, quando ele aparece, a marca atual é centralizada.
    const focusNonce = find?.focusNonce ?? 0;
    const focusIndex = find?.focusIndex ?? -1;
    useEffect(() => {
        if (!focusNonce || focusIndex < 0 || focusIndex >= segments.length) return;
        const scroller = scrollRef.current;
        if (!scroller) return;
        const segmentId = segments[focusIndex].id;
        if (useVirtualization) {
            virtualizer.scrollToIndex(focusIndex, { align: 'center' });
        }
        let frame = 0;
        let attempts = 0;
        const reveal = () => {
            const mark = scroller.querySelector<HTMLElement>('mark[data-find-current="true"]');
            const target = mark ?? scroller.querySelector<HTMLElement>(`[id="segment-${CSS.escape(segmentId)}"]`);
            // Painel recém-mostrado (aba ou visão "Transcrição") ainda sem layout: tenta no próximo quadro.
            if (target && target.getClientRects().length > 0) {
                target.scrollIntoView({ block: 'center', inline: 'nearest' });
                return;
            }
            if (attempts++ < 10) frame = requestAnimationFrame(reveal);
        };
        // Espera o virtualizador medir e desenhar os trechos da nova posição.
        frame = requestAnimationFrame(() => {
            frame = requestAnimationFrame(reveal);
        });
        return () => cancelAnimationFrame(frame);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [focusNonce]);

    return (
        <div ref={scrollRef} className="flex flex-col h-full overflow-y-auto px-4 py-2">
            {/* Recording Status Bar - Sticky at top, always visible when recording */}
            <AnimatePresence>
                {isRecording && (
                    <div className="sticky top-0 z-10 bg-background pb-2">
                        <RecordingStatusBar isPaused={isPaused} />
                    </div>
                )}
            </AnimatePresence>

            {/* Content - add padding when recording to prevent overlap */}
            <div className={isRecording ? 'pt-2' : ''}>
            {segments.length === 0 ? (
                // Empty state
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="text-center text-muted-foreground mt-[18vh]"
                >
                    {isRecording ? (
                        <>
                            <div className="flex items-center justify-center mb-3">
                                <div className={`w-3 h-3 rounded-full ${isPaused ? 'bg-warning' : 'bg-recording animate-pulse'}`}></div>
                            </div>
                            <p className="text-sm text-muted-foreground">
                                {isPaused ? 'Gravação pausada' : 'Ouvindo…'}
                            </p>
                            <p className="text-xs mt-1 text-muted-foreground/80">
                                {isPaused ? 'Retome para continuar gravando.' : 'A transcrição aparece aqui assim que alguém falar.'}
                            </p>
                        </>
                    ) : (
                        <>
                            <p className="text-base font-medium text-foreground">Pronto para gravar</p>
                            <p className="mt-1 text-sm">Use o botão vermelho abaixo para iniciar a gravação e ver a transcrição ao vivo.</p>
                        </>
                    )}
                </motion.div>
            ) : useVirtualization ? (
                // Virtualized rendering for large lists
                <>
                    <div
                        style={{
                            height: virtualizer.getTotalSize(),
                            width: "100%",
                            position: "relative",
                        }}
                    >
                        {virtualizer.getVirtualItems().map((virtualRow) => {
                            const segment = segments[virtualRow.index];
                            const isStreaming = streamingSegmentId === segment.id;

                            return (
                                <div
                                    key={segment.id}
                                    data-index={virtualRow.index}
                                    ref={virtualizer.measureElement}
                                    style={{
                                        position: "absolute",
                                        top: 0,
                                        left: 0,
                                        width: "100%",
                                        transform: `translateY(${virtualRow.start}px)`,
                                    }}
                                >
                                    <TranscriptSegment
                                        id={segment.id}
                                        timestamp={segment.timestamp}
                                        text={getDisplayText(segment)}
                                        confidence={segment.confidence}
                                        isStreaming={isStreaming}
                                        showConfidence={showConfidence}
                                        speaker={segment.speaker}
                                        speakerKey={segment.speakerKey}
                                        onRenameSpeaker={onRenameSpeaker}
                                        getSpeakerChoices={getSpeakerChoices}
                                        renameScope={renameScope}
                                        findRanges={find?.ranges.get(segment.id)}
                                        currentOccurrence={find?.currentSegmentId === segment.id ? find.currentOccurrence : -1}
                                    />
                                </div>
                            );
                        })}
                    </div>

                    {/* Infinite scroll trigger and loading indicator */}
                    {(hasMore || isLoadingMore) && !isRecording && segments.length > 0 && (
                        <div ref={loadMoreTriggerRef} className="flex justify-center items-center py-4 mt-2">
                            {isLoadingMore ? (
                                <div className="flex items-center gap-2 text-muted-foreground">
                                    <div className="w-4 h-4 border-2 border-border border-t-gray-600 rounded-full animate-spin" />
                                    <span className="text-sm">Carregando mais...</span>
                                </div>
                            ) : hasMore && totalCount > 0 ? (
                                <span className="text-sm text-muted-foreground/80">
                                    Mostrando {loadedCount} de {totalCount} trechos
                                </span>
                            ) : null}
                        </div>
                    )}

                    {/* Listening indicator when recording */}
                    {!isStopping && isRecording && !isPaused && !isProcessing && segments.length > 0 && (
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="flex items-center gap-2 mt-4 text-muted-foreground"
                        >
                            <div className="w-2 h-2 bg-primary rounded-full animate-pulse"></div>
                            <span className="text-sm">Ouvindo...</span>
                        </motion.div>
                    )}
                </>
            ) : (
                // Simple rendering for small lists (better animations)
                <>
                    <div className="space-y-1">
                        {segments.map((segment) => {
                            const isStreaming = streamingSegmentId === segment.id;

                            return (
                                <motion.div
                                    key={segment.id}
                                    initial={{ opacity: 0, y: 5 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ duration: 0.15 }}
                                >
                                    <TranscriptSegment
                                        id={segment.id}
                                        timestamp={segment.timestamp}
                                        text={getDisplayText(segment)}
                                        confidence={segment.confidence}
                                        isStreaming={isStreaming}
                                        showConfidence={showConfidence}
                                        speaker={segment.speaker}
                                        speakerKey={segment.speakerKey}
                                        onRenameSpeaker={onRenameSpeaker}
                                        getSpeakerChoices={getSpeakerChoices}
                                        renameScope={renameScope}
                                        findRanges={find?.ranges.get(segment.id)}
                                        currentOccurrence={find?.currentSegmentId === segment.id ? find.currentOccurrence : -1}
                                    />
                                </motion.div>
                            );
                        })}
                    </div>

                    {/* Infinite scroll trigger (for small lists that grow) */}
                    {(hasMore || isLoadingMore) && !isRecording && segments.length > 0 && (
                        <div ref={loadMoreTriggerRef} className="flex justify-center items-center py-4 mt-2">
                            {isLoadingMore ? (
                                <div className="flex items-center gap-2 text-muted-foreground">
                                    <div className="w-4 h-4 border-2 border-border border-t-gray-600 rounded-full animate-spin" />
                                    <span className="text-sm">Carregando mais...</span>
                                </div>
                            ) : hasMore && totalCount > 0 ? (
                                <span className="text-sm text-muted-foreground/80">
                                    Mostrando {loadedCount} de {totalCount} trechos
                                </span>
                            ) : null}
                        </div>
                    )}

                    {/* Listening indicator when recording */}
                    {!isStopping && isRecording && !isPaused && !isProcessing && segments.length > 0 && (
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="flex items-center gap-2 mt-4 text-muted-foreground"
                        >
                            <div className="w-2 h-2 bg-primary rounded-full animate-pulse"></div>
                            <span className="text-sm">Ouvindo...</span>
                        </motion.div>
                    )}
                </>
            )}
            </div>
        </div>
    );
};
