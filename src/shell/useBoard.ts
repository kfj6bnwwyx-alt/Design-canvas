import { useCallback, useRef, useState } from 'react';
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
  placeFrame,
  tidyUp,
} from './board.ts';
import { useFrameSizes } from './useFrameSizes.ts';
import { useSavedBoard } from './useSavedBoard.ts';

const TIDY_DURATION = 450;

/** The board (screens, notes and lines) for one target app, and the changes that can be made to it. */
export function useBoard(target: string | null) {
  const [board, setBoard] = useSavedBoard(target);
  const [tidying, setTidying] = useState(false);

  const changeFrame = useCallback(
    (id: string, change: (frame: FrameModel) => FrameModel) =>
      setBoard((b) => b && { ...b, frames: b.frames.map((f) => (f.id === id ? change(f) : f)) }),
    [setBoard],
  );
  const frameSizes = useFrameSizes(target, board?.frames, changeFrame);
  const { sizes } = frameSizes;

  const updateFrame = (id: string, patch: Partial<FrameModel>) => changeFrame(id, (f) => ({ ...f, ...patch }));

  const updateNote = (id: string, patch: Partial<Note>) =>
    setBoard((b) => b && { ...b, notes: b.notes.map((n) => (n.id === id ? { ...n, ...patch } : n)) });

  const updateConnector = (id: string, patch: Partial<Connector>) =>
    setBoard((b) => b && { ...b, connectors: b.connectors.map((c) => (c.id === id ? { ...c, ...patch } : c)) });

  // A connector has no position of its own: its ends move, by their handles or with what they're attached to.
  const moveItem = (item: CanvasItem, x: number, y: number) => {
    if (item.kind === 'frame') updateFrame(item.id, { x, y });
    else if (item.kind === 'note') updateNote(item.id, { x, y });
  };

  /** A new screen to the right of the others, copying `like`'s page and size. */
  const addFrame = (like: FrameModel): FrameModel | null => {
    if (!board) return null;
    const frame = { ...placeFrame(board, like.path, like.device, sizes), ...(like.height && { height: like.height }) };
    setBoard({ ...board, frames: [...board.frames, frame] });
    return frame;
  };

  /** A variant of `source`: same page and device, placed with the other screens, named Variant A, B… */
  // The board as of the last change made here, ahead of React's next render: two variants added in
  // one tick (Claude proposing two options) must each see the other, not overwrite it.
  const current = useRef(board);
  current.current = board;

  const addVariant = (source: FrameModel, name?: string): FrameModel | null => {
    const base = current.current;
    if (!base) return null;
    const frame: FrameModel = {
      ...placeFrame(base, source.path, source.device, sizes),
      ...(source.height && { height: source.height }),
      variant: { name: name?.slice(0, MAX_VARIANT_NAME) || nextVariantName(base.frames, source.id), of: source.id },
    };
    const next = { ...base, frames: [...base.frames, frame] };
    current.current = next;
    setBoard(next);
    return frame;
  };

  /** A screen on any page, to the right of the others. */
  const addScreen = (path: string, device: string, name?: string, optionOf?: string): FrameModel | null => {
    const base = current.current;
    if (!base) return null;
    const frame: FrameModel = {
      ...placeFrame(base, path, device, sizes),
      ...(name && { name }),
      ...(optionOf && { optionOf }),
    };
    const next = { ...base, frames: [...base.frames, frame] };
    current.current = next;
    setBoard(next);
    return frame;
  };

  const renameVariant = (id: string, name: string) =>
    setBoard(
      (b) =>
        b && {
          ...b,
          frames: b.frames.map((f) =>
            f.id === id && f.variant ? { ...f, variant: { ...f.variant, name: name.slice(0, MAX_VARIANT_NAME) } } : f,
          ),
        },
    );

  const addNote = (x: number, y: number): Note | null => {
    if (!board) return null;
    const note: Note = { id: newId('n'), x, y, runs: [] };
    setBoard({ ...board, notes: [...board.notes, note] });
    return note;
  };

  const addConnector = (from: ConnectorEnd, to: ConnectorEnd): Connector | null => {
    if (!board) return null;
    const connector: Connector = { id: newId('c'), from, to, arrow: 'end', dash: false };
    setBoard({ ...board, connectors: [...board.connectors, connector] });
    return connector;
  };

  /**
   * Remove anything on the board, and the lines attached to it. The last
   * screen stays; returns whether anything was removed.
   */
  const removeItem = (item: CanvasItem): boolean => {
    if (!board) return false;
    if (item.kind === 'frame' && board.frames.length < 2) return false;
    if (item.kind === 'frame') frameSizes.forget(item.id);
    const attached = (end: ConnectorEnd) => 'item' in end && end.item === item.id;
    setBoard({
      frames: board.frames.filter((f) => f.id !== item.id),
      notes: board.notes.filter((n) => n.id !== item.id),
      connectors: board.connectors.filter((c) => c.id !== item.id && !attached(c.from) && !attached(c.to)),
    });
    return true;
  };

  /** Take several screens off the board at once, and the lines attached to them. */
  const removeFrames = (ids: string[]) => {
    const base = current.current;
    if (!base) return;
    const gone = new Set(ids);
    for (const id of ids) frameSizes.forget(id);
    const attached = (end: ConnectorEnd) => 'item' in end && gone.has(end.item);
    const next = {
      ...base,
      frames: base.frames.filter((f) => !gone.has(f.id)),
      connectors: base.connectors.filter((c) => !attached(c.from) && !attached(c.to)),
    };
    current.current = next;
    setBoard(next);
  };

  /** Line screens up in a row; the `tidying` flag lets CSS glide them into place. */
  const tidy = () => {
    if (!board) return;
    setTidying(true);
    setBoard({ ...board, frames: tidyUp(board.frames) });
    setTimeout(() => setTidying(false), TIDY_DURATION);
  };

  /** Put the whole board back as it was (undo). */
  const restore = (to: Board) => setBoard(to);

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
