import { describe, expect, it, vi } from 'vitest';
import type { Board, CanvasItem, Doc, FrameModel } from '../model/board.ts';
import type { Duplicate } from '../model/duplicates.ts';
import { DOC_HEIGHT } from '../model/shapes.ts';
import type { Box, View } from '../model/viewport.ts';
import { type DocInfo, docInfo } from '../shared/docs.ts';
import { type AddingOptions, boardAdding, DOC_COPY_NOT_PLACED, DOC_NOT_COPIED, DOC_NOT_MADE } from './boardAdding.ts';
import { boardClipboard, type Clip } from './boardClipboard.ts';
import type { Inspectors } from './bridge.ts';
import { type ScreenOptions, screenActions } from './screenActions.ts';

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
  forget: vi.fn(),
});

const screens = (board: Board | null, selected: ScreenOptions['selection']['selection'] = null) => {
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

  it('says whether it swapped: not while there is no board, and again with nothing left to swap', () => {
    expect(screens(null).actions.swapPage('/draft', '/real')).toBe(false);
    const s = screens(boardOf(frame('a', '/draft')));
    expect(s.actions.swapPage('/draft', '/real')).toBe(true);
    expect(s.boards.updateFrame).toHaveBeenCalledWith('a', { path: '/real' });
    expect(screens(boardOf(frame('a', '/real'))).actions.swapPage('/draft', '/real')).toBe(true);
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
      addHeadingNear: vi.fn(() => ({ id: 'h', x: 0, y: 0, text: 'Heading', size: 'm' as const })),
      addDoc: vi.fn(() => ({ id: 'd', x: 0, y: 0, slug: 'untitled', width: 360 })),
      addDocCopy: vi.fn((_id: string, slug: string): Doc | null => ({ id: 'd2', x: 900, y: 40, slug, width: 360 })),
      addScreen: vi.fn(() => made),
      addScreens: vi.fn((): FrameModel[] => []),
      addStories: vi.fn((): FrameModel[] => []),
      addVariant: vi.fn(() => made),
      addDuplicate: vi.fn((_item: CanvasItem): Duplicate | null => ({ kind: 'frame', frame: made })),
      addSizes: vi.fn((): { set: string; frames: FrameModel[] } | null => ({ set: 's', frames: [made] })),
      addPaste: vi.fn((_clip: Clip, _at?: { x: number; y: number }): Duplicate | null => ({
        kind: 'frame',
        frame: made,
      })),
    },
    camera: {
      animateTo: vi.fn(),
      fitting: vi.fn((): View | null => ({ x: 0, y: 0, z: 1 })),
      worldCenter: () => ({ x: 500, y: 300 }),
      worldAt: vi.fn((p: { x: number; y: number }): { x: number; y: number } | null => ({ x: p.x - 10, y: p.y - 20 })),
      safeView: vi.fn((): { area: Box; z: number } | null => null),
      bringingInto: vi.fn((_box: Box): View | null => null),
    },
    selection: { active: board?.frames[0], selectItem: vi.fn() },
    edits: { fork: vi.fn() },
    sending: { inSource: () => false },
    show: vi.fn(),
    setTool: vi.fn(),
    setEditingNote: vi.fn(),
    setOpenDoc: vi.fn(),
    docs: {
      create: vi.fn(async () => docInfo('untitled', '', '') as DocInfo | null),
      copy: vi.fn(async (slug: string, _hidden: boolean) => docInfo(`${slug}-copy`, '', '') as DocInfo | null),
    },
    onDraftAdded: vi.fn(),
    onFailed: vi.fn(),
    holdKeys: vi.fn(() => release),
  } satisfies AddingOptions;
  return { ...opts, actions: boardAdding(opts) };
};

