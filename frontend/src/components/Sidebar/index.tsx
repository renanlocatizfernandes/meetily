'use client';

import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  CalendarDays,
  Check,
  ListChecks,
  ListFilter,
  MessagesSquare,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useRouter, usePathname } from 'next/navigation';
import { useSidebar } from './SidebarProvider';
import { ConversationList } from './ConversationList';
import { useRecordingState } from '@/contexts/RecordingStateContext';
import { useImportDialog } from '@/contexts/ImportDialogContext';
import { useConfig } from '@/contexts/ConfigContext';
import { useFeatures } from '@/contexts/FeatureContext';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SearchDialog } from '@/components/Shell/SearchDialog';
import { useMeetingActions } from '@/components/Organize/MeetingActions';
import { GROUP_BY_LABELS, meetingMatchesQuery, plainMeetingOrg, type GroupBy, type MeetingOrg } from '@/lib/organize';
import { matchedPeople, matchesAgendaQuery, peopleLine } from '@/lib/agenda';
import { saveMeetingFile, sendMeetingToObsidianNow } from '@/components/MeetingDetails/ExportMenuItems';
import Logo from '../Logo';
import { formatElapsed } from '@/lib/elapsed';
import { toast } from 'sonner';
import { zoomIn, zoomOut, zoomReset } from '@/lib/zoom';
import { invoke } from '@tauri-apps/api/core';
import { KeyboardShortcutsDialog } from '@/components/Shell/KeyboardShortcutsDialog';
import { useAppCommands, useIsMac, useWindowTitle } from '@/hooks/useAppCommands';
import { getDocumentFind } from '@/lib/documentFind';
import { shortcutFor, WEBSITE_URL } from '@/lib/appCommands';
import { clientColorVar } from '@/lib/speakerColors';

const GROUP_BY_OPTIONS: GroupBy[] = ['date', 'client', 'category'];


