// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from 'vitest';
import type { FrameControl } from './frameWrap.ts';
import { together } from './idleMotion.ts';
import { InnerMotion } from './innerMotion.ts';

let follow: (win: Window) => () => void;
vi.mock('./ownFrames.ts', () => ({
  watchOwnFrames: (_doc: Document, on: (win: Window) => () => void) => {
    follow = on;
    return () => {};
  },
}));
const taken = vi.fn();
vi.mock('./frames.ts', () => ({ takeFrames: (win: Window) => taken(win) }));

/** A page in a frame: loaded a while ago, with one animation that never ends. */
function innerPage() {
  const spin = {
    playState: 'running',
    playbackRate: 1,
    effect: { getComputedTiming: () => ({ endTime: Number.POSITIVE_INFINITY }) },
    updatePlaybackRate(rate: number) {
      this.playbackRate = rate;
    },
  };
  const doc = document.implementation.createHTMLDocument('');
  Object.defineProperty(doc, 'readyState', { value: 'complete' });
  Object.assign(doc, { getAnimations: () => [spin] });
  const performance = { now: () => 60_000, getEntriesByType: () => [{ loadEventEnd: 100 }] };
  return { win: { document: doc, performance } as unknown as Window, spin };
}

const control = () => ({
  hold: vi.fn(),
  release: vi.fn(),
  held: () => false,
  onChange: vi.fn(),
  onFrame: vi.fn(),
  ranFor: () => 60_000,
  frame: vi.fn(),
});

beforeEach(() => taken.mockReset());

it('holds a frame’s own loops and motion with the page, and lets them go when it leaves', () => {
  const frames = control();
  taken.mockReturnValue(frames satisfies FrameControl);
  const inner = new InnerMotion();
  const changed = vi.fn();
  inner.onChange = changed;
  inner.start(document);
  const { win, spin } = innerPage();
  const leave = follow(win);
  inner.hold();
  expect(frames.hold).toHaveBeenCalled();
  expect(spin.playbackRate).toBe(0);
  expect(inner.holding).toBe(true);
  expect(changed).toHaveBeenCalled();
  inner.release();
  expect(frames.release).toHaveBeenCalled();
  expect(spin.playbackRate).toBe(1);
  expect(inner.holding).toBe(false);
  inner.hold();
  leave();
  expect(spin.playbackRate).toBe(1);
  expect(inner.holding).toBe(false);
});

it('takes a document’s frames once, however often its frame is looked at', () => {
  taken.mockReturnValue(control());
  const inner = new InnerMotion();
  inner.start(document);
  const { win } = innerPage();
  follow(win)();
  follow(win);
  expect(taken).toHaveBeenCalledOnce();
});

it('lets one hold go though the other throws', () => {
  const broken = {
    holding: false,
    hold: vi.fn(),
    release: () => {
      throw new Error('the page’s own');
    },
  };
  const other = { holding: true, hold: vi.fn(), release: vi.fn() };
  const both = together(broken, other);
  expect(both.holding).toBe(true);
  both.hold();
  expect(other.hold).toHaveBeenCalled();
  expect(() => both.release()).not.toThrow();
  expect(other.release).toHaveBeenCalled();
});
