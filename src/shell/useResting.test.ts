// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { instanceCounts } from './instanceCounts.ts';
import type { Facts } from './restingCandidates.ts';
import { restingScreens } from './restingScreens.ts';
import { renderHook } from './testRender.ts';
import { keepingCounted, useResting } from './useResting.ts';

const facts = (resting: string[] = []) =>
  ({
    frames: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
    needsPage: new Set(['c']),
    resting: (id: string) => resting.includes(id),
  }) as unknown as Facts;
const kept = (resting?: string[]) => [...keepingCounted(facts(resting), 0).needsPage].sort();

/** Counting begun, with some said to be in one screen and none in another. */
function count(): void {
  instanceCounts.start('Card', { file: 'src/Card.tsx', from: 1, to: 9, users: [] }, 0);
  const said = { type: 'instances-found', requestId: instanceCounts.ask()?.requestId ?? '', capped: false } as const;
  const found = { ...said, unsure: false, marked: true, settled: true };
  instanceCounts.answered('a', { ...found, count: 2 });
  instanceCounts.answered('b', { ...found, count: 0 });
}

afterEach(() => instanceCounts.stop());

describe('keepingCounted', () => {
  it('keeps a live screen with some outlined, and leaves one at rest to be woken in its turn', () => {
    count();
    expect(kept()).toEqual(['c']);
    instanceCounts.setOutline(true);
    expect(kept()).toEqual(['a', 'c']);
    expect(kept(['a'])).toEqual(['c']);
    instanceCounts.setOutline(false);
    expect(kept()).toEqual(['c']);
  });
});

describe('a screen that leaves the board', () => {
  const frame = (id: string): FrameModel => ({ id, path: '/', device: 'Laptop', x: 0, y: 0 });

  it('is told of once, whatever took it off, and again only if it comes back and goes again', () => {
    const removed = vi.fn((id: string) => restingScreens.forget(id));
    let frames = [frame('a'), frame('b')];
    const options = () => ({
      frames,
      sizes: {},
      getView: () => ({ x: 0, y: 0, z: 1 }),
      viewport: { current: null },
      selection: null,
      edits: [],
      pages: {} as never,
      verified: () => false,
      sent: null,
      working: {},
      layered: {},
      commentOn: null,
      keepLive: false,
      counting: 0,
      snapshotAgain: vi.fn(),
      pageLeaving: vi.fn(),
      removed,
    });
    const hook = renderHook(() => useResting(options()));
    const show = (...ids: string[]) => {
      frames = ids.map(frame);
      hook.rerender();
    };
    show('a', 'b');
    expect(removed).not.toHaveBeenCalled();
    show('a');
    show('a');
    expect(removed.mock.calls).toEqual([['b']]);
    show('a', 'b');
    show('b');
    show();
    expect(removed.mock.calls).toEqual([['b'], ['a'], ['b']]);
    hook.unmount();
  });
});
