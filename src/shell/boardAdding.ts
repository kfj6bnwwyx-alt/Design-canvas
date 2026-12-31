import { boundsWith, placedBox, unionBoxes } from '../model/addedBounds.ts';
import type { NewScreen } from '../model/addPages.ts';
import { type CanvasItem, type ConnectorEnd, DOC_WIDTH, type FrameModel, NOTE_SIZE, sizeOf } from '../model/board.ts';
import { duplicateBox } from '../model/duplicateBox.ts';
import { itemOf } from '../model/duplicates.ts';
import { noteBox } from '../model/freeSpace.ts';
import { headingBox } from '../model/headings.ts';
import { DOC_HEIGHT } from '../model/shapes.ts';
import { headingRoom, type StoryScreen } from '../model/storySheet.ts';
import { type Box, DEFAULT_DEVICE, LABEL_SPACE } from '../model/viewport.ts';
import { draftPage } from '../shared/drafts.ts';
import { boardClipboard, canCopy, clipOf } from './boardClipboard.ts';
import { cardHeights } from './cardHeights.ts';
import { fitBoard } from './fitBoard.ts';
import { holdKeys } from './keyHold.ts';
import type { Layers } from './layers.ts';
import type { Tool } from './Stage.tsx';
import type { BoardApi } from './useBoard.ts';
import type { CameraApi } from './useCamera.ts';
import type { DocsApi } from './useDocs.ts';
import type { EditSendingApi } from './useEditSending.ts';
import type { EditsApi } from './useEdits.ts';
import type { SelectionApi } from './useSelection.ts';
import type { OpenDoc } from './useUiState.ts';

/** Said when the server made no file for a new document. */
export const DOC_NOT_MADE = "Couldn't make a new document. The canvas didn't save one, so nothing was added.";

/** Said when the server made no file for a copy, or the copy had no room left by its original. */
export const DOC_NOT_COPIED = "Couldn't duplicate the document. The canvas didn't save a copy, so nothing was added.";
export const DOC_COPY_NOT_PLACED =
  'The copy was made, but there is no room by the original. The Board tab can place it.';

export interface AddingOptions {
  boards: Pick<
    BoardApi,
    | 'addConnector'
    | 'addDoc'
    | 'addDocCopy'
    | 'addDuplicate'
    | 'addHeadingNear'
    | 'addFrame'
    | 'addNoteNear'
    | 'addPaste'
    | 'addScreen'
    | 'addScreens'
    | 'addSizes'
    | 'addStories'
    | 'addVariant'
    | 'board'
    | 'sizes'
  >;
  docs: Pick<DocsApi, 'create' | 'copy'>;
  camera: Pick<CameraApi, 'animateTo' | 'bringingInto' | 'fitting' | 'safeView' | 'worldAt' | 'worldCenter'>;
  selection: Pick<SelectionApi, 'active' | 'selectItem'>;
  edits: Pick<EditsApi, 'fork'>;
  sending: Pick<EditSendingApi, 'inSource'>;
  show: (layer: keyof Layers) => void;
  setTool: (tool: Tool) => void;
  setEditingNote: (id: string | null) => void;
  setOpenDoc: (open: OpenDoc | null) => void;
  /** A new draft is on the board: say what it should be. */
  onDraftAdded: () => void;
  /** Something an add couldn't do, said to the person (`useTrouble`). */
  onFailed: (message: string) => void;
  /** Keep keys from the board's shortcuts until a field has focus: `holdKeys`, but for tests. */
  holdKeys?: () => () => void;
}

export interface AddingActions {
  /** Bring a screen just added into view, which the board may not have drawn yet: panned as little as it can be. */
  reveal: (frame: FrameModel, alongside?: FrameModel[]) => void;
  addFrame: () => void;
  /** Several screens at once, all brought into view with the rest of the board. */
  addScreens: (screens: NewScreen[]) => void;
  /** Stories as a sheet (storySheet.ts), brought into view with their headings shown. */
  addStories: (screens: StoryScreen[]) => void;
  /** A new empty draft, a screen that isn't in the app yet, at the device of the screen in use. */
  addDraft: () => Promise<void>;
  /** A copy of a screen, note or heading beside it, selected (duplicates.ts). A document's is `duplicateDoc`. */
  duplicate: (item: CanvasItem) => void;
  /** Copy a screen or note to the board's own clipboard (boardClipboard.ts). Nothing else is copied. */
  copy: (item: CanvasItem) => void;
  /**
   * Paste what was copied, selected: at the point of the window `at` when that's over the board and free there, else
   * beside the original. Documents aren't copied, so none is pasted.
   */
  paste: (at?: { x: number; y: number }) => void;
  /** A screen's page at these sizes, in a row beside it and in a size set with it, brought into view. */
  addSizes: (frameId: string, devices: string[]) => void;
  /** Copy a screen as a variant (with its page's edits, see useEdits.fork) and bring it into view. */
  duplicateAsVariant: (frameId: string) => void;
  addNote: () => void;
  /** A new heading in the middle of the view, selected and open for writing. */
  addHeading: () => void;
  /** A new document's file, and its card where a new note would go, selected and open for writing. */
  addDoc: () => Promise<void>;
  /** A copy of a card's document, in a file of its own, on a card beside it. Undo takes the card and leaves the file. */
  duplicateDoc: (id: string) => Promise<void>;
  /** A line the Connector tool just drew: selected, ready to style or delete, with the tool put down. */
  addConnector: (from: ConnectorEnd, to: ConnectorEnd) => void;
}

