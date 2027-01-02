import { afterEach, beforeEach, expect, mock, test } from 'bun:test';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

const calls: Array<[string, unknown]> = [];
let answers: Record<string, unknown> = {};
const originalCore = { ...(await import('@tauri-apps/api/core')) };
mock.module('@tauri-apps/api/core', () => ({
  ...originalCore,
  invoke: async (command: string, args?: unknown) => {
    calls.push([command, args]);
    const answer = answers[command];
    if (answer instanceof Error) throw answer.message;
    return answer;
  },
}));
const handlers: Record<string, (event: { payload: unknown }) => void> = {};
const originalEvent = { ...(await import('@tauri-apps/api/event')) };
mock.module('@tauri-apps/api/event', () => ({
  ...originalEvent,
  listen: async (name: string, handler: (event: { payload: unknown }) => void) => { handlers[name] = handler; return () => { delete handlers[name]; }; },
}));
// O diálogo real usa portal e precisa de um navegador.
const pass = (tag: string) => ({ children }: any) => { const Tag = tag as any; return <Tag>{children}</Tag>; };
let closeDialog: (open: boolean) => void = () => {};
mock.module('@/components/ui/dialog', () => ({
  Dialog: ({ children, onOpenChange }: any) => { closeDialog = onOpenChange; return <div>{children}</div>; },
  DialogContent: pass('section'), DialogHeader: pass('header'), DialogTitle: pass('h1'), DialogDescription: pass('p'), DialogFooter: pass('footer'),
}));
const { UsageDataDialog } = await import('../../src/components/Privacy/UsageDataDialog');
const { UsageDataCard } = await import('../../src/components/Privacy/UsageDataCard');

const report = { app: 'meetily', versao: '1.9.7', gravadas: '3-5' };
const status = { enabled: false, ask: true, recording: false, report, lastSent: null };
let view: ReactTestRenderer | undefined;
let dialogOpen = false;
const originalDocument = globalThis.document;
beforeEach(() => {
  dialogOpen = false;
  (globalThis as any).document = { visibilityState: 'visible', querySelector: () => (dialogOpen ? {} : null) };
  answers = { usage_data_status: status, usage_data_choose: { ...status, enabled: true, ask: false } };
});
afterEach(async () => {
  await act(async () => view?.unmount());
  view = undefined;
  calls.length = 0;
  (globalThis as any).document = originalDocument;
});

const open = async (element: React.ReactElement) => { await act(async () => { view = create(element); }); };
const text = () => JSON.stringify(view!.toJSON());
const click = async (label: string) => {
  const button = view!.root.findAll((node) => node.type === 'button' && node.children.includes(label))[0];
  await act(async () => { button.props.onClick(); });
};
const names = () => calls.map(([command]) => command);

test('asks once: it is marked as asked before it shows', async () => {
  await open(<UsageDataDialog />);
  expect(names()).toEqual(['usage_data_status', 'usage_data_asked']);
  expect(text()).toContain('Quer ajudar a melhorar o Meetily?');
});

test('does not ask when it is not the time, over another dialog, or when it cannot be marked', async () => {
  answers.usage_data_status = { ...status, ask: false };
  await open(<UsageDataDialog />);
  expect(view!.toJSON()).toBeNull();
  await act(async () => view!.unmount());
  answers.usage_data_status = status;
  dialogOpen = true;
  await open(<UsageDataDialog />);
  expect(view!.toJSON()).toBeNull();
  await act(async () => view!.unmount());
  dialogOpen = false;
  answers.usage_data_asked = new Error('disco cheio');
  await open(<UsageDataDialog />);
  expect(view!.toJSON()).toBeNull();
});

test('shows the report before the choice, and the two answers look the same', async () => {
  await open(<UsageDataDialog />);
  const [no, yes] = ['Agora não', 'Quero ajudar'].map((label) => view!.root.findAll((node) => node.type === 'button' && node.children.includes(label))[0]);
  expect(no.props.className).toBe(yes.props.className);
  await click('Ver exatamente o que é enviado');
  expect(text()).toContain('Reuniões gravadas');
  expect(text()).toContain('3 a 5');
  expect(names()).not.toContain('usage_data_choose');
});

test('yes, no and closing each save the right answer', async () => {
  await open(<UsageDataDialog />);
  await click('Quero ajudar');
  expect(calls.at(-1)).toEqual(['usage_data_choose', { enabled: true }]);
  expect(text()).toContain('Obrigado pela ajuda');
  await act(async () => { closeDialog(false); });
  expect(calls.filter(([command]) => command === 'usage_data_choose').length).toBe(1);
  await act(async () => view!.unmount());

  await open(<UsageDataDialog />);
  await click('Agora não');
  expect(calls.at(-1)).toEqual(['usage_data_choose', { enabled: false }]);
  await act(async () => view!.unmount());

  await open(<UsageDataDialog />);
  await act(async () => { closeDialog(false); });
  expect(calls.at(-1)).toEqual(['usage_data_choose', { enabled: false }]);
  expect(view!.toJSON()).toBeNull();
});

test('a meeting comes first: the request steps aside and returns after it', async () => {
  const realSetInterval = globalThis.setInterval;
  const ticks: Array<() => void> = [];
  (globalThis as any).setInterval = (run: () => void) => { ticks.push(run); return 0; };
  try {
    await open(<UsageDataDialog />);
    for (const event of ['auto-record-prompt', 'recording-starting', 'recording-started']) {
      await act(async () => { handlers[event]({ payload: null }); });
      expect(view!.toJSON()).toBeNull();
      answers.usage_data_status = { ...status, ask: false, recording: true };
      await act(async () => { ticks.at(-1)!(); });
      expect(view!.toJSON()).toBeNull();
      answers.usage_data_status = { ...status, ask: false };
      await act(async () => { ticks.at(-1)!(); });
      expect(text()).toContain('Quer ajudar a melhorar o Meetily?');
    }
    expect(names()).not.toContain('usage_data_choose');
  } finally {
    globalThis.setInterval = realSetInterval;
  }
});

test('the settings show what is off, what would go and what went', async () => {
  answers.usage_data_status = { ...status, ask: false };
  await open(<UsageDataCard />);
  expect(text()).toContain('Nada é enviado.');
  await act(async () => view!.unmount());
  answers.usage_data_status = { ...status, enabled: true, lastSent: { on: '2027-01-09', report } };
  await open(<UsageDataCard />);
  expect(text()).toContain('Último resumo enviado, em 9 de janeiro de 2027');
  expect(text()).not.toContain('Nada é enviado.');
});
