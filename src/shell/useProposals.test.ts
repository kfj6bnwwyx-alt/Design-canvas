// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { firstAddresses } from './firstAddresses.ts';
import { lateMoves } from './lateMoves.ts';
import { renderHook } from './testRender.ts';
import { useBoardProposals } from './useProposals.ts';

/** What the server sends, given to the hook as an open tab hears it. */
class Source extends EventTarget {
  close() {}
}
let source = new Source();
/** Called with `new`, as the hook opens its connection. */
function opened() {
  return source;
}

beforeEach(() => {
  source = new Source();
  vi.stubGlobal('EventSource', opened);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}')),
  );
});
afterEach(() => void vi.unstubAllGlobals());

const Button = { id: 'src/Button.tsx#Button', name: 'Button' };
const frame = (id: string, path: string, more: Partial<FrameModel> = {}): FrameModel => ({
  id,
  path,
  device: 'Laptop',
  x: 0,
  y: 0,
  ...more,
});
const SHEET = '/.canvas-sheet/Button.html';
const OPTION = '/__canvas-draft/roomy';
const frames = [
  frame('sheet', SHEET),
  frame('home', '/home'),
  frame('option', OPTION, { optionOf: 'sheet', component: Button, adds: ['icon'] }),
];

/** What the option's screen is said to be once Claude has drawn it again. */
async function redrawn(said: object): Promise<unknown> {
  const updateFrame = vi.fn();
  const boards = { updateFrame, addScreen: vi.fn(), addVariant: vi.fn(), setFrameHeight: vi.fn() };
  const none = vi.fn();
  const { unmount } = renderHook(() =>
    useBoardProposals({
      frames,
      names: [],
      active: undefined,
      inspectors: { send: none } as never,
      boards,
      edits: { change: none, fork: none, groupOf: () => '', propose: none },
      actions: { navigate: none, reveal: none, swapPage: none },
      tell: none,
    }),
  );
  await act(async () => {
    source.dispatchEvent(new MessageEvent('add-screen', { data: JSON.stringify({ page: OPTION, ...said }) }));
  });
  unmount();
  expect(boards.addScreen).not.toHaveBeenCalled();
  return updateFrame.mock.calls[0]?.[1];
}

it('leaves an option drawn again for its own sheet the component it is of', async () => {
  expect(await redrawn({ optionOf: SHEET })).toEqual({ optionOf: 'sheet', component: Button, adds: ['icon'] });
  expect(await redrawn({ adds: [] })).toEqual({ optionOf: 'sheet', component: Button, adds: [] });
});

it('takes the component from one drawn again for another page, so that a pick doesn’t change the component', async () => {
  const got = await redrawn({ optionOf: '/home' });
  expect(got).toEqual({ optionOf: 'home', component: undefined, adds: undefined });
});

/** Which screens are watched once one is added, the board then holds these, and its first address is waited for no more. */
async function watchedOn(then: FrameModel[], added: FrameModel) {
  let board = frames;
  const watch = vi.spyOn(lateMoves, 'watch');
  const none = vi.fn();
  const { rerender, unmount } = renderHook(() =>
    useBoardProposals({
      frames: board,
      names: [],
      active: undefined,
      inspectors: { send: none } as never,
      boards: { updateFrame: none, addScreen: () => added, addVariant: none, setFrameHeight: none },
      edits: { change: none, fork: none, groupOf: () => '', propose: none },
      actions: { navigate: none, reveal: none, swapPage: none },
      tell: none,
    }),
  );
  await act(async () => {
    source.dispatchEvent(new MessageEvent('add-screen', { data: JSON.stringify({ page: added.path }) }));
  });
  board = then;
  rerender();
  await act(async () => firstAddresses.forget(added.id));
  unmount();
  const watched = watch.mock.calls.map(([id]) => id);
  watch.mockRestore();
  return watched;
}

it('watches a screen it added for a late move, but not one taken off the board meanwhile', async () => {
  const added = frame('new', '/orders');
  expect(await watchedOn([...frames, added], added)).toEqual(['new']);
  lateMoves.forget('new');
  expect(await watchedOn(frames, added)).toEqual([]);
});