/** The least zoom a whole board is fitted at when something is added: below it, only what was added is brought into view. */
const READABLE_ZOOM = 0.3;

const frameBox = (f: FrameModel, sizes: BoardApi['sizes']): Box => ({
  x: f.x,
  y: f.y - LABEL_SPACE,
  width: sizeOf(f, sizes).width,
  height: sizeOf(f, sizes).height + LABEL_SPACE,
});

/** What the adding actions share: panning to what was added, and selecting it. */
interface AddingView {
  /** Pan, and zoom out if it has to, so that this is in view: no more than that. */
  bringIntoView: (box: Box) => void;
  /**
   * What was just added, in view. A board small enough that all of it can be seen at a zoom still worth reading is
   * fitted, as it always was (the first screen is centred this way). A larger one isn't zoomed out to its edges for one
   * addition: the addition is brought into view, and no more than that moves.
   */
  showAdded: (frames: FrameModel[], more?: Box[]) => void;
  reveal: (frame: FrameModel, alongside?: FrameModel[]) => void;
  /** The screen a copy was made of, with its label: shown beside the copy. */
  sourceBoxes: (item: CanvasItem) => Box[];
  selectAndReveal: (frame: FrameModel) => void;
}

function addingView(opts: AddingOptions): AddingView {
  const { boards, camera, selection } = opts;
  const { board, sizes } = boards;

  const bringIntoView = (box: Box) => {
    const v = camera.bringingInto(box);
    if (v) camera.animateTo(v);
  };

  const showAdded = (frames: FrameModel[], more: Box[] = []) => {
    if (!board || !frames.length) return;
    // What each takes: the height its page is known to have, not the device's it would be counted at.
    const taken = [...frames.map((f) => placedBox(board, f, sizes)), ...more];
    const whole = fitBoard(
      { ...board, frames: [...board.frames, ...frames] },
      sizes,
      (b) => camera.fitting(b, 1),
      {},
      (box) => boundsWith(box, taken),
    );
    if (whole && (!board.frames.length || whole.z >= READABLE_ZOOM)) camera.animateTo(whole);
    else bringIntoView(unionBoxes([...frames.map((f) => frameBox(f, sizes)), ...taken]));
  };

  const reveal = (frame: FrameModel, alongside: FrameModel[] = []) =>
    showAdded(
      [frame],
      alongside.map((f) => frameBox(f, sizes)),
    );

  const sourceBoxes = (item: CanvasItem): Box[] =>
    (board?.frames ?? []).filter((f) => f.id === item.id).map((f) => frameBox(f, sizes));

  const selectAndReveal = (frame: FrameModel) => {
    selection.selectItem({ kind: 'frame', id: frame.id });
    reveal(frame);
  };

  return { bringIntoView, showAdded, reveal, sourceBoxes, selectAndReveal };
}

/** Copies, pastes and duplicates of what's on the board. */
function copyAdding(opts: AddingOptions, view: AddingView): Pick<AddingActions, 'duplicate' | 'copy' | 'paste'> {
  const { boards, camera, selection } = opts;
  const { board, sizes } = boards;
  const { selectItem } = selection;
  return {
    duplicate: (item) => {
      const copy = boards.addDuplicate(item);
      if (!copy) return;
      selectItem(itemOf(copy));
      // Like anything else added, a copy is brought into view: it may be well away from what is on screen.
      const box = duplicateBox(copy, item, board ?? null, sizes, cardHeights.all());
      if (copy.kind === 'frame') view.showAdded([copy.frame], [box, ...view.sourceBoxes(item)]);
      else view.bringIntoView(box);
    },
    copy: (item) => {
      const clip = board && canCopy(item) ? clipOf(board, item, sizes, cardHeights.all()) : null;
      if (clip) boardClipboard.set(clip);
    },
    paste: (at) => {
      const clip = boardClipboard.get();
      const copy = clip && boards.addPaste(clip, (at && camera.worldAt(at)) || undefined);
      if (!copy) return;
      selectItem(itemOf(copy));
      if (copy.kind === 'frame') view.showAdded([copy.frame], []);
      else if (copy.kind === 'heading') view.bringIntoView(headingBox(copy.heading));
      else view.bringIntoView(noteBox(copy.note, clip.kind === 'note' ? clip.height : NOTE_SIZE.height));
    },
  };
}

