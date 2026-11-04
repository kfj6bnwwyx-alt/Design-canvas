import { useCallback, useState } from 'react';
import {
  type Board,
  type CanvasItem,
  type Connector,
  type ConnectorEnd,
  type FrameModel,
  MAX_VARIANT_NAME,
  type Note,
  newId,
  nextVariantName,
} from './board.ts';
import { placeFrame, tidyUp } from './boardLayout.ts';
import { useChanges } from './useChanges.ts';
import { useFrameSizes } from './useFrameSizes.ts';
import { useSavedBoard } from './useSavedBoard.ts';

const TIDY_DURATION = 450;

/** The board (screens, notes and lines) for one target app, and the changes that can be made to it. */
export function useBoard(target: string | null) {
  const [board, setBoard] = useSavedBoard(target);
  const [tidying, setTidying] = useState(false);
  const { latest, change } = useChanges(board, setBoard);
  /** Every change goes through here, building on the last, even one made in the same tick. */
  const changeBoard = useCallback((edit: (b: Board) => Board) => change((b) => b && edit(b)), [change]);

  const changeFrame = useCallback(
    (id: string, edit: (frame: FrameModel) => FrameModel) =>
      changeBoard((b) => ({ ...b, frames: b.frames.map((f) => (f.id === id ? edit(f) : f)) })),
    [changeBoard],
  );
  const frameSizes = useFrameSizes(target, board?.frames, changeFrame);
  const { sizes } = frameSizes;

  const updateFrame = (id: string, patch: Partial<FrameModel>) => changeFrame(id, (f) => ({ ...f, ...patch }));

  const updateNote = (id: string, patch: Partial<Note>) =>
    changeBoard((b) => ({ ...b, notes: b.notes.map((n) => (n.id === id ? { ...n, ...patch } : n)) }));

  const updateConnector = (id: string, patch: Partial<Connector>) =>
    changeBoard((b) => ({ ...b, connectors: b.connectors.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));

  // A connector has no position of its own: its ends move, by their handles or with what they're attached to.
  const moveItem = (item: CanvasItem, x: number, y: number) => {
    if (item.kind === 'frame') updateFrame(item.id, { x, y });
    else if (item.kind === 'note') updateNote(item.id, { x, y });
  };

  /** Put a screen on the board, made from the board as it stands. */
  const placed = (make: (b: Board) => FrameModel): FrameModel | null => {
    const base = latest.current;
    if (!base) return null;
    const frame = make(base);
    changeBoard((b) => ({ ...b, frames: [...b.frames, frame] }));
    return frame;
  };

  /** A new screen to the right of the others, copying `like`'s page and size. */
  const addFrame = (like: FrameModel) =>
    placed((b) => ({ ...placeFrame(b, like.path, like.device, sizes), ...(like.height && { height: like.height }) }));

  /** A variant of `source`: same page and device, placed with the other screens, named Variant A, B… */
  const addVariant = (source: FrameModel, name?: string) =>
    placed((b) => ({
      ...placeFrame(b, source.path, source.device, sizes),
      ...(source.height && { height: source.height }),
      variant: { name: name?.slice(0, MAX_VARIANT_NAME) || nextVariantName(b.frames, source.id), of: source.id },
    }));

  /** A screen on any page, to the right of the others. */
  const addScreen = (path: string, device: string, name?: string, optionOf?: string) =>
    placed((b) => ({
      ...placeFrame(b, path, device, sizes),
      ...(name && { name }),
      ...(optionOf && { optionOf }),
    }));

  const renameVariant = (id: string, name: string) =>
    changeFrame(id, (f) =>
      f.variant ? { ...f, variant: { ...f.variant, name: name.slice(0, MAX_VARIANT_NAME) } } : f,
    );

  const addNote = (x: number, y: number): Note | null => {
    if (!latest.current) return null;
    const note: Note = { id: newId('n'), x, y, runs: [] };
    changeBoard((b) => ({ ...b, notes: [...b.notes, note] }));
    return note;
  };

  const addConnector = (from: ConnectorEnd, to: ConnectorEnd): Connector | null => {
    if (!latest.current) return null;
    const connector: Connector = { id: newId('c'), from, to, arrow: 'end', dash: false };
    changeBoard((b) => ({ ...b, connectors: [...b.connectors, connector] }));
    return connector;
  };

  /**
   * Remove anything on the board, and the lines attached to it. The last
   * screen stays; returns whether anything was removed.
   */
  const removeItem = (item: CanvasItem): boolean => {
    const base = latest.current;
    if (!base) return false;
    if (item.kind === 'frame' && base.frames.length < 2) return false;
    if (item.kind === 'frame') frameSizes.forget(item.id);
    const attached = (end: ConnectorEnd) => 'item' in end && end.item === item.id;
    changeBoard((b) => ({
      ...b,
      frames: b.frames.filter((f) => f.id !== item.id),
      notes: b.notes.filter((n) => n.id !== item.id),
      connectors: b.connectors.filter((c) => c.id !== item.id && !attached(c.from) && !attached(c.to)),
    }));
    return true;
  };

  /** Take several screens off the board at once, and the lines attached to them. */
  const removeFrames = (ids: string[]) => {
    const gone = new Set(ids);
    for (const id of ids) frameSizes.forget(id);
    const attached = (end: ConnectorEnd) => 'item' in end && gone.has(end.item);
    changeBoard((b) => ({
      ...b,
      frames: b.frames.filter((f) => !gone.has(f.id)),
      connectors: b.connectors.filter((c) => !attached(c.from) && !attached(c.to)),
    }));
  };

  /** Line screens up in a row; the `tidying` flag lets CSS glide them into place. */
  const tidy = () => {
    setTidying(true);
    changeBoard((b) => ({ ...b, frames: tidyUp(b.frames) }));
    setTimeout(() => setTidying(false), TIDY_DURATION);
  };

  /** Put the whole board back as it was (undo). */
  const restore = (to: Board) => change(() => to);

  return {
    board,
    restore,
    ...frameSizes,
    tidying,
    updateFrame,
    updateNote,
    updateConnector,
    moveItem,
    addFrame,
    addVariant,
    addScreen,
    renameVariant,
    addNote,
    addConnector,
    removeItem,
    removeFrames,
    tidy,
  };
}
