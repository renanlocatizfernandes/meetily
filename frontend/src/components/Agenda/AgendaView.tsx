'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarDays, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { TopBar } from '@/components/Shell/TopBar';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { useSidebar } from '@/components/Sidebar/SidebarProvider';
import { MeetingMenuItems, useMeetingActions, type MeetingActions } from '@/components/Organize/MeetingActions';
import { meetingListCategory, meetingListTitle, type MeetingOrg } from '@/lib/organize';
import {
  groupByDay,
  hourRange,
  lastItemBefore,
  placeInLanes,
  toAgendaItems,
  type AgendaItem,
} from '@/lib/agenda';
import {
  addDays,
  formatDuration,
  fromDayKey,
  startOfWeek,
  toDayKey,
  weekDays,
} from '@/lib/workspace';
import { cn } from '@/lib/utils';

type AgendaMode = 'day' | 'week';

const MODES: Array<{ value: AgendaMode; label: string }> = [
  { value: 'day', label: 'Dia' },
  { value: 'week', label: 'Semana' },
];

const MODE_KEY = 'meetily.agenda.mode';
const HOUR_HEIGHT = 52;

function timeOf(date: Date): string {
  return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function longDay(date: Date): string {
  const text = date.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function rangeLabel(mode: AgendaMode, cursor: Date): string {
  if (mode === 'day') return longDay(cursor);
  const days = weekDays(cursor);
  const first = days[0];
  const last = days[6];
  const sameMonth = first.getMonth() === last.getMonth();
  const start = first.toLocaleDateString('pt-BR', sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'short' });
  const end = last.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
  return `${start} – ${end}`;
}

/** Ações de reunião (as mesmas da barra lateral) disponíveis nos itens da agenda. */
interface MeetingMenuProps {
  actions: MeetingActions;
  organizeAvailable: boolean;
}

/** Menu de contexto de uma reunião, com os mesmos itens do menu da barra lateral. */
function MeetingContextMenu({ meeting, actions, organizeAvailable, children }: MeetingMenuProps & {
  meeting: MeetingOrg;
  children: React.ReactElement;
}) {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent className="w-56">
        <MeetingMenuItems
          meeting={meeting}
          actions={actions}
          organizeAvailable={organizeAvailable}
          Item={ContextMenuItem}
          Separator={ContextMenuSeparator}
        />
      </ContextMenuContent>
    </ContextMenu>
  );
}

/* ---------- Grade de horas (dia e semana) ---------- */

function MeetingBlock({ item, onOpen, short, menu }: {
  item: AgendaItem;
  onOpen: (meeting: MeetingOrg) => void;
  short: boolean;
  menu: MeetingMenuProps;
}) {
  const { meeting } = item;
  const title = meetingListTitle(meeting);
  const detail = [timeOf(item.start), formatDuration(meeting.durationSeconds), meeting.client ?? meetingListCategory(meeting)]
    .filter(Boolean)
    .join(' · ');
  return (
    <MeetingContextMenu meeting={meeting} {...menu}>
      <button
        type="button"
        onClick={() => onOpen(meeting)}
        title={`${meeting.title}\n${detail}`}
        className={cn(
          'flex h-full w-full overflow-hidden rounded-md border border-primary/25 bg-primary/10 px-1.5 text-left transition-colors hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          short ? 'items-center gap-1.5' : 'flex-col py-1',
        )}
      >
        {short ? (
          <>
            <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{timeOf(item.start)}</span>
            <span className="truncate text-[11px] font-medium">{title}</span>
          </>
        ) : (
          <>
            <span className="truncate text-xs font-medium leading-tight">{title}</span>
            <span className="truncate text-[11px] leading-tight text-muted-foreground">{detail}</span>
          </>
        )}
      </button>
    </MeetingContextMenu>
  );
}

