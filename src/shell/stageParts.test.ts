// @vitest-environment happy-dom
// Where the board mounts its boundaries: a screen, a screen's edge, a line or one of Claude's markers fails by itself.
import { act, createElement, createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Board, Connector, FrameModel } from '../model/board.ts';
import { PinRectStore } from './pins.ts';
import { Stage } from './Stage.tsx';
import { broken, failures } from './testParts.ts';
import { render } from './testRender.ts';

vi.mock('./FrameLabel.tsx', async () => ({
  FrameLabel: (await import('./testParts.ts')).standInFor((p: { frame: FrameModel }) => `name ${p.frame.id}`),
}));
vi.mock('./LiveFrame.tsx', async () => ({
  LiveFrame: (await import('./testParts.ts')).standInFor((p: { frame: FrameModel }) => `page ${p.frame.id}`),
}));
vi.mock('./SnapshotView.tsx', async () => ({
  SnapshotView: (await import('./testParts.ts')).standInFor((p: { frame: FrameModel }) => `snapshot ${p.frame.id}`),
}));
vi.mock('./ClickAgain.tsx', async () => ({
  ClickAgain: (await import('./testParts.ts')).standInFor((p: { frameId: string }) => `click ${p.frameId}`),
}));
vi.mock('./FrameEdge.tsx', async () => ({
  FrameEdge: (await import('./testParts.ts')).standInFor((p: { frame: FrameModel }) => `edge ${p.frame.id}`),
}));
vi.mock('./ConnectorLine.tsx', async () => ({
  ConnectorLine: (await import('./testParts.ts')).standInFor((p: { connector: Connector }) => `line ${p.connector.id}`),
}));

type StageProps = Parameters<typeof Stage>[0];

const frame = (id: string, x: number): FrameModel => ({ id, path: '/', device: 'Mobile', x, y: 20 });
const line = (id: string, from: string, to: string) =>
  ({ id, from: { item: from }, to: { item: to } }) as unknown as Connector;
const board: Board = {
  frames: [frame('a', 0), frame('b', 600)],
  notes: [],
  connectors: [line('l1', 'a', 'b'), line('l2', 'b', 'a')],
};
const sizes = { a: { width: 390, height: 500 }, b: { width: 390, height: 700 } };
const nothing = () => {};
const said = { onSelect: vi.fn(), onContextMenu: vi.fn(), onFramePageGone: vi.fn() };

const props = (over: Partial<StageProps> = {}): StageProps => ({
  viewport: createRef<HTMLElement>(),
  board,
  tabStop: null,
  sizes,
  layered: {},
  working: {},
  view: { x: 0, y: 0, z: 1 },
  setView: nothing,
  tool: 'inspect',
  spaceHeld: false,
  inert: false,
  activeFrameId: 'a',
  selected: null,
  editingNote: null,
  connected: {},
  rects: new PinRectStore(),
  pointing: { at: async () => null, away: nothing },
  origins: { app: 'http://localhost:1', draft: 'http://localhost:2' },
  register: nothing,
  onFrameLoad: nothing,
  onBackgroundClick: nothing,
  onClickItem: nothing,
  onMove: nothing,
  onRenameFrame: nothing,
  onFrameHeight: nothing,
  onFitFrame: nothing,
  onReloadFrame: nothing,
  onSnapshotBack: nothing,
  onPick: nothing,
  runWorking: false,
  onEditNote: nothing,
  onNoteChange: nothing,
  onHeadingChange: nothing,
  docs: { bySlug: {}, loaded: false },
  onOpenDoc: nothing,
  onCommentDoc: nothing,
  onDocChange: nothing,
  onConnect: nothing,
  whyNotDrawn: () => null,
  onReconnect: nothing,
  onEditLabel: nothing,
  ...said,
  ...over,
});
const stage = (over?: Partial<StageProps>) => createElement(Stage, props(over));
const part = (host: HTMLElement, name: string) => host.querySelector(`[data-part="${name}"]`);
const tryAgain = (host: HTMLElement) =>
  act(() => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Try again')?.click());
/** The board with the first screen at another place: a new object for it, and the same one for the other. */
const moved: Board = { ...board, frames: [{ ...board.frames[0], x: 40 }, board.frames[1]] };

const PARTS = ['a', 'b'].flatMap((id) => [`name ${id}`, `page ${id}`, `snapshot ${id}`, `click ${id}`, `edge ${id}`]);
const LINES = ['line l1', 'line l2'];

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(nothing);
  broken.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  for (const fn of Object.values(said)) fn.mockClear();
});

