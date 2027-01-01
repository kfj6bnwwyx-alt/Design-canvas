// @vitest-environment happy-dom
import { act, createElement, createRef } from 'react';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Board, FrameModel } from '../model/board.ts';
import { BoardStage, type BoardStageProps } from './BoardStage.tsx';
import type { ClaudeDomain } from './domains.ts';
import { PinRectStore } from './pins.ts';
import { render } from './testRender.ts';
import { ViewStore } from './viewStore.ts';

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

const frames: FrameModel[] = ['a', 'b', 'c'].map((id) => ({ id, path: '/', device: 'Mobile', x: 0, y: 0 }));
const items: Board = { frames, notes: [], connectors: [] };
const origins = { app: 'http://localhost:1', draft: 'http://localhost:2' };
const ready = { board: items, drawn: items, active: frames[0], origins };
const viewport = createRef<HTMLElement>();
const register = () => {};
const store = new ViewStore({ x: 0, y: 0, z: 1 });
const pinRects = new PinRectStore();

/** The domains as useShell makes them on every render: new objects and closures around the same state. */
const props = (): BoardStageProps => ({
  ready,
  view: {
    viewport,
    store,
    setView: () => {},
    tool: 'inspect',
    spaceHeld: false,
    panels: { showRight: () => {} } as unknown as BoardStageProps['view']['panels'],
    openMenu: () => {},
  },
  board: {
    sizes: {},
    layered: {},
    working: {},
    connected: {},
    pointing: { at: async () => null, away: () => {} },
    editingNote: null,
    setEditingNote: () => {},
    focusLabel: () => {},
    register,
    welcome: () => {},
    moveItem: () => {},
    renameFrame: () => {},
    setFrameHeight: () => {},
    fitFrame: () => {},
    reloadFrame: () => {},
    snapshotBack: () => {},
    pageLeaving: () => {},
    updateNote: () => {},
    updateHeading: () => {},
    updateDoc: () => {},
    docs: { bySlug: {}, loaded: true, save: async () => null },
    setOpenDoc: () => {},
    addConnector: () => {},
    updateConnector: () => {},
  },
  selection: { canvasSel: null, selected: null, clearSelection: () => {}, selectItem: () => {} },
  comments: { closeFloating: () => {}, pinRects, threads: [], placeComment: () => {} },
  inert: false,
  claude: {
    status: null,
    sayings: [],
    pickOption: async () => {},
    report: () => {},
    runs: { working: false, turns: [] as ClaudeDomain['runs']['turns'] } as ClaudeDomain['runs'],
  },
});

describe('BoardStage redrawing screens', () => {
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

  it('leaves them alone when the camera moves', () => {
    const { host, unmount } = render(createElement(BoardStage, props()));
    expect(frameRenders.count).toBe(frames.length);
    frameRenders.count = 0;
    for (let i = 1; i <= 5; i++) act(() => store.set((v) => ({ ...v, x: v.x + 10 })));
    expect(frameRenders.count).toBe(0);
    expect((host.querySelector('.world') as HTMLElement).style.transform).toContain('translate(');
    unmount();
  });

  it('leaves them alone when a server event gives it new domains', () => {
    const { rerender, unmount } = render(createElement(BoardStage, props()));
    frameRenders.count = 0;
    rerender(createElement(BoardStage, props()));
    expect(frameRenders.count).toBe(0);
    unmount();
  });
});