describe('boardAdding', () => {
  it('selects a new screen and brings it into view', () => {
    const a = adding(boardOf(frame('a')));
    a.camera.fitting.mockReturnValue({ x: 0, y: 0, z: 0.1 });
    a.camera.bringingInto.mockReturnValue({ x: 5, y: 5, z: 1 });
    a.actions.addFrame();
    expect(a.selection.selectItem).toHaveBeenCalledWith({ kind: 'frame', id: 'new' });
    expect(a.camera.animateTo).toHaveBeenCalledWith({ x: 5, y: 5, z: 1 });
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
    expect(a.boards.addNoteNear).toHaveBeenCalledWith(380, 240, undefined);
    expect(a.setEditingNote).toHaveBeenCalledWith('n');
  });

  it('shows headings if they were hidden when one is added', () => {
    const a = adding(boardOf(frame('a')));
    a.actions.addHeading();
    expect(a.show).toHaveBeenCalledWith('headings');
    expect(a.setEditingNote).toHaveBeenCalledWith('h');
  });

  it('gives the spot search the view, and brings a note it put out of sight into view', () => {
    const a = adding(boardOf(frame('a')));
    const view = { area: { x: 0, y: 0, width: 800, height: 600 }, z: 2 };
    a.camera.safeView.mockReturnValue(view);
    a.boards.addNoteNear.mockReturnValue({ id: 'n', x: 900, y: 700, runs: [] });
    const to = { x: -100, y: -50, z: 2 };
    a.camera.bringingInto.mockReturnValue(to);
    a.actions.addNote();
    expect(a.boards.addNoteNear).toHaveBeenCalledWith(380, 240, view);
    const box = a.camera.bringingInto.mock.calls[0][0];
    expect(box.x).toBeLessThanOrEqual(900);
    expect(box.x + box.width).toBeGreaterThanOrEqual(900 + 240);
    expect(a.camera.animateTo).toHaveBeenCalledWith(to);
  });

  it('leaves the camera alone for a note that is in sight already', () => {
    const a = adding(boardOf(frame('a')));
    a.actions.addNote();
    expect(a.camera.bringingInto).toHaveBeenCalled();
    expect(a.camera.animateTo).not.toHaveBeenCalled();
  });

  it('fits a small board with a screen added, as it always has', () => {
    const a = adding(boardOf(frame('a')));
    a.actions.addFrame();
    expect(a.camera.animateTo).toHaveBeenCalledWith({ x: 0, y: 0, z: 1 });
    expect(a.camera.bringingInto).not.toHaveBeenCalled();
  });

  it('brings a screen added to a large board into view, not the whole board', () => {
    const a = adding(boardOf(frame('a')));
    // The whole board would only fit at the least zoom.
    a.camera.fitting.mockReturnValue({ x: 0, y: 0, z: 0.1 });
    a.actions.addFrame();
    expect(a.camera.animateTo).not.toHaveBeenCalledWith({ x: 0, y: 0, z: 0.1 });
    const box = a.camera.bringingInto.mock.calls[0][0];
    // The new screen's box, label above it: not a box round the board.
    expect(box.y).toBe(-28);
  });

  it('brings a new option into view with the screen it is an option of', () => {
    const source = frame('src', '/', { x: 0, y: 0 });
    const a = adding(boardOf(source));
    a.camera.fitting.mockReturnValue({ x: 0, y: 0, z: 0.1 });
    a.actions.reveal(frame('opt', '/', { x: 4000, y: 0 }), [source]);
    const box = a.camera.bringingInto.mock.calls[0][0];
    expect(box.x).toBe(0);
    expect(box.x + box.width).toBeGreaterThan(4000);
  });

  it('centres the first screen on an empty board, as before', () => {
    const a = adding(boardOf());
    a.actions.reveal(frame('new'));
    expect(a.camera.fitting).toHaveBeenCalled();
    expect(a.camera.bringingInto).not.toHaveBeenCalled();
  });

  it('brings a batch of pages into view as the batch, and a row of sizes with its screen', () => {
    const a = adding(boardOf(frame('a')));
    a.camera.fitting.mockReturnValue({ x: 0, y: 0, z: 0.1 });
    a.boards.addScreens.mockReturnValue([frame('b', '/b', { x: 2000, y: 100 }), frame('c', '/c', { x: 3000, y: 100 })]);
    a.actions.addScreens([]);
    const batch = a.camera.bringingInto.mock.calls[0][0];
    expect(batch.x).toBe(2000);
    expect(batch.x + batch.width).toBeGreaterThan(3000);
    a.boards.addSizes.mockReturnValue({ set: 's', frames: [frame('d', '/', { x: 500, y: 0 })] });
    a.actions.addSizes('a', ['Tablet']);
    const row = a.camera.bringingInto.mock.calls[1][0];
    expect(row.x).toBe(0);
    expect(row.x + row.width).toBeGreaterThan(500);
  });

  it('shows the headings of the stories it adds and brings them into view', () => {
    const a = adding(boardOf(frame('a')));
    a.actions.addStories([]);
    expect(a.show).not.toHaveBeenCalled();
    a.boards.addStories.mockReturnValue([frame('b', '/b', { x: 2000, y: 100 })]);
    a.actions.addStories([]);
    expect(a.show).toHaveBeenCalledWith('headings');
    expect(a.camera.animateTo.mock.calls.length + a.camera.bringingInto.mock.calls.length).toBeGreaterThan(0);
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
    expect(a.onFailed).toHaveBeenCalledWith(DOC_NOT_MADE);
  });

  it('says so too when the server could not be reached', async () => {
    const a = adding(boardOf(frame('a')));
    a.docs.create.mockRejectedValueOnce(new Error('offline'));
    await a.actions.addDoc();
    expect(a.boards.addDoc).not.toHaveBeenCalled();
    expect(a.onFailed).toHaveBeenCalledWith(DOC_NOT_MADE);
    expect(a.holdKeys.mock.results[0].value).toHaveBeenCalled();
  });

  it('says nothing when the document was made', async () => {
    const a = adding(boardOf(frame('a')));
    await a.actions.addDoc();
    expect(a.onFailed).not.toHaveBeenCalled();
  });

  const withPlan = (hiddenFromAI?: boolean) => ({
    ...boardOf(frame('a')),
    docs: [{ id: 'd1', x: 0, y: 0, slug: 'plan', width: 360, ...(hiddenFromAI && { hiddenFromAI }) }],
  });

  it('copies a document’s file, then puts its card by the original, selected', async () => {
    const a = adding(withPlan(true));
    await a.actions.duplicateDoc('d1');
    expect(a.docs.copy).toHaveBeenCalledWith('plan', true);
    expect(a.boards.addDocCopy).toHaveBeenCalledWith('d1', 'plan-copy');
    expect(a.selection.selectItem).toHaveBeenCalledWith({ kind: 'doc', id: 'd2' });
    expect(a.camera.bringingInto.mock.calls[0][0]).toMatchObject({ x: 900, y: 40, width: 360 });
    expect(a.onFailed).not.toHaveBeenCalled();
  });

  it('says why when a document’s copy was not saved, or had no room on the board', async () => {
    const a = adding(withPlan());
    a.docs.copy.mockResolvedValueOnce(null);
    await a.actions.duplicateDoc('d1');
    expect(a.boards.addDocCopy).not.toHaveBeenCalled();
    expect(a.onFailed).toHaveBeenCalledWith(DOC_NOT_COPIED);
    a.boards.addDocCopy.mockReturnValueOnce(null);
    await a.actions.duplicateDoc('d1');
    expect(a.onFailed).toHaveBeenLastCalledWith(DOC_COPY_NOT_PLACED);
    expect(a.selection.selectItem).not.toHaveBeenCalled();
  });

  it('selects a duplicate', () => {
    const a = adding(boardOf(frame('a')));
    a.actions.duplicate({ kind: 'frame', id: 'a' });
    expect(a.boards.addDuplicate).toHaveBeenCalledWith({ kind: 'frame', id: 'a' });
    expect(a.selection.selectItem).toHaveBeenCalledWith({ kind: 'frame', id: 'new' });
  });

  it('brings a screen duplicate into view with its original, and a note duplicate into view', () => {
    const a = adding(boardOf(frame('a')));
    a.camera.fitting.mockReturnValue({ x: 0, y: 0, z: 0.1 });
    a.boards.addDuplicate.mockReturnValueOnce({ kind: 'frame', frame: frame('copy', '/', { x: 6000, y: 0 }) });
    a.actions.duplicate({ kind: 'frame', id: 'a' });
    const box = a.camera.bringingInto.mock.calls[0][0];
    expect(box.x).toBe(0);
    expect(box.x + box.width).toBeGreaterThan(6000);
    a.boards.addDuplicate.mockReturnValueOnce({ kind: 'note', note: { id: 'n2', x: 900, y: 700, runs: [] } });
    a.actions.duplicate({ kind: 'note', id: 'n' });
    const noteBox = a.camera.bringingInto.mock.calls[1][0];
    expect(noteBox.x).toBeLessThanOrEqual(900);
    expect(noteBox.x + noteBox.width).toBeGreaterThan(900 + 200);
  });

  it('copies a screen or note to the board’s clipboard, and nothing else', () => {
    boardClipboard.set(null);
    const a = adding({ ...boardOf(frame('a')), notes: [{ id: 'n', x: 900, y: 0, runs: [] }] });
    a.actions.copy({ kind: 'doc', id: 'd' });
    expect(boardClipboard.get()).toBeNull();
    a.actions.copy({ kind: 'note', id: 'n' });
    expect(boardClipboard.get()).toMatchObject({ kind: 'note', note: { id: 'n' } });
    a.actions.copy({ kind: 'frame', id: 'a' });
    expect(boardClipboard.get()).toMatchObject({ kind: 'frame', frame: { id: 'a' } });
    boardClipboard.set(null);
  });

  it('pastes at the board point under the pointer, selects the paste and brings it into view', () => {
    const a = adding(boardOf(frame('a')));
    a.actions.copy({ kind: 'frame', id: 'a' });
    a.actions.paste({ x: 300, y: 200 });
    expect(a.boards.addPaste).toHaveBeenCalledWith(expect.objectContaining({ kind: 'frame' }), { x: 290, y: 180 });
    expect(a.selection.selectItem).toHaveBeenCalledWith({ kind: 'frame', id: 'new' });
    boardClipboard.set(null);
  });

  it('pastes beside the original with no pointer, or one off the board, and nothing with nothing copied', () => {
    boardClipboard.set(null);
    const a = adding(boardOf(frame('a')));
    a.actions.paste();
    expect(a.boards.addPaste).not.toHaveBeenCalled();
    a.actions.copy({ kind: 'frame', id: 'a' });
    a.actions.paste();
    expect(a.boards.addPaste).toHaveBeenLastCalledWith(expect.anything(), undefined);
    a.camera.worldAt.mockReturnValueOnce(null);
    a.actions.paste({ x: 5, y: 5 });
    expect(a.boards.addPaste).toHaveBeenLastCalledWith(expect.anything(), undefined);
    boardClipboard.set(null);
  });

  it('selects nothing when there was nothing to duplicate', () => {
    const a = adding(boardOf(frame('a')));
    a.boards.addDuplicate.mockReturnValueOnce(null as never);
    a.actions.duplicate({ kind: 'doc', id: 'd' });
    expect(a.selection.selectItem).not.toHaveBeenCalled();
  });

  it('adds sizes beside their screen and brings them into view', () => {
    const a = adding(boardOf(frame('a')));
    a.camera.fitting.mockReturnValue({ x: 0, y: 0, z: 0.1 });
    a.camera.bringingInto.mockReturnValue({ x: 5, y: 5, z: 1 });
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
