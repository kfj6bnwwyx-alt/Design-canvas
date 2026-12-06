import { describe, expect, it, vi } from 'vitest';
import { type DocInfo, docInfo } from '../shared/docs.ts';
import type { Board, FrameModel } from './board.ts';
import { type AddingOptions, boardAdding } from './boardAdding.ts';
import type { Inspectors } from './bridge.ts';
import { type ScreenOptions, screenActions } from './screenActions.ts';
import { DOC_HEIGHT } from './shapes.ts';

const frame = (id: string, path = '/', more: Partial<FrameModel> = {}): FrameModel => ({
  id,
  path,
  device: 'Mobile',
  x: 0,
  y: 0,
  ...more,
});
const boardOf = (...frames: FrameModel[]): Board => ({ frames, notes: [], connectors: [] });
const fakeInspectors = (): Inspectors => ({
  register: vi.fn(),
  send: vi.fn(),
  iframe: vi.fn(() => undefined),
  welcome: vi.fn(),
  leaving: vi.fn(),
});

const screens = (board: Board, selected: ScreenOptions['selection']['selection'] = null) => {
  const opts = {
    boards: {
      board,
      fitToPage: vi.fn(),
      removeFrames: vi.fn(),
      renameVariant: vi.fn(),
      resizeFrame: vi.fn(() => ({ width: 100, height: 200 })),
      updateFrame: vi.fn(),
    },
    camera: { animateTo: vi.fn(), fitting: vi.fn(() => ({ x: 0, y: 0, z: 1 })) },
    selection: { selectItem: vi.fn(), selection: selected },
    inspectors: fakeInspectors(),
    origins: null,
    pageLeaving: vi.fn(),
  } satisfies ScreenOptions;
  return { ...opts, actions: screenActions(opts) };
};

describe('screenActions', () => {
  it('renames a variant as a variant and any other screen as itself', () => {
    const s = screens(boardOf(frame('v', '/', { variant: { name: 'A', of: 'p' } }), frame('p')));
    s.actions.renameFrame('v', 'New');
    expect(s.boards.renameVariant).toHaveBeenCalledWith('v', 'New');
    s.actions.renameFrame('p', 'Home');
    expect(s.boards.updateFrame).toHaveBeenCalledWith('p', { name: 'Home' });
  });

  it('navigates to a rooted path, saying the page is leaving first', () => {
    const s = screens(boardOf(frame('a')));
    s.actions.navigate('a', 'about');
    expect(s.pageLeaving).toHaveBeenCalledWith('a');
    expect(s.boards.updateFrame).toHaveBeenCalledWith('a', { path: '/about' });
  });

  it('follows a resized screen with the camera only when it is the only one', () => {
    const one = screens(boardOf(frame('a')));
    one.actions.resizeFrame('a', 'Mobile');
    expect(one.camera.animateTo).toHaveBeenCalled();
    expect(one.inspectors.send).toHaveBeenCalledWith('a', expect.objectContaining({ type: 'pin-window' }));
    const two = screens(boardOf(frame('a'), frame('b')));
    two.actions.resizeFrame('a', 'Mobile');
    expect(two.camera.animateTo).not.toHaveBeenCalled();
  });

  it('reloads the screens on a page, except the one that has the change', () => {
    const s = screens(boardOf(frame('a', '/x'), frame('b', '/x'), frame('c', '/y')));
    s.actions.reloadPage('/x', 'a');
    expect(s.boards.updateFrame.mock.calls).toEqual([['b', { path: '/x' }]]);
  });

  it('moves the selection off a screen dropped by a swap', () => {
    // Two screens on a draft at the same device as one already on the page: the draft's go.
    const board = boardOf(frame('kept', '/real'), frame('gone', '/draft'));
    const s = screens(board, { kind: 'frame', id: 'gone' });
    s.actions.swapPage('/draft', '/real');
    expect(s.selection.selectItem).toHaveBeenCalledWith({ kind: 'frame', id: 'kept' });
    expect(s.boards.removeFrames).toHaveBeenCalledWith(['gone']);
  });
});