const Sidebar: React.FC = () => {
  const router = useRouter();
  const pathname = usePathname();
  const {
    currentMeeting,
    setCurrentMeeting,
    isCollapsed,
    doodlePath,
    doodleDate,
    toggleCollapse,
    handleRecordingToggle,
    searchTranscripts,
    searchResults,
    isSearching,
    organizedMeetings,
    organizeAvailable,
    isLoadingMeetings,
    groupBy,
    setGroupBy,
    autopilotRunning,
    participants,
  } = useSidebar();

  // Recording state from RecordingStateContext (single source of truth)
  const { isRecording, isPaused, activeDuration } = useRecordingState();
  const { openImportDialog } = useImportDialog();
  const { betaFeatures } = useConfig();
  const { toggles } = useFeatures();
  const { actions, dialogs } = useMeetingActions();

  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<{ kind: 'client' | 'category' | 'pinned'; value: string } | null>(null);
  const [searchDialogOpen, setSearchDialogOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const isMac = useIsMac();

  const isHomePage = pathname === '/';
  const isMeetingPage = pathname?.includes('/meeting-details') ?? false;
  const isAskPage = pathname === '/ask';
  const isAgendaPage = pathname?.startsWith('/agenda') ?? false;
  const isTasksPage = pathname?.startsWith('/tasks') ?? false;
  const isClientsPage = pathname?.startsWith('/clients') ?? false;
  const isSettingsPage = pathname === '/settings';
  const isFeedbackPage = pathname === '/feedback';

  const goToSettings = useCallback(() => {
    if (pathname === '/feedback') router.replace('/settings');
    else router.push('/settings');
  }, [pathname, router]);

  const goToFeedback = useCallback(() => {
    if (pathname === '/settings') router.replace('/feedback');
    else router.push('/feedback');
  }, [pathname, router]);

  const startNewMeeting = useCallback(() => {
    setCurrentMeeting({ id: 'intro-call', title: '+ New Call' });
    router.push('/');
  }, [router, setCurrentMeeting]);

  const openMeeting = useCallback((meeting: MeetingOrg) => {
    setCurrentMeeting({ id: meeting.id, title: meeting.title });
    const basePath = meeting.id.startsWith('intro-call') ? '/' :
      meeting.id.includes('-') ? `/meeting-details?id=${meeting.id}` : `/notes/${meeting.id}`;
    router.push(basePath);
  }, [router, setCurrentMeeting]);

  // The tray menu calls window.openSettings()
  useEffect(() => {
    (window as any).openSettings = () => {
      router.push('/settings');
    };
    return () => {
      delete (window as any).openSettings;
    };
  }, [router]);

  // Reunião aberta, alvo do menu Reunião (mesma regra do destaque na lista).
  const activeId = isMeetingPage ? currentMeeting?.id ?? null : null;
  const openMeetingRow = useMemo<MeetingOrg | null>(() => {
    if (!activeId || activeId.startsWith('intro-call')) return null;
    return organizedMeetings.find((meeting) => meeting.id === activeId)
      ?? plainMeetingOrg(activeId, currentMeeting?.title ?? '');
  }, [activeId, organizedMeetings, currentMeeting?.title]);
  const titleBusy = openMeetingRow ? actions.busyIds.has(openMeetingRow.id) : false;

  /** Executa a ação do menu de contexto sobre a reunião aberta, se houver. */
  const onOpenMeeting = (action: (meeting: MeetingOrg) => void) => () => {
    if (openMeetingRow) action(openMeetingRow);
  };

  // A busca da barra também pergunta: o botão ✦ (ou Enter numa frase com "?")
  // abre o chat de /ask já com a pergunta.
  const searchInputRef = useRef<HTMLInputElement>(null);
  const canAsk = toggles.meetingSearch;
  const askMeetings = useCallback((raw = '') => {
    if (!toggles.meetingSearch) {
      toast.info('Perguntar às reuniões está desligado', {
        description: 'Ligue o recurso em Configurações para usar.',
      });
      return;
    }
    const question = raw.trim();
    router.push(question ? `/ask?q=${encodeURIComponent(question)}` : '/ask');
    if (question) setSearchQuery('');
  }, [router, toggles.meetingSearch]);

  // Comandos do app: menu bar do Mac, atalhos no Windows/Linux e ⌘K / Ctrl+K
  // (src/lib/appCommands.ts). Mesmas ações dos botões desta barra.
  const openSearch = useCallback(() => setSearchDialogOpen(true), []);
  // ⇧⌘F / Ctrl+Shift+F: com a barra aberta, vai para a busca dela.
  const focusSearch = useCallback(() => {
    if (!isCollapsed && searchInputRef.current) {
      searchInputRef.current.focus();
      searchInputRef.current.select();
    } else {
      openSearch();
    }
  }, [isCollapsed, openSearch]);
  useAppCommands({
    settings: goToSettings,
    // ⌘N só abre uma reunião nova, como o botão. Gravar fica em ⇧⌘R e no botão Gravar.
    new_meeting: startNewMeeting,
    toggle_recording: () => (isRecording ? router.push('/') : handleRecordingToggle()),
    import_audio: () => openImportDialog(),
    // ⌘F / Ctrl+F: no documento aberto (página da reunião registra a busca);
    // sem documento, busca nas reuniões. ⇧⌘F / Ctrl+Shift+F: sempre nas reuniões.
    find: () => {
      const documentFind = getDocumentFind();
      if (documentFind) documentFind.open();
      else openSearch();
    },
    find_next: () => getDocumentFind()?.next(),
    find_previous: () => getDocumentFind()?.previous(),
    search: focusSearch,
    command_palette: openSearch,
    toggle_sidebar: toggleCollapse,
    zoom_in: zoomIn,
    zoom_out: zoomOut,
    zoom_reset: zoomReset,
    go_meetings: () => router.push('/'),
    go_agenda: () => router.push('/agenda'),
    go_tasks: () => router.push('/tasks'),
    go_clients: () => router.push('/clients'),
    go_ask: () => askMeetings(),
    back: () => router.back(),
    forward: () => window.history.forward(),
    shortcuts: () => setShortcutsOpen(true),
    website: () => {
      invoke('open_external_url', { url: WEBSITE_URL }).catch((error) =>
        console.error('[Sidebar] Falha ao abrir o site:', error),
      );
    },
    feedback: goToFeedback,
    // Menu Reunião: as mesmas ações do menu de contexto (MeetingMenuItems) e do
    // menu "Mais ações" da reunião (ExportMenuItems), sobre a reunião aberta.
    rename_meeting: onOpenMeeting(actions.rename),
    classify_meeting: onOpenMeeting((meeting) => {
      if (organizeAvailable) actions.classify(meeting);
    }),
    auto_title_meeting: onOpenMeeting((meeting) => {
      if (organizeAvailable && !actions.busyIds.has(meeting.id)) void actions.autoTitle(meeting);
    }),
    toggle_pin_meeting: onOpenMeeting((meeting) => {
      if (organizeAvailable) void actions.togglePin(meeting);
    }),
    export_meeting_txt: onOpenMeeting((meeting) => void saveMeetingFile(meeting.id, 'txt')),
    export_meeting_md: onOpenMeeting((meeting) => void saveMeetingFile(meeting.id, 'md')),
    export_meeting_obsidian: onOpenMeeting((meeting) => {
      void sendMeetingToObsidianNow(meeting.id, () => router.push('/settings?tab=integrations'));
    }),
    delete_meeting: onOpenMeeting(actions.remove),
  });

  // Itens do menu Reunião: habilitados só com uma reunião aberta; "Fixar" ou "Desafixar".
  // Também liga Buscar Próximo/Anterior do menu Editar na página da reunião.
  useEffect(() => {
    invoke('set_app_menu_meeting', {
      open: openMeetingRow !== null,
      organize: organizeAvailable,
      pinned: openMeetingRow?.pinned ?? false,
      busy: titleBusy,
      // Editar > Buscar Próximo/Anterior: só com a busca no documento da reunião.
      find: isMeetingPage,
    }).catch(() => {});
  }, [openMeetingRow, organizeAvailable, titleBusy, isMeetingPage]);

  // O item "Ocultar/Mostrar Barra Lateral" do menu Visualizar segue o estado real.
  useEffect(() => {
    invoke('set_app_menu_sidebar', { collapsed: isCollapsed }).catch(() => {});
  }, [isCollapsed]);

  // Título da janela = conteúdo atual
  const windowTitle = isMeetingPage || pathname?.startsWith('/notes/')
    ? currentMeeting?.title || 'Reunião'
    : isHomePage ? (isRecording ? 'Gravando' : 'Nova reunião')
    : isAgendaPage ? 'Agenda'
    : isTasksPage ? 'Tarefas'
    : isClientsPage ? 'Clientes'
    : isAskPage ? 'Perguntar'
    : isSettingsPage ? (isMac ? 'Ajustes' : 'Configurações')
    : isFeedbackPage ? 'Comentários'
    : null;
  useWindowTitle(windowTitle);

  // Busca no texto das transcrições enquanto a pessoa digita. DESEMPENHO: a
  // consulta ao banco espera 250 ms sem digitação (como na Agenda e no ⇧⌘F),
  // em vez de varrer as transcrições a cada tecla.
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleSearchChange = useCallback((value: string) => {
    setSearchQuery(value);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = null;
    if (!value.trim()) return;
    searchTimerRef.current = setTimeout(() => {
      searchTimerRef.current = null;
      void searchTranscripts(value);
    }, 250);
  }, [searchTranscripts]);
  useEffect(() => () => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
  }, []);

  // O filtro da lista usa o valor adiado: digitar continua fluido mesmo com
  // muitas reuniões, e a lista se atualiza logo em seguida.
  const trimmedQuery = useDeferredValue(searchQuery.trim());

  const snippets = useMemo(() => {
    const map = new Map<string, string>();
    if (trimmedQuery) {
      searchResults.forEach((result) => map.set(result.id, result.matchContext));
    }
    return map;
  }, [searchResults, trimmedQuery]);

  // Chips de filtro: clientes e categorias mais frequentes
  const filterChips = useMemo(() => {
    const count = (field: 'client' | 'category') => {
      const totals = new Map<string, number>();
      organizedMeetings.forEach((meeting) => {
        const value = meeting[field];
        if (value) totals.set(value, (totals.get(value) ?? 0) + 1);
      });
      return [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([value]) => ({ kind: field, value }));
    };
    const chips: Array<{ kind: 'client' | 'category' | 'pinned'; value: string }> = [];
    if (organizedMeetings.some((meeting) => meeting.pinned)) chips.push({ kind: 'pinned', value: 'Fixadas' });
    return [...chips, ...count('client'), ...count('category')];
  }, [organizedMeetings]);

  const visibleMeetings = useMemo(() => {
    return organizedMeetings.filter((meeting) => {
      if (activeFilter) {
        if (activeFilter.kind === 'pinned' && !meeting.pinned) return false;
        if (activeFilter.kind === 'client' && meeting.client !== activeFilter.value) return false;
        if (activeFilter.kind === 'category' && meeting.category !== activeFilter.value) return false;
      }
      if (!trimmedQuery) return true;
      return (
        meetingMatchesQuery(meeting, trimmedQuery) ||
        snippets.has(meeting.id) ||
        matchesAgendaQuery(meeting, participants[meeting.id] ?? [], trimmedQuery)
      );
    });
  }, [organizedMeetings, activeFilter, trimmedQuery, snippets, participants]);

  // Reunião achada só pelo nome de quem participou: a linha diz quem ("Com Ana Lima").
  const peopleLines = useMemo(() => {
    const map = new Map<string, string>();
    if (!trimmedQuery) return map;
    visibleMeetings.forEach((meeting) => {
      if (meetingMatchesQuery(meeting, trimmedQuery) || snippets.has(meeting.id)) return;
      const line = peopleLine(matchedPeople(participants[meeting.id] ?? [], trimmedQuery));
      if (line) map.set(meeting.id, line);
    });
    return map;
  }, [visibleMeetings, trimmedQuery, snippets, participants]);

  // Um filtro que deixou de existir (reunião excluída ou reclassificada) é removido
  useEffect(() => {
    if (activeFilter && !filterChips.some((chip) => chip.kind === activeFilter.kind && chip.value === activeFilter.value)) {
      setActiveFilter(null);
    }
  }, [activeFilter, filterChips]);

  const hasFilter = trimmedQuery !== '' || activeFilter !== null;

  const recordingLabel = isRecording
    ? `${isPaused ? 'Pausada' : 'Gravando'} · ${formatElapsed(activeDuration)}`
    : 'Gravar';

  const emptyState = hasFilter ? (
    <div className="px-4 py-8 text-center">
      <p className="text-[13px] text-muted-foreground">
        {trimmedQuery ? `Nada encontrado para “${trimmedQuery}”.` : 'Nenhuma reunião com este filtro.'}
      </p>
      <Button
        variant="ghost"
        size="sm"
        className="mt-2"
        onClick={() => {
          setSearchQuery('');
          setActiveFilter(null);
        }}
      >
        Limpar busca
      </Button>
    </div>
  ) : (
    <div className="px-4 py-8 text-center">
      <p className="text-[13px] text-muted-foreground">Suas reuniões gravadas aparecem aqui.</p>
      <Button variant="outline" size="sm" className="mt-3" onClick={startNewMeeting}>
        <Plus />
        Nova reunião
      </Button>
    </div>
  );

  const sharedOverlays = (
    <>
      {dialogs}
      <SearchDialog open={searchDialogOpen} onOpenChange={setSearchDialogOpen} onOpenMeeting={openMeeting} />
      <KeyboardShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} mac={isMac} />
    </>
  );

  /* ---------- Trilho de ícones (recolhida) ---------- */
  if (isCollapsed) {
    return (
      <aside
        aria-label="Barra lateral"
        className="flex h-screen w-14 shrink-0 flex-col items-center gap-1 border-r border-sidebar-border bg-sidebar py-2 text-sidebar-foreground transition-[width] duration-150"
      >
        <IconButton label="Expandir barra lateral" tooltipSide="right" onClick={toggleCollapse}>
          <PanelLeftOpen />
        </IconButton>
        <div className="my-1 scale-[0.7]">
          <Logo isCollapsed doodlePath={doodlePath} doodleDate={doodleDate} />
        </div>
        <IconButton
          label="Nova reunião"
          tooltipSide="right"
          onClick={startNewMeeting}
          className="bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground"
        >
          <Plus />
        </IconButton>
        <IconButton label={`Buscar nas reuniões (${shortcutFor('command_palette', isMac)})`} tooltipSide="right" onClick={() => setSearchDialogOpen(true)}>
          <Search />
        </IconButton>
        {canAsk && (
          <IconButton label="Perguntar às reuniões" tooltipSide="right" active={isAskPage} onClick={() => askMeetings()}>
            <Sparkles />
          </IconButton>
        )}
        <IconButton label="Agenda" tooltipSide="right" active={isAgendaPage} onClick={() => router.push('/agenda')}>
          <CalendarDays />
        </IconButton>
        <IconButton label="Tarefas" tooltipSide="right" active={isTasksPage} onClick={() => router.push('/tasks')}>
          <ListChecks />
        </IconButton>

        <div className="mt-auto flex flex-col items-center gap-1">
          <IconButton
            label={isRecording ? `${recordingLabel}. Abrir a gravação` : 'Iniciar gravação'}
            tooltipSide="right"
            onClick={() => (isRecording ? router.push('/') : handleRecordingToggle())}
            className={isRecording ? 'text-recording' : ''}
          >
            {isRecording ? (
              <span className={`h-2.5 w-2.5 rounded-full bg-recording ${isPaused ? '' : 'animate-pulse'}`} />
            ) : (
              <Mic />
            )}
          </IconButton>
          <IconButton label="Enviar feedback" tooltipSide="right" active={isFeedbackPage} onClick={goToFeedback}>
            <MessagesSquare />
          </IconButton>
          <IconButton label="Configurações" tooltipSide="right" active={isSettingsPage} onClick={goToSettings}>
            <Settings />
          </IconButton>
        </div>
        {sharedOverlays}
      </aside>
    );
  }

  /* ---------- Barra completa ---------- */
  return (
    <aside
      aria-label="Barra lateral"
      className="flex h-screen w-[264px] shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-150"
    >
      {/* Área segura de arrasto + nome do app */}
      <div className="titlebar flex h-12 shrink-0 items-center justify-between gap-2 pl-3 pr-2">
        <div className="no-drag min-w-0">
          <Logo isCollapsed={false} />
        </div>
        <div className="no-drag">
          <IconButton label="Recolher barra lateral" onClick={toggleCollapse}>
            <PanelLeftClose />
          </IconButton>
        </div>
      </div>

      {/* Topo enxuto: criar, importar e uma busca só. Configurações, feedback e
          tema ficam no rodapé; Perguntar sai da própria busca. */}
      <div className="shrink-0 space-y-2 px-2">
        <div className="flex items-center gap-1.5">
          <Button className="h-8 min-w-0 flex-1 justify-start gap-2 px-2.5 text-[13px]" onClick={startNewMeeting}>
            <Plus />
            Nova reunião
          </Button>
          {betaFeatures.importAndRetranscribe && (
            <IconButton
              label={`Importar áudio (${shortcutFor('import_audio', isMac)})`}
              onClick={() => openImportDialog()}
              className="border border-sidebar-border"
            >
              <Upload />
            </IconButton>
          )}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(event) => handleSearchChange(event.target.value)}
            onKeyDown={(event) => {
              // Enter numa pergunta ("…?") vai para o chat; Esc limpa.
              if (event.key === 'Enter' && canAsk && /\?\s*$/.test(searchQuery)) {
                event.preventDefault();
                askMeetings(searchQuery);
              } else if (event.key === 'Escape' && searchQuery) {
                event.preventDefault();
                handleSearchChange('');
              }
            }}
            placeholder={canAsk ? 'Buscar ou perguntar' : 'Buscar nas reuniões'}
            aria-label={canAsk ? 'Buscar nas reuniões ou perguntar a elas' : 'Buscar nas reuniões'}
            className={`h-8 w-full rounded-lg border border-sidebar-border bg-background/60 pl-8 text-[13px] outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 [&::-webkit-search-cancel-button]:hidden ${
              canAsk ? 'pr-14' : 'pr-8'
            }`}
          />
          <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center">
            {searchQuery && (
              <button
                type="button"
                aria-label="Limpar busca"
                onClick={() => void handleSearchChange('')}
                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            {canAsk && (
              <IconButton
                label={searchQuery.trim() ? 'Perguntar às reuniões' : 'Abrir o chat com as reuniões'}
                size="sm"
                active={isAskPage}
                onClick={() => askMeetings(searchQuery)}
                className="h-6 w-6 text-brand [&_svg]:size-3.5"
              >
                <Sparkles />
              </IconButton>
            )}
          </div>
        </div>

        {canAsk && trimmedQuery && (
          <button
            type="button"
            onClick={() => askMeetings(searchQuery)}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-brand" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">
              Perguntar às reuniões: <span className="text-foreground">“{trimmedQuery}”</span>
            </span>
            <kbd className="font-sans text-[11px]">↵</kbd>
          </button>
        )}
      </div>

      {/* Conversas: a maior parte da barra */}
      <div className="mt-2 flex min-h-0 flex-1 flex-col border-t border-sidebar-border">
        <div className="flex h-9 shrink-0 items-center justify-between gap-1 pl-4 pr-2">
          <span className="flex min-w-0 items-center gap-2 text-xs font-medium text-muted-foreground">
            Conversas
            {trimmedQuery && isSearching && <span className="animate-pulse font-normal">buscando…</span>}
          </span>
          <div className="flex shrink-0 items-center gap-0.5">
          <IconButton
            label={`Agenda (${shortcutFor('go_agenda', isMac)})`}
            size="sm"
            active={isAgendaPage}
            onClick={() => router.push('/agenda')}
            className="text-muted-foreground [&_svg]:size-3.5"
          >
            <CalendarDays />
          </IconButton>
          <IconButton
            label={`Tarefas (${shortcutFor('go_tasks', isMac)})`}
            size="sm"
            active={isTasksPage}
            onClick={() => router.push('/tasks')}
            className="text-muted-foreground [&_svg]:size-3.5"
          >
            <ListChecks />
          </IconButton>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Agrupar por: ${GROUP_BY_LABELS[groupBy]}`}
                className="inline-flex h-7 items-center gap-1.5 rounded-md px-1.5 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
              >
                <ListFilter className="h-3.5 w-3.5" aria-hidden="true" />
                {GROUP_BY_LABELS[groupBy]}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Agrupar por</DropdownMenuLabel>
              {GROUP_BY_OPTIONS.map((option) => (
                <DropdownMenuItem
                  key={option}
                  disabled={option !== 'date' && !organizeAvailable}
                  onSelect={() => setGroupBy(option)}
                >
                  <span className="flex-1">{GROUP_BY_LABELS[option]}</span>
                  {groupBy === option && <Check className="text-brand" />}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => router.push('/clients')}>
                <Building2 />
                <span className="flex-1">Gerenciar clientes…</span>
                <span className="text-xs text-muted-foreground">{shortcutFor('go_clients', isMac)}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          </div>
        </div>

        {filterChips.length > 0 && (
          // Uma linha só, rolando de lado: os filtros não roubam espaço da lista.
          <div className="flex shrink-0 gap-1 overflow-x-auto px-3 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Filtros">
            {filterChips.map((chip) => {
              const selected = activeFilter?.kind === chip.kind && activeFilter.value === chip.value;
              return (
                <button
                  key={`${chip.kind}:${chip.value}`}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setActiveFilter(selected ? null : chip)}
                  className={`flex h-6 max-w-[9rem] shrink-0 items-center gap-1 rounded-full border px-2 text-xs transition-colors duration-150 ${
                    selected
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-sidebar-border text-muted-foreground hover:bg-sidebar-accent hover:text-foreground'
                  }`}
                >
                  {chip.kind === 'client' && (
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: clientColorVar(chip.value) }}
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate">{chip.value}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar">
          <ConversationList
            meetings={visibleMeetings}
            groupBy={organizeAvailable ? groupBy : 'date'}
            activeId={activeId}
            isLoading={isLoadingMeetings}
            organizeAvailable={organizeAvailable}
            actions={actions}
            autopilotRunning={autopilotRunning}
            snippets={snippets}
            peopleLines={peopleLines}
            forceExpanded={hasFilter}
            onOpen={openMeeting}
            emptyState={emptyState}
          />
        </div>
      </div>

      {/* Rodapé: gravação, feedback e configurações (o tema fica em Configurações > Geral) */}
      <div className="flex h-11 shrink-0 items-center gap-1 border-t border-sidebar-border px-2">
        <button
          type="button"
          onClick={() => (isRecording ? router.push('/') : handleRecordingToggle())}
          aria-label={isRecording ? `${recordingLabel}. Abrir a gravação` : 'Iniciar gravação'}
          title={isRecording ? recordingLabel : undefined}
          className={`inline-flex h-7 min-w-0 shrink items-center gap-2 rounded-md px-2 text-xs transition-colors duration-150 hover:bg-sidebar-accent ${
            isRecording ? 'font-medium text-recording' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          {isRecording ? (
            <span className={`h-2 w-2 shrink-0 rounded-full bg-recording ${isPaused ? '' : 'animate-pulse'}`} aria-hidden="true" />
          ) : (
            <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          {/* Durante a gravação mostra só o tempo, para caber ao lado dos ícones */}
          <span className="truncate tabular-nums">
            {isRecording ? formatElapsed(activeDuration) : recordingLabel}
          </span>
        </button>
        <span className="ml-auto" />
        <div className="flex shrink-0 items-center gap-1">
        <IconButton label="Enviar feedback" tooltipSide="top" size="sm" active={isFeedbackPage} onClick={goToFeedback}>
          <MessagesSquare />
        </IconButton>
        <IconButton label="Configurações" tooltipSide="top" size="sm" active={isSettingsPage} onClick={goToSettings}>
          <Settings />
        </IconButton>
        </div>
      </div>
      {sharedOverlays}
    </aside>
  );
};

export default Sidebar;