/** Notes, documents and lines: the cards and lines that aren't screens. */
function cardAdding(
  opts: AddingOptions,
  view: AddingView,
): Pick<AddingActions, 'addNote' | 'addHeading' | 'addDoc' | 'duplicateDoc' | 'addConnector'> {
  const { boards, camera, selection } = opts;
  const { selectItem } = selection;
  return {
    addNote: () => {
      opts.show('notes');
      const c = camera.worldCenter();
      // Spots in sight first (noteSpot.ts); one that's out of it is brought in, since it takes the typing.
      const note = boards.addNoteNear(
        c.x - NOTE_SIZE.width / 2,
        c.y - NOTE_SIZE.height / 2,
        camera.safeView() ?? undefined,
      );
      if (!note) return;
      selectItem({ kind: 'note', id: note.id });
      opts.setEditingNote(note.id);
      view.bringIntoView(noteBox(note, NOTE_SIZE.height));
    },
    addHeading: () => {
      opts.show('headings');
      const c = camera.worldCenter();
      const heading = boards.addHeadingNear(c.x, c.y);
      if (!heading) return;
      selectItem({ kind: 'heading', id: heading.id });
      opts.setEditingNote(heading.id);
      view.bringIntoView(headingBox(heading));
    },
    addDoc: async () => {
      // Typing a title can start before the server has made the file: until its field has focus, keys aren't shortcuts.
      const release = (opts.holdKeys ?? holdKeys)();
      const info = await opts.docs.create().catch(() => null);
      if (!info) {
        opts.onFailed(DOC_NOT_MADE);
        return release();
      }
      opts.show('docs');
      const c = camera.worldCenter();
      const doc = boards.addDoc(c.x - DOC_WIDTH.default / 2, c.y - DOC_HEIGHT / 2, info.slug);
      if (!doc) return release();
      selectItem({ kind: 'doc', id: doc.id });
      // It may have been moved off the middle to clear what's there.
      view.bringIntoView({ x: doc.x, y: doc.y, width: doc.width, height: DOC_HEIGHT });
      opts.setOpenDoc({ id: doc.id, edit: true, fresh: true });
    },
    duplicateDoc: async (id) => {
      const from = boards.board?.docs?.find((d) => d.id === id);
      if (!from) return;
      const info = await opts.docs.copy(from.slug, !!from.hiddenFromAI).catch(() => null);
      if (!info) return opts.onFailed(DOC_NOT_COPIED);
      const doc = boards.addDocCopy(id, info.slug);
      if (!doc) return opts.onFailed(DOC_COPY_NOT_PLACED);
      selectItem({ kind: 'doc', id: doc.id });
      view.bringIntoView({ ...doc, height: cardHeights.all()[id] ?? DOC_HEIGHT });
    },
    addConnector: (from, to) => {
      const connector = boards.addConnector(from, to);
      if (!connector) return;
      selectItem({ kind: 'connector', id: connector.id });
      opts.setTool('inspect');
    },
  };
}

/** Adding to the board, with what has to follow: selecting what's new, and bringing it into view. */
export function boardAdding(opts: AddingOptions): AddingActions {
  const { boards, edits, sending } = opts;
  const { board, sizes } = boards;
  const { active } = opts.selection;
  const view = addingView(opts);
  const { showAdded, selectAndReveal } = view;

  return {
    reveal: view.reveal,
    addFrame: () => {
      const frame = active && boards.addFrame(active);
      if (frame) selectAndReveal(frame);
    },
    addScreens: (screens) => showAdded(boards.addScreens(screens)),
    addStories: (screens) => {
      const frames = boards.addStories(screens);
      if (frames.length) opts.show('headings');
      showAdded(frames, frames.map(headingRoom));
    },
    addDraft: async () => {
      const res = await fetch('/__canvas/api/drafts', { method: 'POST' });
      if (!res.ok) return;
      const { slug, name } = (await res.json()) as { slug: string; name: string };
      const frame = boards.addScreen(draftPage(slug), active?.device ?? DEFAULT_DEVICE.name, name);
      if (!frame) return;
      selectAndReveal(frame);
      opts.onDraftAdded();
    },
    ...copyAdding(opts, view),
    addSizes: (frameId, devices) => {
      const source = board?.frames.find((f) => f.id === frameId);
      const row = source && boards.addSizes(source, devices);
      // The row, with the screen it is beside.
      if (source && row) showAdded(row.frames, [frameBox(source, sizes)]);
    },
    duplicateAsVariant: (frameId) => {
      const source = board?.frames.find((f) => f.id === frameId);
      const frame = source && boards.addVariant(source);
      if (!source || !frame) return;
      edits.fork(source, frame, sending.inSource);
      selectAndReveal(frame);
    },
    ...cardAdding(opts, view),
  };
}
