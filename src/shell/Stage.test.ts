// @vitest-environment happy-dom
import { act, createElement, createRef } from 'react';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Board, FrameModel, Note } from './board.ts';
import { Stage } from './Stage.tsx';
import { render } from './testRender.ts';

// A FrameView's render works out its label twice, for its name bar and its iframe's title: this counts them.
const { frameRenders } = vi.hoisted(() => ({ frameRenders: { count: 0 } }));
vi.mock('./board.ts', async (actual) => {
  const board = await actual<typeof import('./board.ts')>();
  return {
    ...board,
    frameLabel: (frame: FrameModel) => {
      frameRenders.count += 0.5;
      return board.frameLabel(frame);
    },
  };
});

const frame = (id: string): FrameModel => ({ id, path: '/', device: 'Mobile', x: 0, y: 0 });
const note = (id: string): Note => ({ id, x: 0, y: 0, runs: [{ text: 'hi' }] });
const board: Board = { frames: ['a', 'b', 'c', 'd'].map(frame), notes: [note('n')], connectors: [] };

/** Stage's props as the shell makes them: new closures and objects every time, the same screens. */
const props = (over: Partial<Parameters<typeof Stage>[0]> = {}): Parameters<typeof Stage>[0] => ({
  viewport: viewportRef,
  board,
  sizes: {},
  working: {},
  view: { x: 0, y: 0, z: 1 },
  setView: () => {},
  tool: 'inspect',
  spaceHeld: false,
  activeFrameId: 'a',
  selected: null,
  editingNote: null,
  connected: {},
  origins,
  register,
  onFrameLoad: () => {},
  onBackgroundClick: () => {},
  onSelect: () => {},
  onMove: () => {},
  onRenameFrame: () => {},
  onFrameHeight: () => {},
  onFitFrame: () => {},
  onPick: () => {},
  onEditNote: () => {},
  onNoteChange: () => {},
  onConnect: () => {},
  onReconnect: () => {},
  onEditLabel: () => {},
  ...over,
});
const viewportRef = createRef<HTMLElement>();
const origins = { app: 'http://localhost:1', draft: 'http://localhost:2' };
const register = () => {};

const draw = () => {
  const view = render(createElement(Stage, props()));
  frameRenders.count = 0;
  return { ...view, redraw: (over?: Parameters<typeof props>[0]) => view.rerender(createElement(Stage, props(over))) };
};

describe('Stage redrawing screens', () => {
  beforeAll(() => {
    // The screens' pages aren't under test, and happy-dom logs to the real console that it won't load them.
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });
  afterAll(() => {
    vi.restoreAllMocks();
  });
  beforeEach(() => {
    frameRenders.count = 0;
  });

  it('leaves them alone when a server event re-renders the shell', () => {
    const { redraw, unmount } = draw();
    redraw({ connected: {}, working: {} });
    expect(frameRenders.count).toBe(0);
    unmount();
  });

  it('leaves them alone on every frame of a pan or zoom', () => {
    const { redraw, unmount } = draw();
    for (let i = 1; i <= 10; i++) redraw({ view: { x: i, y: i, z: 1 + i / 10 } });
    expect(frameRenders.count).toBe(0);
    unmount();
  });

  it('redraws only the one whose state changed', () => {
    const { redraw, unmount } = draw();
    redraw({ connected: { b: true } });
    expect(frameRenders.count).toBe(1);
    frameRenders.count = 0;
    redraw({ connected: { b: true }, activeFrameId: 'c' });
    expect(frameRenders.count).toBe(2); // a stops being active, c starts
    frameRenders.count = 0;
    redraw({
      connected: { b: true },
      activeFrameId: 'c',
      board: { ...board, frames: board.frames.map((f) => (f.id === 'd' ? { ...f, x: 50 } : f)) },
    });
    expect(frameRenders.count).toBe(1);
    unmount();
  });

  it('redraws one whose fitted size changed, and not for an equal size in a new object', () => {
    const { redraw, unmount } = draw();
    redraw({ sizes: { a: { width: 390, height: 2000 } } });
    expect(frameRenders.count).toBe(1);
    frameRenders.count = 0;
    redraw({ sizes: { a: { width: 390, height: 2000 } } });
    expect(frameRenders.count).toBe(0);
    unmount();
  });

  it('still calls the latest handler after skipping the redraw', () => {
    const { host, redraw, unmount } = draw();
    const first = vi.fn();
    const second = vi.fn();
    redraw({ onFitFrame: first });
    redraw({ onFitFrame: second });
    const edge = host.querySelector('.device-height');
    if (!edge) throw new Error('no edge to double-click');
    act(() => edge.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledExactlyOnceWith('a');
    unmount();
  });

  it('keeps the page sandboxed so it cannot navigate the canvas away', () => {
    const { host, unmount } = draw();
    const sandbox = host.querySelector('iframe')?.getAttribute('sandbox') ?? '';
    expect(sandbox).toContain('allow-scripts');
    expect(sandbox).toContain('allow-same-origin');
    expect(sandbox).not.toContain('allow-top-navigation');
    unmount();
  });
});
