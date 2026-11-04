import { draftPage } from '../shared/drafts.ts';
import { type ConnectorEnd, type FrameModel, NOTE_SIZE } from './board.ts';
import { boundsOf, planSwap } from './boardLayout.ts';
import type { Inspectors } from './bridge.ts';
import { type FrameOrigins, frameUrl } from './frameOrigins.ts';
import type { Layers } from './layers.ts';
import type { Tool } from './Stage.tsx';
import type { useBoard } from './useBoard.ts';
import type { useCamera } from './useCamera.ts';
import type { useEditSending } from './useEditSending.ts';
import type { useEdits } from './useEdits.ts';
import type { useSelection } from './useSelection.ts';
import { DEFAULT_DEVICE, deviceByName, LABEL_SPACE } from './viewport.ts';

interface Options {
  boards: Pick<
    ReturnType<typeof useBoard>,
    | 'addConnector'
    | 'addFrame'
    | 'addNote'
    | 'addScreen'
    | 'addVariant'
    | 'board'
    | 'fitToPage'
    | 'removeFrames'
    | 'removeItem'
    | 'renameVariant'
    | 'resizeFrame'
    | 'sizes'
    | 'updateFrame'
  >;
  camera: Pick<ReturnType<typeof useCamera>, 'animateTo' | 'fitting' | 'worldCenter'>;
  selection: Pick<
    ReturnType<typeof useSelection>,
    'active' | 'activeId' | 'canvasSel' | 'selectItem' | 'selection' | 'setActiveId' | 'setSelection'
  >;
  edits: Pick<ReturnType<typeof useEdits>, 'fork'>;
  sending: Pick<ReturnType<typeof useEditSending>, 'discardVariant' | 'inSource'>;
  inspectors: Inspectors;
  origins: FrameOrigins | null;
  show: (layer: keyof Layers) => void;
  setTool: (tool: Tool) => void;
  setEditingNote: (id: string | null) => void;
  pageLeaving: (frameId: string) => void;
  /** A new draft is on the board: say what it should be. */
  onDraftAdded: () => void;
}

/** Adding to and changing the board, with what has to follow: selecting what's new, and bringing it into view. */
export function useBoardActions(opts: Options) {
  const { boards, camera, selection, edits, sending, inspectors } = opts;
  const { board, sizes } = boards;
  const { active, canvasSel, selectItem } = selection;

  /** Fit the board with a screen just added, which it may not have drawn yet. */
  const reveal = (frame: FrameModel) => {
    if (!board) return;
    const v = camera.fitting(boundsOf({ ...board, frames: [...board.frames, frame] }, sizes), 1);
    if (v) camera.animateTo(v);
  };

  const addFrame = () => {
    if (!active) return;
    const frame = boards.addFrame(active);
    if (!frame) return;
    selectItem({ kind: 'frame', id: frame.id });
    reveal(frame);
  };

  /** A new empty draft, a screen that isn't in the app yet, at the device of the screen in use. */
  const addDraft = async () => {
    const res = await fetch('/__canvas/api/drafts', { method: 'POST' });
    if (!res.ok) return;
    const { slug, name } = (await res.json()) as { slug: string; name: string };
    const frame = boards.addScreen(draftPage(slug), active?.device ?? DEFAULT_DEVICE.name, name);
    if (!frame) return;
    selectItem({ kind: 'frame', id: frame.id });
    reveal(frame);
    opts.onDraftAdded();
  };

  /** Copy a screen as a variant (with its page's edits, see useEdits.fork) and bring it into view. */
  const duplicateAsVariant = (frameId: string) => {
    const source = board?.frames.find((f) => f.id === frameId);
    if (!source) return;
    const frame = boards.addVariant(source);
    if (!frame) return;
    edits.fork(source, frame, sending.inSource);
    selectItem({ kind: 'frame', id: frame.id });
    reveal(frame);
  };

  const addNote = () => {
    opts.show('notes');
    const c = camera.worldCenter();
    const note = boards.addNote(c.x - NOTE_SIZE.width / 2, c.y - NOTE_SIZE.height / 2);
    if (!note) return;
    selectItem({ kind: 'note', id: note.id });
    opts.setEditingNote(note.id);
  };

  /** A line the Connector tool just drew: selected, ready to style or delete, with the tool put down. */
  const addConnector = (from: ConnectorEnd, to: ConnectorEnd) => {
    const connector = boards.addConnector(from, to);
    if (!connector) return;
    selectItem({ kind: 'connector', id: connector.id });
    opts.setTool('inspect');
  };

  const deleteSelected = () => {
    const frame = canvasSel?.kind === 'frame' ? board?.frames.find((f) => f.id === canvasSel.id) : undefined;
    if (!canvasSel || !boards.removeItem(canvasSel)) return;
    if (frame?.variant) sending.discardVariant(frame);
    // Edits made in a deleted screen stay in the list; their elements just aren't on screen.
    if (canvasSel.kind === 'frame' && canvasSel.id === selection.activeId) selection.setActiveId('');
    selection.setSelection(null);
  };

  /** A variant's name is its variant's; any other screen's is its own. */
  const renameFrame = (frameId: string, name: string) => {
    if (board?.frames.find((f) => f.id === frameId)?.variant) boards.renameVariant(frameId, name);
    else boards.updateFrame(frameId, { name });
  };

  const fitFrame = (frameId: string) => {
    boards.fitToPage(frameId);
    inspectors.send(frameId, { type: 'fit-height' });
  };

  const resizeFrame = (frameId: string, device: string) => {
    const frame = board?.frames.find((f) => f.id === frameId);
    const to = boards.resizeFrame(frameId, device);
    inspectors.send(frameId, { type: 'pin-window', height: deviceByName(device).height });
    // With one screen the camera follows it; with several it stays put, as in Figma.
    if (!frame || !to || board?.frames.length !== 1) return;
    const v = camera.fitting(
      { x: frame.x, y: frame.y - LABEL_SPACE, width: to.width, height: to.height + LABEL_SPACE },
      1,
    );
    if (v) camera.animateTo(v);
  };

  const navigate = (frameId: string, to: string) => {
    const path = to.startsWith('/') ? to : `/${to}`;
    opts.pageLeaving(frameId);
    boards.updateFrame(frameId, { path });
    // Allowed across origins: the shell can send its frame elsewhere, though it can't read the frame.
    if (opts.origins) inspectors.iframe(frameId)?.contentWindow?.location.replace(frameUrl(opts.origins, path));
  };

  /** Screens showing one page go to another: a draft became a real page. */
  const swapPage = (from: string, to: string) => {
    const { move, drop } = planSwap(board?.frames ?? [], from, to);
    for (const frame of move) navigate(frame.id, to);
    if (!drop.length) return;
    const { selection: selected } = selection;
    const id = selected?.kind === 'frame' ? selected.id : selected?.kind === 'element' ? selected.frameId : null;
    const stays = drop.find((d) => d.frame.id === id)?.stays;
    if (stays) selectItem({ kind: 'frame', id: stays.id });
    boards.removeFrames(drop.map((d) => d.frame.id));
  };

  /** Show a page's file again in the screens on it, except one that already shows the change. */
  const reloadPage = (page: string, except?: string) => {
    for (const frame of board?.frames ?? []) if (frame.path === page && frame.id !== except) navigate(frame.id, page);
  };

  return {
    swapPage,
    reloadPage,
    reveal,
    addFrame,
    addDraft,
    duplicateAsVariant,
    addNote,
    addConnector,
    deleteSelected,
    renameFrame,
    fitFrame,
    resizeFrame,
    navigate,
  };
}