describe('a screen that can’t be drawn', () => {
  const failed = (host: HTMLElement) => host.querySelector<HTMLElement>('.device.is-failed');

  it('says so at its own place and size, and leaves the other screen, the edges and the lines', () => {
    broken.add('page a');
    const { host, unmount } = render(stage());
    expect(failures(host)).toEqual(['Screen stopped working.']);
    const at = failed(host)?.style;
    expect([at?.left, at?.top, at?.width, at?.height]).toEqual(['0px', '20px', '390px', '500px']);
    for (const name of [...PARTS.filter((p) => p.endsWith('b')), 'edge a', ...LINES])
      expect(part(host, name)).not.toBeNull();
    unmount();
  });

  it('tells the board its page has gone, once', () => {
    broken.add('page a');
    const { rerender, unmount } = render(stage());
    rerender(stage({ selected: { kind: 'frame', id: 'a' } }));
    expect(said.onFramePageGone).toHaveBeenCalledExactlyOnceWith('a');
    unmount();
  });

  it('can still be picked and right-clicked', () => {
    broken.add('page a');
    const { host, rerender, unmount } = render(stage());
    const box = failed(host);
    act(() => {
      box?.querySelector('p')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
      box?.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }));
    });
    expect(said.onSelect).toHaveBeenCalledWith({ kind: 'frame', id: 'a' });
    expect(said.onContextMenu).toHaveBeenCalledWith({ kind: 'frame', id: 'a' }, expect.anything());
    rerender(stage({ selected: { kind: 'frame', id: 'a' } }));
    expect(failed(host)?.classList.contains('is-selected')).toBe(true);
    unmount();
  });

  it('is drawn again on Try again, and when it changes', () => {
    for (const again of ['try', 'change']) {
      broken.add('page a');
      const { host, rerender, unmount } = render(stage());
      broken.clear();
      rerender(stage({ selected: { kind: 'frame', id: 'a' } }));
      expect(part(host, 'page a')).toBeNull();
      if (again === 'try') tryAgain(host);
      else rerender(stage({ board: moved }));
      expect(part(host, 'page a')).not.toBeNull();
      expect(failures(host)).toEqual([]);
      unmount();
    }
  });
});

describe('a part of a screen that can’t be drawn', () => {
  it.each([
    ['name a', 'The name bar stopped working.'],
    ['snapshot a', 'The last-seen snapshot stopped working.'],
    ['click a', 'The message on the screen stopped working.'],
    ['edge a', 'The screen’s edge stopped working.'],
  ])('%s: says so, and the page it’s on is the one that was there', (name, words) => {
    const { host, rerender, unmount } = render(stage());
    const pages = [part(host, 'page a'), part(host, 'page b')];
    expect(pages).not.toContain(null);
    broken.add(name);
    rerender(stage({ board: moved }));
    expect(failures(host)).toEqual([words]);
    broken.clear();
    tryAgain(host);
    expect(part(host, name)).not.toBeNull();
    expect([part(host, 'page a'), part(host, 'page b')]).toEqual(pages);
    unmount();
  });
});

describe('the screens’ pages', () => {
  it('stay the same elements while the board changes round them', () => {
    const { host, rerender, unmount } = render(stage());
    const pages = () => ['a', 'b'].map((id) => part(host, `page ${id}`));
    const first = pages();
    const [a, b] = board.frames;
    for (const over of [
      { board: moved },
      { selected: { kind: 'frame', id: 'b' } as const, activeFrameId: 'b' },
      { sizes: { ...sizes, a: { width: 390, height: 900 } }, layered: { a: true } },
      { connected: { a: true }, working: { b: null } },
      { tool: 'connect' as const },
      { board: { ...board, frames: [{ ...a, name: 'One' }, b] } },
      { board: { ...board, frames: [a, frame('c', 1200), b] } },
      { board: { ...board, frames: [b, a] } },
    ]) {
      rerender(stage(over));
      expect(pages().every((el, i) => el === first[i])).toBe(true);
    }
    unmount();
  });
});

describe('a line that can’t be drawn', () => {
  it('isn’t there, with no words in the drawing, and leaves the other line and the screens', () => {
    broken.add('line l1');
    const { host, unmount } = render(stage());
    expect(failures(host)).toEqual([]);
    expect(part(host, 'line l1')).toBeNull();
    for (const name of ['line l2', ...PARTS]) expect(part(host, name)).not.toBeNull();
    expect(console.error).toHaveBeenCalled();
    unmount();
  });

  it('is drawn again when what it joins changes, and not before', () => {
    broken.add('line l1');
    const { host, rerender, unmount } = render(stage());
    broken.clear();
    rerender(stage({ view: { x: 5, y: 5, z: 2 } }));
    expect(part(host, 'line l1')).toBeNull();
    rerender(stage({ board: moved }));
    expect(part(host, 'line l1')).not.toBeNull();
    unmount();
  });
});
