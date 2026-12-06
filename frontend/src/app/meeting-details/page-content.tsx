"use client";
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion } from 'framer-motion';
import { MeetingSummary, SummaryProcessResponse } from '@/types';
import { useSidebar } from '@/components/Sidebar/SidebarProvider';
import Analytics from '@/lib/analytics';
import { invoke } from '@tauri-apps/api/core';
import { toast } from 'sonner';
import { TranscriptPanel } from '@/components/MeetingDetails/TranscriptPanel';
import { SummaryPanel } from '@/components/MeetingDetails/SummaryPanel';
import { MeetingTabs, readStoredMeetingTab, writeStoredMeetingTab, type MeetingTab } from '@/components/MeetingDetails/MeetingTabs';
import { ConversationView } from '@/components/MeetingDetails/ConversationView';
import { PeopleAndTasks } from '@/components/MeetingDetails/PeopleAndTasks';
import { ModelConfig } from '@/components/ModelSettingsModal';

// Custom hooks
import { useMeetingData } from '@/hooks/meeting-details/useMeetingData';
import { useSummaryGeneration } from '@/hooks/meeting-details/useSummaryGeneration';
import { useTemplates } from '@/hooks/meeting-details/useTemplates';
import { suggestedNameByVoice, useSpeakerSuggestions } from '@/hooks/meeting-details/useSpeakerSuggestions';
import { listParticipants, listSavedVoiceNames, onWorkspaceEvents } from '@/lib/workspace';
import { SpeakerSuggestions } from '@/components/MeetingDetails/SpeakerSuggestions';
import { useCopyOperations } from '@/hooks/meeting-details/useCopyOperations';
import { useMeetingOperations } from '@/hooks/meeting-details/useMeetingOperations';
import { useConfig } from '@/contexts/ConfigContext';
import { MoreHorizontal, Plus, Tags } from 'lucide-react';
import { ExportMenuItems } from '@/components/MeetingDetails/ExportMenuItems';
import { DocumentFindBar } from '@/components/MeetingDetails/DocumentFindBar';
import { useDocumentFind } from '@/hooks/meeting-details/useDocumentFind';
import { TopBar } from '@/components/Shell/TopBar';
import { InlineTitle, type InlineTitleHandle } from '@/components/Shell/InlineTitle';
import { IconButton } from '@/components/ui/icon-button';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { MeetingChips } from '@/components/Organize/MeetingChips';
import { useAutopilotResult } from '@/components/Autopilot/useAutopilotResult';
import { MeetingMenuItems, useMeetingActions } from '@/components/Organize/MeetingActions';
import { formatDuration, formatMeetingWhen, plainMeetingOrg } from '@/lib/organize';