function HourGrid({ days, byDay, onOpen, onPickDay, menu }: {
  days: Date[];
  byDay: Map<string, AgendaItem[]>;
  onOpen: (meeting: MeetingOrg) => void;
  onPickDay?: (day: Date) => void;
  menu: MeetingMenuProps;
}) {
  const todayKey = toDayKey(new Date());
  const visible = days.flatMap((day) => byDay.get(toDayKey(day)) ?? []);
  const { from, to } = hourRange(visible);
  const hours = Array.from({ length: to - from }, (_, index) => from + index);
  const nowRef = useRef<HTMLDivElement>(null);
  const now = new Date();
  const nowHour = now.getHours() + now.getMinutes() / 60;

  useEffect(() => {
    nowRef.current?.scrollIntoView({ block: 'center' });
  }, [days.length]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {days.length > 1 && (
        <div className="flex shrink-0 border-b pl-12">
          {days.map((day) => {
            const key = toDayKey(day);
            const count = byDay.get(key)?.length ?? 0;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onPickDay?.(day)}
                className="flex min-w-0 flex-1 flex-col items-center border-l py-1.5 text-xs transition-colors hover:bg-accent/60"
              >
                <span className="text-muted-foreground">{day.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}</span>
                <span
                  className={cn(
                    'mt-0.5 flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-sm font-medium',
                    key === todayKey && 'bg-primary text-primary-foreground',
                  )}
                >
                  {day.getDate()}
                </span>
                <span className="sr-only">{count === 1 ? '1 reunião' : `${count} reuniões`}</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar">
        <div className="relative flex" style={{ height: hours.length * HOUR_HEIGHT }}>
          <div className="w-12 shrink-0">
            {hours.map((hour, index) => (
              <div key={hour} style={{ height: HOUR_HEIGHT }} className="pr-2 text-right text-[11px] text-muted-foreground">
                <span className="relative -top-2 first:top-0">{index === 0 ? '' : `${String(hour).padStart(2, '0')}:00`}</span>
              </div>
            ))}
          </div>
          {days.map((day) => {
            const key = toDayKey(day);
            const placed = placeInLanes(byDay.get(key) ?? [], 26 / HOUR_HEIGHT);
            const showNow = key === todayKey && nowHour >= from && nowHour <= to;
            return (
              <div key={key} className="relative min-w-0 flex-1 border-l">
                {hours.map((hour) => (
                  <div key={hour} style={{ height: HOUR_HEIGHT }} className="border-b border-border/60" />
                ))}
                {showNow && (
                  <div
                    ref={nowRef}
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-recording"
                    style={{ top: (nowHour - from) * HOUR_HEIGHT }}
                  />
                )}
                {placed.map((item) => (
                  <div
                    key={item.meeting.id}
                    className="absolute p-px"
                    style={{
                      top: (item.startHour - from) * HOUR_HEIGHT,
                      height: Math.max(26, item.hours * HOUR_HEIGHT),
                      left: `${(item.lane / item.lanes) * 100}%`,
                      width: `${100 / item.lanes}%`,
                    }}
                  >
                    <MeetingBlock item={item} onOpen={onOpen} short={item.hours * HOUR_HEIGHT < 40} menu={menu} />
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ---------- Tela ---------- */

export function AgendaView() {
  const router = useRouter();
  const { organizedMeetings, setCurrentMeeting, isLoadingMeetings, organizeAvailable } = useSidebar();
  const { actions: meetingActions, dialogs: meetingDialogs } = useMeetingActions();
  const menu: MeetingMenuProps = { actions: meetingActions, organizeAvailable };
  const [mode, setMode] = useState<AgendaMode>('week');
  const [cursor, setCursor] = useState(() => new Date());

  useEffect(() => {
    try {
      const stored = localStorage.getItem(MODE_KEY);
      if (stored && MODES.some((item) => item.value === stored)) setMode(stored as AgendaMode);
    } catch {
      // Preferência opcional.
    }
  }, []);

  const changeMode = (next: AgendaMode) => {
    setMode(next);
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {
      // Preferência opcional.
    }
  };

  const items = useMemo(() => toAgendaItems(organizedMeetings), [organizedMeetings]);
  const byDay = useMemo(() => groupByDay(items), [items]);

  const openMeeting = useCallback((meeting: MeetingOrg) => {
    setCurrentMeeting({ id: meeting.id, title: meeting.title });
    router.push(`/meeting-details?id=${meeting.id}`);
  }, [router, setCurrentMeeting]);

  const step = mode === 'day' ? 1 : 7;
  const days = mode === 'day' ? [cursor] : weekDays(cursor);
  const isCurrent = mode === 'day'
    ? toDayKey(cursor) === toDayKey(new Date())
    : toDayKey(startOfWeek(cursor)) === toDayKey(startOfWeek(new Date()));
  const periodCount = days.reduce((total, day) => total + (byDay.get(toDayKey(day))?.length ?? 0), 0);
  // Período vazio com reuniões gravadas: explica e leva à última antes dele.
  const periodEmpty = items.length > 0 && periodCount === 0;
  const lastBefore = periodEmpty
    ? lastItemBefore(items, mode === 'day' ? fromDayKey(toDayKey(cursor)) : startOfWeek(cursor))
    : null;

  return (
    <div className="flex h-full min-w-0 flex-col bg-background">
      <TopBar
        title={<span className="block truncate px-2">Agenda</span>}
        actions={
          <div role="tablist" aria-label="Modo de visualização" className="flex rounded-lg bg-muted p-0.5">
            {MODES.map((item) => (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={mode === item.value}
                onClick={() => changeMode(item.value)}
                className={cn(
                  'h-7 rounded-md px-2.5 text-xs transition-colors',
                  mode === item.value ? 'bg-background font-medium text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        }
      />

      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2">
        <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" disabled={isCurrent} onClick={() => setCursor(new Date())}>Hoje</Button>
            <IconButton label={mode === 'day' ? 'Dia anterior' : 'Semana anterior'} onClick={() => setCursor(addDays(cursor, -step))}>
              <ChevronLeft />
            </IconButton>
            <IconButton label={mode === 'day' ? 'Próximo dia' : 'Próxima semana'} onClick={() => setCursor(addDays(cursor, step))}>
              <ChevronRight />
            </IconButton>
            <span className="ml-1 text-sm font-medium" aria-live="polite">{rangeLabel(mode, cursor)}</span>
            {!periodEmpty && (
              <span className="ml-2 text-xs text-muted-foreground">
                {periodCount === 0 ? 'sem reuniões' : periodCount === 1 ? '1 reunião' : `${periodCount} reuniões`}
              </span>
            )}
        </div>
      </div>

      {isLoadingMeetings && items.length === 0 ? (
        <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Carregando reuniões…
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
          <CalendarDays className="h-8 w-8 text-muted-foreground" />
          <p className="text-sm font-medium">Nenhuma reunião gravada ainda</p>
          <p className="max-w-sm text-[13px] text-muted-foreground">As reuniões aparecem aqui, no dia e na hora em que foram gravadas.</p>
        </div>
      ) : periodEmpty ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <CalendarDays className="h-8 w-8 text-muted-foreground" />
          <p className="text-sm font-medium">
            {mode === 'day' ? 'Nenhuma reunião gravada neste dia.' : 'Nenhuma reunião gravada nesta semana.'}
          </p>
          {lastBefore && (
            <Button variant="outline" size="sm" onClick={() => setCursor(lastBefore.start)}>
              Ir para a última reunião
            </Button>
          )}
        </div>
      ) : (
        <HourGrid
          days={days}
          byDay={byDay}
          onOpen={openMeeting}
          onPickDay={(day) => {
            setCursor(day);
            changeMode('day');
          }}
          menu={menu}
        />
      )}
      {meetingDialogs}
    </div>
  );
}
