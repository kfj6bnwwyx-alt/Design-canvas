// @vitest-environment happy-dom
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { match } from './makeForm.testing.ts';
import { chosenRows, matchRows } from './makeForm.ts';
import { renderHook } from './testRender.ts';
import { type AskMade, useMade } from './useKnownComponents.ts';

const CARD = { id: 'src/Card.tsx#Card', name: 'Card' };
const settle = () => act(async () => {});

function setup(count = 2) {
  const seen = Array.from({ length: count }, (_, i) =>
    match(`.r${i}`, `n${i}`, { source: `src/Home.tsx:${i + 1}:3`, at: '1 div' }),
  );
  const rows = matchRows(seen, [], { page: '/', selector: '.r0' });
  const state = { on: true, changes: 0 };
  const ask = vi.fn<AskMade>(async () => CARD);
  const view = renderHook(() => useMade(state.on, rows, chosenRows(rows), ask, state.changes));
  return { ...view, state, ask };
}

it('asks again of every match once the code has changed, and says so until it has heard', async () => {
  const t = setup();
  expect(t.result.current.isAsking).toBe(true);
  await settle();
  expect(t.result.current.isAsking).toBe(false);
  expect([...t.result.current.made.values()]).toEqual([null, CARD]);
  t.ask.mockResolvedValue(null);
  t.state.changes++;
  t.rerender();
  expect(t.result.current.isAsking).toBe(true);
  await settle();
  expect(t.ask).toHaveBeenCalledTimes(2);
  expect(t.result.current.isAsking).toBe(false);
  expect([...t.result.current.made.values()]).toEqual([null, null]);
  t.unmount();
});

it('hears nothing of an answer about code that has changed since', async () => {
  const t = setup();
  let late = (_: typeof CARD) => {};
  t.ask.mockReset();
  t.ask.mockImplementationOnce(
    () =>
      new Promise((r) => {
        late = r;
      }),
  );
  t.ask.mockResolvedValue(null);
  t.state.changes++;
  t.rerender();
  t.state.changes++;
  t.rerender();
  await settle();
  await act(async () => late(CARD));
  expect([...t.result.current.made.values()]).toEqual([null, null]);
  t.unmount();
});

it('asks two at a time, and forgets what it heard once the form is closed', async () => {
  const t = setup(6);
  expect(t.ask).toHaveBeenCalledTimes(2);
  await settle();
  expect(t.ask).toHaveBeenCalledTimes(5);
  t.state.on = false;
  t.rerender();
  t.state.on = true;
  t.rerender();
  await settle();
  expect(t.ask).toHaveBeenCalledTimes(10);
  t.unmount();
});