export default function PageContent({
  meeting,
  summaryData,
  initialSummary,
  shouldAutoGenerate = false,
  onAutoGenerateComplete,
  onMeetingUpdated,
  onRefetchTranscripts,
  // Pagination props for efficient transcript loading
  segments,
  hasMore,
  isLoadingMore,
  totalCount,
  loadedCount,
  onLoadMore,
  onLoadAll,
}: {
  meeting: any;
  summaryData: MeetingSummary | null;
  initialSummary: SummaryProcessResponse | null;
  shouldAutoGenerate?: boolean;
  onAutoGenerateComplete?: () => void;
  onMeetingUpdated?: () => Promise<void>;
  onRefetchTranscripts?: () => Promise<void>;
  // Pagination props
  segments?: any[];
  hasMore?: boolean;
  isLoadingMore?: boolean;
  totalCount?: number;
  loadedCount?: number;
  onLoadMore?: () => void;
  onLoadAll?: () => Promise<void>;
}) {
  // State
  const [customPrompt, setCustomPrompt] = useState<string>('');
  // A caixa de contexto fica recolhida num botão; aberta, fica assim enquanto tiver texto.
  const [contextOpen, setContextOpen] = useState(false);
  const contextRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    setContextOpen(false);
  }, [meeting.id]);
  useEffect(() => {
    if (contextOpen) contextRef.current?.focus();
  }, [contextOpen]);
  const isRecording = false;
  // Aba aberta: a última escolhida (vale para todas as reuniões); sem escolha, o resumo.
  const [activeTab, setActiveTab] = useState<MeetingTab>(() => readStoredMeetingTab());
  // Muda quando as vozes mudam (nome dado, vozes recuperadas): a Conversa relê.
  const [speakersVersion, setSpeakersVersion] = useState(0);

  // Ref to store the modal open function from SummaryGeneratorButtonGroup
  const openModelSettingsRef = useRef<(() => void) | null>(null);
  const autoGenerationStartedMeetingIdRef = useRef<string | null>(null);

  // Sidebar context
  const { serverAddress, organizedMeetings, organizeAvailable } = useSidebar();
  const { actions: meetingActions, dialogs: meetingDialogs } = useMeetingActions();
  const titleRef = useRef<InlineTitleHandle>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  // Busca dentro da reunião (⌘F / Ctrl+F): transcrição e resumo.
  const revealTab = useCallback((tab: 'transcript' | 'summary') => setActiveTab(tab), []);
  const changeTab = useCallback((tab: MeetingTab) => {
    setActiveTab(tab);
    writeStoredMeetingTab(tab);
  }, []);
  const documentFind = useDocumentFind({
    containerRef: contentRef,
    segments: segments ?? [],
    hasMoreTranscript: !!hasMore,
    onLoadAllTranscript: onLoadAll,
    onRevealTab: revealTab,
  });

  // Get model config from ConfigContext
  const { modelConfig, setModelConfig, isModelConfigLoading } = useConfig();

  // Custom hooks
  const meetingData = useMeetingData({ meeting, summaryData, onMeetingUpdated });
  const templates = useTemplates({ meetingId: meeting.id, transcripts: meetingData.transcripts });

  const renameSpeaker = async (speakerKey: string, displayName: string) => {
    await invoke('rename_speaker', {
      meetingId: meeting.id,
      speakerKey,
      displayName,
    });
    await onRefetchTranscripts?.();
    setSpeakersVersion((value) => value + 1);
  };
  const speakerSuggestions = useSpeakerSuggestions(meeting.id, meetingData.transcripts.length, renameSpeaker, speakersVersion);

  // Nomes oferecidos ao dizer quem é uma voz: a sugestão da voz, os
  // participantes da reunião e as vozes salvas (que crescem a cada confirmação).
  const [meetingPeople, setMeetingPeople] = useState<string[]>([]);
  const [savedVoiceNames, setSavedVoiceNames] = useState<string[]>([]);
  useEffect(() => {
    const load = () => listParticipants(meeting.id).then((list) => setMeetingPeople(list.map((person) => person.name)));
    void load();
    return onWorkspaceEvents(['participants-updated'], load);
  }, [meeting.id]);
  useEffect(() => {
    void listSavedVoiceNames().then(setSavedVoiceNames);
  }, [speakersVersion]);
  const suggestedNames = useMemo(() => suggestedNameByVoice(speakerSuggestions.suggestions), [speakerSuggestions.suggestions]);
  const speakerNameSources = useMemo(
    () => ({ participants: meetingPeople, savedVoices: savedVoiceNames, suggestions: suggestedNames }),
    [meetingPeople, savedVoiceNames, suggestedNames],
  );

  // Reuniões salvas até a 1.5.0 perderam quem falou no banco, mas a pasta da
  // gravação guardou: ao abrir, as vozes voltam de lá (uma vez; depois não faz nada).
  const refetchTranscriptsRef = useRef(onRefetchTranscripts);
  refetchTranscriptsRef.current = onRefetchTranscripts;
  useEffect(() => {
    let cancelled = false;
    invoke<number>('restore_meeting_speakers', { meetingId: meeting.id })
      .then(async (restored) => {
        if (cancelled || !restored) return;
        await refetchTranscriptsRef.current?.();
        if (!cancelled) setSpeakersVersion((value) => value + 1);
      })
      .catch((error) => console.warn('Não foi possível recuperar as vozes da reunião', error));
    return () => {
      cancelled = true;
    };
  }, [meeting.id]);

  // Callback to register the modal open function
  const handleRegisterModalOpen = (openFn: () => void) => {
    console.log('📝 Registering modal open function in PageContent');
    openModelSettingsRef.current = openFn;
  };

  // Callback to trigger modal open (called from error handler)
  const handleOpenModelSettings = () => {
    console.log('🔔 Opening model settings from PageContent');
    if (openModelSettingsRef.current) {
      openModelSettingsRef.current();
    } else {
      console.warn('⚠️ Modal open function not yet registered');
    }
  };

  // Save model config to backend database and sync via event
  const handleSaveModelConfig = async (config?: ModelConfig) => {
    if (!config) return;
    try {
      await invoke('api_save_model_config', {
        provider: config.provider,
        model: config.model,
        whisperModel: config.whisperModel,
        apiKey: config.apiKey ?? null,
        ollamaEndpoint: config.ollamaEndpoint ?? null,
      });

      // Emit event so ConfigContext and other listeners stay in sync
      const { emit } = await import('@tauri-apps/api/event');
      await emit('model-config-updated', config);

      toast.success('Configurações do modelo salvas');
    } catch (error) {
      console.error('Failed to save model config:', error);
      toast.error('Não foi possível salvar as configurações do modelo');
    }
  };

  const summaryGeneration = useSummaryGeneration({
    initialSummary,
    meeting,
    transcripts: meetingData.transcripts,
    modelConfig: modelConfig,
    isModelConfigLoading,
    selectedTemplate: templates.selectedTemplate,
    onMeetingUpdated,
    updateMeetingTitle: meetingData.updateMeetingTitle,
    setAiSummary: meetingData.setAiSummary,
    onOpenModelSettings: handleOpenModelSettings,
  });

  const copyOperations = useCopyOperations({
    meeting,
    transcripts: meetingData.transcripts,
    meetingTitle: meetingData.meetingTitle,
    aiSummary: meetingData.aiSummary,
    blockNoteSummaryRef: meetingData.blockNoteSummaryRef,
  });

  const meetingOperations = useMeetingOperations({
    meeting,
  });

  // Track page view
  useEffect(() => {
    Analytics.trackPageView('meeting_details');
  }, []);

  // Linha organizada desta reunião (cliente, categoria, fixada); sem o recurso, só id e título
  const organizedRow = organizedMeetings.find((item) => item.id === meeting.id);
  const meetingRow = {
    ...(organizedRow ?? plainMeetingOrg(meeting.id, meetingData.meetingTitle)),
    title: meetingData.meetingTitle,
    createdAt: organizedRow?.createdAt || meeting.created_at || '',
  };

  // Um título novo vindo da barra lateral ou do título automático aparece aqui também
  const sidebarTitle = organizedRow?.title;
  const setPageTitle = meetingData.setMeetingTitle;
  const lastSidebarTitleRef = useRef(sidebarTitle);
  useEffect(() => {
    // Só reage a mudanças depois de abrir a página: o título recém-carregado do banco vale mais que a lista
    if (sidebarTitle && lastSidebarTitleRef.current !== undefined && sidebarTitle !== lastSidebarTitleRef.current) {
      setPageTitle(sidebarTitle);
    }
    lastSidebarTitleRef.current = sidebarTitle;
  }, [sidebarTitle, setPageTitle]);

  const meetingMeta = [formatMeetingWhen(meetingRow.createdAt), formatDuration(meetingRow.durationSeconds)]
    .filter(Boolean)
    .join(' · ');

  // Um resumo que termina de ser gerado agora aparece na frente (sem mudar a aba guardada).
  const summaryBusy = ['processing', 'summarizing', 'regenerating'].includes(summaryGeneration.summaryStatus);
  const wasSummaryBusyRef = useRef(summaryBusy);
  useEffect(() => {
    if (wasSummaryBusyRef.current && summaryGeneration.summaryStatus === 'completed') {
      setActiveTab('summary');
    }
    wasSummaryBusyRef.current = summaryBusy;
  }, [summaryBusy, summaryGeneration.summaryStatus]);

  // O piloto automático vive na aba Resumo; enquanto ele roda, o ícone da aba gira.
  const autopilot = useAutopilotResult(meeting.id, onMeetingUpdated);
  const autopilotRunning = autopilot.result?.status === 'running';

  // Auto-generate only after the model configuration has settled.
  useEffect(() => {
    if (
      !shouldAutoGenerate
      || summaryGeneration.summaryStatus !== 'idle'
      || isModelConfigLoading
      || meetingData.transcripts.length === 0
      || autoGenerationStartedMeetingIdRef.current === meeting.id
    ) {
      return;
    }

    autoGenerationStartedMeetingIdRef.current = meeting.id;
    console.log(`🤖 Auto-generating summary with ${modelConfig.provider}/${modelConfig.model}...`);
    onAutoGenerateComplete?.();
    void summaryGeneration.handleGenerateSummary('');
  }, [
    shouldAutoGenerate,
    meeting.id,
    meetingData.transcripts.length,
    isModelConfigLoading,
    modelConfig.provider,
    modelConfig.model,
    summaryGeneration.handleGenerateSummary,
    summaryGeneration.summaryStatus,
    onAutoGenerateComplete,
  ]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.14, ease: 'easeOut' }}
      className="flex h-full min-w-0 flex-col bg-background"
    >
      <TopBar
        title={
          <InlineTitle
            ref={titleRef}
            value={meetingData.meetingTitle}
            onSave={async (title) => {
              const saved = await meetingActions.saveTitle(meeting.id, title, 'meeting_details');
              if (saved) meetingData.setMeetingTitle(title);
              return saved;
            }}
          />
        }
        chips={
          <>
            <MeetingChips meeting={meetingRow} onClick={organizeAvailable ? () => meetingActions.classify(meetingRow) : undefined} />
            {meetingMeta && <span className="hidden truncate text-xs text-muted-foreground lg:inline">{meetingMeta}</span>}
          </>
        }
        actions={
          <>
            {organizeAvailable && !meetingRow.client && !meetingRow.category && (
              <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => meetingActions.classify(meetingRow)}>
                <Tags />
                Classificar
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <IconButton label="Mais ações">
                  <MoreHorizontal />
                </IconButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <MeetingMenuItems
                  meeting={meetingRow}
                  actions={meetingActions}
                  organizeAvailable={organizeAvailable}
                  Item={DropdownMenuItem}
                  Separator={DropdownMenuSeparator}
                  onRename={() => setTimeout(() => titleRef.current?.startEditing(), 0)}
                />
                <DropdownMenuSeparator />
                <ExportMenuItems meetingId={meeting.id} Item={DropdownMenuItem} />
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />
      {meetingDialogs}
      <SpeakerSuggestions
        suggestions={speakerSuggestions.suggestions}
        onConfirm={speakerSuggestions.confirm}
        onDismiss={speakerSuggestions.dismiss}
        onDismissAll={speakerSuggestions.dismissAll}
      />
      <div ref={contentRef} className="relative flex flex-1 min-w-0 overflow-hidden">
        {/* Contagem da busca no documento anunciada ao leitor de tela ("Resultado 3 de 12") */}
        <span role="status" aria-live="polite" className="sr-only">
          {documentFind.announcement}
        </span>
        {documentFind.isOpen && (
          <div className="pointer-events-none absolute right-3 top-2 z-30 flex max-w-[calc(100%-1.5rem)] justify-end">
            <DocumentFindBar
              query={documentFind.query}
              onQueryChange={documentFind.setQuery}
              onNext={documentFind.next}
              onPrevious={documentFind.previous}
              onClose={documentFind.close}
              status={documentFind.status}
              total={documentFind.total}
              loading={documentFind.loadingTranscript}
              inputRef={documentFind.inputRef}
            />
          </div>
        )}
        <MeetingTabs
          activeTab={activeTab}
          onTabChange={changeTab}
          summaryBusy={summaryBusy || autopilotRunning}
          chat={<ConversationView meetingId={meeting.id} refreshKey={speakersVersion + (totalCount ?? meetingData.transcripts.length)} suggestedNames={suggestedNames} />}
          transcript={
            <TranscriptPanel
              transcripts={meetingData.transcripts}
              onCopyTranscript={copyOperations.handleCopyTranscript}
              onOpenMeetingFolder={meetingOperations.handleOpenMeetingFolder}
              isRecording={isRecording}
              disableAutoScroll={true}
              usePagination={true}
              segments={segments}
              hasMore={hasMore}
              isLoadingMore={isLoadingMore}
              totalCount={totalCount}
              loadedCount={loadedCount}
              onLoadMore={onLoadMore}
              meetingId={meeting.id}
              meetingFolderPath={meeting.folder_path}
              onRefetchTranscripts={onRefetchTranscripts}
              onRenameSpeaker={renameSpeaker}
              speakerNameSources={speakerNameSources}
              find={documentFind.transcriptFind}
            />
          }
          summary={
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex min-h-0 flex-1 flex-col">
                <SummaryPanel
                  meeting={meeting}
                  meetingTitle={meetingData.meetingTitle}
                  summaryRef={meetingData.blockNoteSummaryRef}
                  isSaving={meetingData.isSaving}
                  isSummaryDirty={meetingData.isSummaryDirty}
                  onSaveAll={meetingData.saveAllChanges}
                  onCopySummary={copyOperations.handleCopySummary}
                  aiSummary={meetingData.aiSummary}
                  summaryStatus={summaryGeneration.summaryStatus}
                  transcripts={meetingData.transcripts}
                  modelConfig={modelConfig}
                  setModelConfig={setModelConfig}
                  onSaveModelConfig={handleSaveModelConfig}
                  onGenerateSummary={summaryGeneration.handleGenerateSummary}
                  onStopGeneration={summaryGeneration.handleStopGeneration}
                  customPrompt={customPrompt}
                  onSaveSummary={meetingData.handleSaveSummary}
                  onSummaryChange={meetingData.handleSummaryChange}
                  onDirtyChange={meetingData.setIsSummaryDirty}
                  summaryError={summaryGeneration.summaryError}
                  onRegenerateSummary={summaryGeneration.handleRegenerateSummary}
                  getSummaryStatusMessage={summaryGeneration.getSummaryStatusMessage}
                  availableTemplates={templates.availableTemplates}
                  selectedTemplate={templates.selectedTemplate}
                  onTemplateSelect={templates.handleTemplateSelection}
                  autoTemplate={templates.autoTemplate}
                  onAutoTemplateChange={templates.setAutoTemplate}
                  isModelConfigLoading={isModelConfigLoading}
                  onOpenModelSettings={handleRegisterModalOpen}
                  autopilot={autopilot}
                  onMeetingUpdated={onMeetingUpdated}
                />
              </div>
              {meetingData.transcripts.length > 0 && (
                <div className="shrink-0 border-t border-border p-2">
                  <div className="mx-auto w-full max-w-[820px]">
                    {contextOpen || customPrompt.trim() ? (
                      <textarea
                        ref={contextRef}
                        aria-label="Contexto para o resumo"
                        placeholder="Contexto para o resumo: quem participou, objetivo da reunião, pontos importantes…"
                        className="min-h-[60px] w-full resize-y rounded-md border border-border bg-card px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
                        value={customPrompt}
                        onChange={(event) => setCustomPrompt(event.target.value)}
                        onBlur={() => {
                          if (!customPrompt.trim()) setContextOpen(false);
                        }}
                      />
                    ) : (
                      <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground" onClick={() => setContextOpen(true)}>
                        <Plus className="h-4 w-4" aria-hidden />
                        Adicionar contexto para o resumo
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          }
          people={
            <PeopleAndTasks
              meetingId={meeting.id}
              onSpeakersChanged={() => {
                setSpeakersVersion((value) => value + 1);
                void onRefetchTranscripts?.();
              }}
            />
          }
        />
      </div>
    </motion.div>
  );
}
