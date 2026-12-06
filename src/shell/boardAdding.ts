import { draftPage } from '../shared/drafts.ts';
import type { NewScreen } from './addPages.ts';
import { type CanvasItem, type ConnectorEnd, DOC_WIDTH, type FrameModel, NOTE_SIZE } from './board.ts';
import { boundsOf } from './boardLayout.ts';
import { itemOf } from './duplicates.ts';
import { holdKeys } from './keyHold.ts';
import type { Layers } from './layers.ts';
import type { Tool } from './Stage.tsx';
import { DOC_HEIGHT } from './shapes.ts';
import type { BoardApi } from './useBoard.ts';
import type { CameraApi } from './useCamera.ts';
import type { DocsApi } from './useDocs.ts';
import type { EditSendingApi } from './useEditSending.ts';
import type { EditsApi } from './useEdits.ts';
import type { SelectionApi } from './useSelection.ts';
import type { OpenDoc } from './useUiState.ts';
import { DEFAULT_DEVICE } from './viewport.ts';

export interface AddingOptions {
  boards: Pick<
    BoardApi,
    | 'addConnector'
    | 'addDoc'
    | 'addDuplicate'
    | 'addFrame'
    | 'addNoteNear'
    | 'addScreen'
    | 'addScreens'
    | 'addSizes'
    | 'addVariant'
    | 'board'
    | 'sizes'
  >;
  docs: Pick<DocsApi, 'create'>;
  camera: Pick<CameraApi, 'animateTo' | 'fitting' | 'worldCenter'>;
  selection: Pick<SelectionApi, 'active' | 'selectItem'>;
  edits: Pick<EditsApi, 'fork'>;
  sending: Pick<EditSendingApi, 'inSource'>;
  show: (layer: keyof Layers) => void;
  setTool: (tool: Tool) => void;
  setEditingNote: (id: string | null) => void;
  setOpenDoc: (open: OpenDoc | null) => void;
  /** A new draft is on the board: say what it should be. */
  onDraftAdded: () => void;
  /** Keep keys from the board's shortcuts until a field has focus: `holdKeys`, but for tests. */
  holdKeys?: () => () => void;
}

export interface AddingActions {
  /** Fit the board with a screen just added, which it may not have drawn yet. */
  reveal: (frame: FrameModel) => void;
  addFrame: () => void;
  /** Several screens at once, all brought into view with the rest of the board. */
  addScreens: (screens: NewScreen[]) => void;
  /** A new empty draft, a screen that isn't in the app yet, at the device of the screen in use. */
  addDraft: () => Promise<void>;
  /** A copy of a screen or note beside it, selected (duplicates.ts). Documents aren't duplicated. */
  duplicate: (item: CanvasItem) => void;
  /** A screen's page at these sizes, in a row beside it and in a size set with it, brought into view. */
  addSizes: (frameId: string, devices: string[]) => void;
  /** Copy a screen as a variant (with its page's edits, see useEdits.fork) and bring it into view. */
  duplicateAsVariant: (frameId: string) => void;
  addNote: () => void;
  /** A new document's file, and its card where a new note would go, selected and open for writing. */
  addDoc: () => Promise<void>;
  /** A line the Connector tool just drew: selected, ready to style or delete, with the tool put down. */
  addConnector: (from: ConnectorEnd, to: ConnectorEnd) => void;
}

/** Adding to the board, with what has to follow: selecting what's new, and bringing it into view. */
export function boardAdding(opts: AddingOptions): AddingActions {
  const { boards, camera, selection, edits, sending } = opts;
  const { board, sizes } = boards;
  const { active, selectItem } = selection;

  const reveal = (frame: FrameModel) => {
    if (!board) return;
    const v = camera.fitting(boundsOf({ ...board, frames: [...board.frames, frame] }, sizes), 1);
    if (v) camera.animateTo(v);
  };

  const selectAndReveal = (frame: FrameModel) => {
    selectItem({ kind: 'frame', id: frame.id });
    reveal(frame);
  };

  return {
    reveal,
    addFrame: () => {
      const frame = active && boards.addFrame(active);
      if (frame) selectAndReveal(frame);
    },
    addScreens: (screens) => {
      const frames = boards.addScreens(screens);
      if (!board || !frames.length) return;
      const v = camera.fitting(boundsOf({ ...board, frames: [...board.frames, ...frames] }, sizes), 1);
      if (v) camera.animateTo(v);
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
    duplicate: (item) => {
      const copy = boards.addDuplicate(item);
      if (copy) selectItem(itemOf(copy));
    },
    addSizes: (frameId, devices) => {
      const source = board?.frames.find((f) => f.id === frameId);
      const row = source && boards.addSizes(source, devices);
      if (!board || !row?.frames.length) return;
      const v = camera.fitting(boundsOf({ ...board, frames: [...board.frames, ...row.frames] }, sizes), 1);
      if (v) camera.animateTo(v);
    },
    duplicateAsVariant: (frameId) => {
      const source = board?.frames.find((f) => f.id === frameId);
      const frame = source && boards.addVariant(source);
      if (!source || !frame) return;
      edits.fork(source, frame, sending.inSource);
      selectAndReveal(frame);
    },
    addNote: () => {
      opts.show('notes');
      const c = camera.worldCenter();
      const note = boards.addNoteNear(c.x - NOTE_SIZE.width / 2, c.y - NOTE_SIZE.height / 2);
      if (!note) return;
      selectItem({ kind: 'note', id: note.id });
      opts.setEditingNote(note.id);
    },
    addDoc: async () => {
      // Typing a title can start before the server has made the file: until its field has focus, keys aren't shortcuts.
      const release = (opts.holdKeys ?? holdKeys)();
      const info = await opts.docs.create().catch(() => null);
      if (!info) return release();
      opts.show('docs');
      const c = camera.worldCenter();
      const doc = boards.addDoc(c.x - DOC_WIDTH.default / 2, c.y - DOC_HEIGHT / 2, info.slug);
      if (!doc) return release();
      selectItem({ kind: 'doc', id: doc.id });
      opts.setOpenDoc({ id: doc.id, edit: true, fresh: true });
    },
    addConnector: (from, to) => {
      const connector = boards.addConnector(from, to);
      if (!connector) return;
      selectItem({ kind: 'connector', id: connector.id });
      opts.setTool('inspect');
    },
  };
}