const adding = (board: Board | null) => {
  const made = frame('new');
  const release = vi.fn();
  const opts = {
    boards: {
      board,
      sizes: {},
      addConnector: vi.fn(() => ({
        id: 'c',
        from: { x: 0, y: 0 },
        to: { x: 1, y: 1 },
        arrow: 'end' as const,
        dash: false,
      })),
      addFrame: vi.fn(() => made),
      addNoteNear: vi.fn(() => ({ id: 'n', x: 0, y: 0, runs: [] })),
      addDoc: vi.fn(() => ({ id: 'd', x: 0, y: 0, slug: 'untitled', width: 360 })),
      addScreen: vi.fn(() => made),
      addScreens: vi.fn(() => []),
      addVariant: vi.fn(() => made),
      addDuplicate: vi.fn(() => ({ kind: 'frame' as const, frame: made })),
      addSizes: vi.fn(() => ({ set: 's', frames: [made] })),
    },
    camera: {
      animateTo: vi.fn(),
      fitting: vi.fn(() => ({ x: 0, y: 0, z: 1 })),
      worldCenter: () => ({ x: 500, y: 300 }),
    },
    selection: { active: board?.frames[0], selectItem: vi.fn() },
    edits: { fork: vi.fn() },
    sending: { inSource: () => false },
    show: vi.fn(),
    setTool: vi.fn(),
    setEditingNote: vi.fn(),
    setOpenDoc: vi.fn(),
    docs: { create: vi.fn(async () => docInfo('untitled', '', '') as DocInfo | null) },
    onDraftAdded: vi.fn(),
    holdKeys: vi.fn(() => release),
  } satisfies AddingOptions;
  return { ...opts, actions: boardAdding(opts) };
};

describe('boardAdding', () => {
  it('selects a new screen and brings it into view', () => {
    const a = adding(boardOf(frame('a')));
    a.actions.addFrame();
    expect(a.selection.selectItem).toHaveBeenCalledWith({ kind: 'frame', id: 'new' });
    expect(a.camera.animateTo).toHaveBeenCalled();
  });

  it('adds nothing with no screen to copy', () => {
    const a = adding(null);
    a.actions.addFrame();
    expect(a.boards.addFrame).not.toHaveBeenCalled();
    a.actions.duplicateAsVariant('nope');
    expect(a.boards.addVariant).not.toHaveBeenCalled();
  });

  it("forks a screen's edits into its variant", () => {
    const a = adding(boardOf(frame('a')));
    a.actions.duplicateAsVariant('a');
    expect(a.edits.fork).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'a' }),
      expect.objectContaining({ id: 'new' }),
      a.sending.inSource,
    );
  });

  it('centres a new note in view, opens it for writing, and shows notes if they were hidden', () => {
    const a = adding(boardOf(frame('a')));
    a.actions.addNote();
    expect(a.show).toHaveBeenCalledWith('notes');
    expect(a.boards.addNoteNear).toHaveBeenCalledWith(380, 240);
    expect(a.setEditingNote).toHaveBeenCalledWith('n');
  });

  it('makes a document’s file, then its card where a note would go, selected and open for writing', async () => {
    const a = adding(boardOf(frame('a')));
    await a.actions.addDoc();
    expect(a.show).toHaveBeenCalledWith('docs');
    expect(a.boards.addDoc).toHaveBeenCalledWith(500 - 180, 300 - DOC_HEIGHT / 2, 'untitled');
    expect(a.selection.selectItem).toHaveBeenCalledWith({ kind: 'doc', id: 'd' });
    expect(a.setOpenDoc).toHaveBeenCalledWith({ id: 'd', edit: true, fresh: true });
    // Keys typed meanwhile were held from the board's shortcuts; its title field lets them go when it takes focus.
    expect(a.holdKeys).toHaveBeenCalled();
  });

  it('puts no card on the board when the file could not be made', async () => {
    const a = adding(boardOf(frame('a')));
    a.docs.create.mockResolvedValueOnce(null);
    await a.actions.addDoc();
    expect(a.boards.addDoc).not.toHaveBeenCalled();
    expect(a.setOpenDoc).not.toHaveBeenCalled();
    expect(a.holdKeys.mock.results[0].value).toHaveBeenCalled();
  });

  it('selects a duplicate', () => {
    const a = adding(boardOf(frame('a')));
    a.actions.duplicate({ kind: 'frame', id: 'a' });
    expect(a.boards.addDuplicate).toHaveBeenCalledWith({ kind: 'frame', id: 'a' });
    expect(a.selection.selectItem).toHaveBeenCalledWith({ kind: 'frame', id: 'new' });
  });

  it('selects nothing when there was nothing to duplicate', () => {
    const a = adding(boardOf(frame('a')));
    a.boards.addDuplicate.mockReturnValueOnce(null as never);
    a.actions.duplicate({ kind: 'doc', id: 'd' });
    expect(a.selection.selectItem).not.toHaveBeenCalled();
  });

  it('adds sizes beside their screen and brings them into view', () => {
    const a = adding(boardOf(frame('a')));
    a.actions.addSizes('a', ['Mobile']);
    expect(a.boards.addSizes).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }), ['Mobile']);
    expect(a.camera.animateTo).toHaveBeenCalled();
  });

  it('puts the tool down after drawing a line', () => {
    const a = adding(boardOf(frame('a')));
    a.actions.addConnector({ x: 0, y: 0 }, { x: 1, y: 1 });
    expect(a.selection.selectItem).toHaveBeenCalledWith({ kind: 'connector', id: 'c' });
    expect(a.setTool).toHaveBeenCalledWith('inspect');
  });
});
