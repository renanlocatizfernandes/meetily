import { expect, spyOn, test } from 'bun:test';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { CrashBoundary } from '../../src/components/Shell/CrashNotice';

test('a failed section says so, leaves the rest alone and can be tried again', async () => {
  const quiet = spyOn(console, 'error').mockImplementation(() => {});
  let broken = true;
  const Section = () => {
    if (broken) throw new Error('dados inesperados');
    return <p>conteúdo da aba</p>;
  };
  let view!: ReactTestRenderer;
  await act(async () => {
    view = create(<div><p>gravação em andamento</p><CrashBoundary title="Esta parte parou"><Section /></CrashBoundary></div>);
  });
  const text = () => JSON.stringify(view.toJSON());
  expect(text()).toContain('gravação em andamento');
  expect(text()).toContain('Esta parte parou');
  expect(text()).not.toContain('dados inesperados');
  broken = false;
  await act(async () => { view.root.findAllByType('button')[0].props.onClick(); });
  expect(text()).toContain('conteúdo da aba');
  await act(async () => view.unmount());
  quiet.mockRestore();
});
