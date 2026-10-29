import { useEffect, useRef, useState } from 'react';
import {
  type Board,
  type CanvasItem,
  type FrameModel,
  loadBoard,
  MAX_VARIANT_NAME,
  newId,
  nextVariantName,
  placeFrame,
  type Sticky,
  saveBoard,
  sizeOf,
  tidyUp,
} from './board.ts';
import { type Size, SizeSpring } from './camera.ts';
import { useLatest } from './useLatest.ts';
import { deviceByName } from './viewport.ts';

const SAVE_DELAY = 300;
const TIDY_DURATION = 450;

/**
 * The board (screens and sticky notes) for one target app: loaded from and
 * saved to browser storage, with animated screen resizes.
 */
export function useBoard(target: string | null) {
  const [board, setBoard] = useState<Board | null>(null);
  // Screen sizes mid-animation; a screen without an entry is its device's size.
  const [sizes, setSizes] = useState<Record<string, Size>>({});
  const [tidying, setTidying] = useState(false);
  const springs = useRef(new Map<string, SizeSpring>());

  useEffect(() => {
    if (target) setBoard(loadBoard(target));
  }, [target]);

  useEffect(() => {
    if (!target || !board) return;
    const t = setTimeout(() => saveBoard(target, board), SAVE_DELAY);
    return () => clearTimeout(t);
  }, [target, board]);

  // Flush on reload or close, so a change made just before isn't lost to the debounce.
  const latest = useLatest(board);
  useEffect(() => {
    if (!target) return;
    const flush = () => {
      if (latest.current) saveBoard(target, latest.current);
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [target, latest]);

  useEffect(() => {
    const running = springs.current;
    return () => {
      for (const s of running.values()) s.cancel();
    };
  }, []);

  const updateFrame = (id: string, patch: Partial<FrameModel>) =>
    setBoard((b) => b && { ...b, frames: b.frames.map((f) => (f.id === id ? { ...f, ...patch } : f)) });

  const updateSticky = (id: string, patch: Partial<Sticky>) =>
    setBoard((b) => b && { ...b, stickies: b.stickies.map((s) => (s.id === id ? { ...s, ...patch } : s)) });

  const moveItem = (item: CanvasItem, x: number, y: number) =>
    item.kind === 'frame' ? updateFrame(item.id, { x, y }) : updateSticky(item.id, { x, y });

  /** A new screen to the right of the others, copying `like`'s page and size. */
  const addFrame = (like: FrameModel): FrameModel | null => {
    if (!board) return null;
    const frame = placeFrame(board, like.path, like.device, sizes);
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
      variant: { name: name?.slice(0, MAX_VARIANT_NAME) || nextVariantName(base.frames, source.id), of: source.id },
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

  const addSticky = (x: number, y: number): Sticky | null => {
    if (!board) return null;
    const sticky: Sticky = { id: newId('s'), x, y, text: '', color: 'yellow' };
    setBoard({ ...board, stickies: [...board.stickies, sticky] });
    return sticky;
  };

  /** Remove a screen or note. The last screen stays; returns whether anything was removed. */
  const removeItem = (item: CanvasItem): boolean => {
    if (!board) return false;
    if (item.kind === 'sticky') {
      setBoard({ ...board, stickies: board.stickies.filter((s) => s.id !== item.id) });
      return true;
    }
    if (board.frames.length < 2) return false;
    springs.current.get(item.id)?.cancel();
    springs.current.delete(item.id);
    setBoard({ ...board, frames: board.frames.filter((f) => f.id !== item.id) });
    return true;
  };

  /** Line screens up in a row; the `tidying` flag lets CSS glide them into place. */
  const tidy = () => {
    if (!board) return;
    setTidying(true);
    setBoard({ ...board, frames: tidyUp(board.frames) });
    setTimeout(() => setTidying(false), TIDY_DURATION);
  };

  /** Switch a screen's device, springing its size. Returns the size it's heading to. */
  const resizeFrame = (id: string, deviceName: string): Size | null => {
    const frame = board?.frames.find((f) => f.id === id);
    if (!frame) return null;
    const device = deviceByName(deviceName);
    const to = { width: device.width, height: device.height };
    let spring = springs.current.get(id);
    if (!spring) {
      spring = new SizeSpring((size) => setSizes((s) => ({ ...s, [id]: size })));
      springs.current.set(id, spring);
    }
    spring.animate(sizeOf(frame, sizes), to);
    updateFrame(id, { device: device.name });
    return to;
  };

  return {
    board,
    sizes,
    tidying,
    updateFrame,
    updateSticky,
    moveItem,
    addFrame,
    addVariant,
    renameVariant,
    addSticky,
    removeItem,
    tidy,
    resizeFrame,
  };
}
