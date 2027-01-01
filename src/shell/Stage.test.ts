// @vitest-environment happy-dom
import { act, createElement, createRef } from 'react';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Board, FrameModel, Note } from '../model/board.ts';
import { docInfo } from '../shared/docs.ts';
import { PinRectStore } from './pins.ts';
import { Stage } from './Stage.tsx';
import { render } from './testRender.ts';

// A FrameView's render works out its label twice, for its name bar and its iframe's title: this counts them.
const { frameRenders } = vi.hoisted(() => ({ frameRenders: { count: 0 } }));
vi.mock('../model/board.ts', async (actual) => {
  const board = await actual<typeof import('../model/board.ts')>();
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
  tabStop: null,
  sizes: {},
  layered: {},
  working: {},
  view: { x: 0, y: 0, z: 1 },
  setView: () => {},
  tool: 'inspect',
  spaceHeld: false,
  inert: false,
  activeFrameId: 'a',
  selected: null,
  editingNote: null,
  connected: {},
  rects,
  pointing: { at: async () => null, away: () => {} },
  origins,
  register,
  onFrameLoad: () => {},
  onBackgroundClick: () => {},
  onSelect: () => {},
  onClickItem: () => {},
  onMove: () => {},
  onContextMenu: () => {},
  onRenameFrame: () => {},
  onFrameHeight: () => {},
  onFitFrame: () => {},
  onReloadFrame: () => {},
  onSnapshotBack: () => {},
  onFramePageGone: () => {},
  onPick: () => {},
  runWorking: false,
  onEditNote: () => {},
  onNoteChange: () => {},
  onHeadingChange: () => {},
  docs: { bySlug: {}, loaded: false },
  onOpenDoc: () => {},
  onCommentDoc: () => {},
  onDocChange: () => {},
  onConnect: () => {},
  whyNotDrawn: () => null,
  onReconnect: () => {},
  onEditLabel: () => {},
  ...over,
});
const viewportRef = createRef<HTMLElement>();
const origins = { app: 'http://localhost:1', draft: 'http://localhost:2' };
const register = () => {};
const rects = new PinRectStore();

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

  it('draws each screen’s edge with the Comment tool too, inert there, so a wheel over a page is never lost', () => {
    const edges = (tool: 'inspect' | 'comment') => {
      const view = render(createElement(Stage, props({ tool })));
      const found = Array.from(view.host.querySelectorAll('.device-edge'));
      const inert = found.map((e) => e.classList.contains('is-inert'));
      const titled = found.map((e) => e.querySelector('.device-height')?.hasAttribute('title'));
      view.unmount();
      return { count: found.length, inert, titled };
    };
    const inspect = edges('inspect');
    expect(inspect.count).toBeGreaterThan(0);
    expect(inspect.inert.every((i) => !i)).toBe(true);
    expect(inspect.titled.every(Boolean)).toBe(true);
    const comment = edges('comment');
    expect(comment.count).toBe(inspect.count);
    expect(comment.inert.every(Boolean)).toBe(true);
    expect(comment.titled.every((t) => !t)).toBe(true);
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

describe('Stage drawing documents', () => {
  beforeAll(() => {
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });
  afterAll(() => {
    vi.restoreAllMocks();
  });

  const withDocs: Board = {
    ...board,
    docs: [
      { id: 'd1', x: 0, y: 0, slug: 'brief', width: 400 },
      { id: 'd2', x: 0, y: 500, slug: 'gone', width: 300 },
    ],
  };
  const brief = docInfo('brief', '---\ntitle: Pricing brief\n---\n\n# Goals\n\n- One\n- Two', '');

  it('shows a card’s title and its text rendered, and a card whose file is gone says so', () => {
    const view = render(createElement(Stage, props({ board: withDocs, docs: { bySlug: { brief }, loaded: true } })));
    const [card, gone] = Array.from(view.host.querySelectorAll<HTMLElement>('.doc-card'));
    expect(card.querySelector('.doc-card-title')?.textContent).toBe('Pricing brief');
    expect(card.querySelector('h1')?.textContent).toBe('Goals');
    expect(card.querySelectorAll('li')).toHaveLength(2);
    expect(card.style.width).toBe('400px');
    expect(gone.textContent).toContain('This document’s file is missing');
    expect(gone.textContent).toContain('.canvas/docs/gone.md');
    view.unmount();
  });

  it('does not call a card missing before the list has come', () => {
    const view = render(createElement(Stage, props({ board: withDocs, docs: { bySlug: {}, loaded: false } })));
    expect(view.host.textContent).not.toContain('missing');
    view.unmount();
  });

  it('opens a card on double-click and hides it from AI with its box', () => {
    const onOpenDoc = vi.fn();
    const onDocChange = vi.fn();
    const view = render(
      createElement(
        Stage,
        props({ board: withDocs, docs: { bySlug: { brief }, loaded: true }, onOpenDoc, onDocChange }),
      ),
    );
    const card = view.host.querySelector('.doc-card');
    act(() => card?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    expect(onOpenDoc).toHaveBeenCalledWith('d1');
    const box = card?.querySelector<HTMLInputElement>('input[type=checkbox]');
    act(() => box?.click());
    expect(onDocChange).toHaveBeenCalledWith('d1', { hiddenFromAI: true });
    view.unmount();
  });
});
