import { describe, expect, test } from 'bun:test';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import {
  MEETING_TAB_KEY,
  MEETING_TABS,
  MeetingTabs,
  readStoredMeetingTab,
  writeStoredMeetingTab,
} from '../../src/components/MeetingDetails/MeetingTabs';

// Radix (presença das abas) agenda quadros; o bun não tem requestAnimationFrame.
globalThis.requestAnimationFrame ??= ((callback: FrameRequestCallback) => setTimeout(() => callback(0), 0) as unknown as number);
globalThis.cancelAnimationFrame ??= ((id: number) => clearTimeout(id));

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe('abas da reunião', () => {
  test('o resumo é uma aba ao lado de Conversa, Transcrição e Pessoas e tarefas', () => {
    expect(MEETING_TABS.map((tab) => tab.label)).toEqual(['Conversa', 'Transcrição', 'Resumo', 'Pessoas e tarefas']);
  });

  test('a aba escolhida é lembrada; sem escolha, abre no resumo', () => {
    expect(readStoredMeetingTab(memoryStorage())).toBe('summary');
    expect(readStoredMeetingTab(memoryStorage({ [MEETING_TAB_KEY]: 'chat' }))).toBe('chat');
    expect(readStoredMeetingTab(memoryStorage({ [MEETING_TAB_KEY]: 'lixo' }))).toBe('summary');
    const storage = memoryStorage();
    writeStoredMeetingTab('people', storage);
    expect(readStoredMeetingTab(storage)).toBe('people');
  });

  test('transcrição e resumo continuam montados fora da frente (a busca ⌘F procura neles)', () => {
    let renderer: ReactTestRenderer | undefined;
    act(() => {
      renderer = create(
        <MeetingTabs
          activeTab="chat"
          onTabChange={() => {}}
          chat={<p>conversa</p>}
          transcript={<p>transcricao</p>}
          summary={<div data-find-root="summary">resumo</div>}
          people={<p>pessoas</p>}
          summaryBusy
        />,
      );
    });
    const text = JSON.stringify(renderer!.toJSON());
    expect(text).toContain('conversa');
    expect(text).toContain('transcricao');
    expect(text).toContain('resumo');
    expect(text).not.toContain('pessoas"');
    expect(text).toContain('(gerando)');
    act(() => renderer!.unmount());
  });
});
