'use client';

import type { ReactNode } from 'react';
import { FileText, Loader2, MessagesSquare, Sparkles, Users } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

/**
 * As quatro formas de ver uma reunião salva, em uma barra só e na largura
 * inteira da janela. O resumo era um painel fixo ao lado; agora é uma aba.
 */
export type MeetingTab = 'chat' | 'transcript' | 'summary' | 'people';

export const MEETING_TABS: ReadonlyArray<{ value: MeetingTab; label: string; short?: string }> = [
  { value: 'chat', label: 'Conversa' },
  { value: 'transcript', label: 'Transcrição' },
  { value: 'summary', label: 'Resumo' },
  { value: 'people', label: 'Pessoas e tarefas', short: 'Pessoas' },
];

const ICONS: Record<MeetingTab, typeof FileText> = {
  chat: MessagesSquare,
  transcript: FileText,
  summary: Sparkles,
  people: Users,
};

/** A mesma chave de antes guarda a aba escolhida por último (vale para todas as reuniões). */
export const MEETING_TAB_KEY = 'meetily.meetingDetails.leftView';

export function isMeetingTab(value: unknown): value is MeetingTab {
  return MEETING_TABS.some((tab) => tab.value === value);
}

/** Sem escolha guardada, a reunião abre no resumo (que oferece gerar quando não existe). */
export function readStoredMeetingTab(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): MeetingTab {
  try {
    const stored = storage?.getItem(MEETING_TAB_KEY);
    return isMeetingTab(stored) ? stored : 'summary';
  } catch {
    return 'summary';
  }
}

export function writeStoredMeetingTab(tab: MeetingTab, storage: Pick<Storage, 'setItem'> | undefined = safeStorage()): void {
  try {
    storage?.setItem(MEETING_TAB_KEY, tab);
  } catch {
    // Preferência opcional.
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

interface MeetingTabsProps {
  activeTab: MeetingTab;
  onTabChange: (tab: MeetingTab) => void;
  chat: ReactNode;
  transcript: ReactNode;
  summary: ReactNode;
  people: ReactNode;
  /** O resumo está sendo gerado: a aba mostra um indicador. */
  summaryBusy?: boolean;
}

export function MeetingTabs({ activeTab, onTabChange, chat, transcript, summary, people, summaryBusy = false }: MeetingTabsProps) {
  return (
    <Tabs
      value={activeTab}
      onValueChange={(value) => {
        if (isMeetingTab(value)) onTabChange(value);
      }}
      className="@container flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
    >
      <TabsList
        aria-label="Como ver a reunião"
        className="h-auto w-full shrink-0 justify-start gap-0.5 rounded-none border-b border-border bg-transparent px-2 pb-0 pt-1.5"
      >
        {MEETING_TABS.map((tab) => {
          const Icon = ICONS[tab.value];
          const busy = tab.value === 'summary' && summaryBusy;
          return (
            <TabsTrigger
              key={tab.value}
              value={tab.value}
              title={tab.label}
              className={cn(
                '-mb-px gap-1.5 rounded-none border-b-2 border-transparent px-2.5 py-1.5 text-[13px] font-normal text-muted-foreground shadow-none hover:text-foreground',
                'focus-visible:ring-offset-0 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:font-medium data-[state=active]:text-foreground data-[state=active]:shadow-none',
              )}
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : (
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {tab.short ? (
                <>
                  <span className="@[28rem]:hidden">{tab.short}</span>
                  <span className="hidden @[28rem]:inline">{tab.label}</span>
                </>
              ) : (
                tab.label
              )}
              {busy && <span className="sr-only"> (gerando)</span>}
            </TabsTrigger>
          );
        })}
      </TabsList>
      {/* Conversa e Pessoas montam só quando abertas (leem o banco ao abrir). */}
      <TabsContent value="chat" className="mt-0 min-h-0 flex-1 overflow-hidden data-[state=inactive]:hidden">
        {activeTab === 'chat' && chat}
      </TabsContent>
      {/* Transcrição e Resumo ficam montados, só escondidos: a busca (⌘F) procura
          nos dois, o resumo pode ter edição não salva e a lista virtual guarda a rolagem. */}
      <TabsContent
        value="transcript"
        forceMount
        className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden data-[state=inactive]:hidden"
      >
        {transcript}
      </TabsContent>
      <TabsContent
        value="summary"
        forceMount
        className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden data-[state=inactive]:hidden"
      >
        {summary}
      </TabsContent>
      <TabsContent value="people" className="mt-0 min-h-0 flex-1 overflow-hidden data-[state=inactive]:hidden">
        {activeTab === 'people' && people}
      </TabsContent>
    </Tabs>
  );
}
