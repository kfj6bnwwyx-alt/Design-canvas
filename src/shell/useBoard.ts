import { useEffect, useMemo, useRef, useState } from 'react';
import {
  type Board,
  boardText,
  type CanvasItem,
  type Connector,
  type ConnectorEnd,
  clampFrameHeight,
  type FrameModel,
  holdBoard,
  MAX_VARIANT_NAME,
  type Note,
  newId,
  nextVariantName,
  openBoard,
  placeFrame,
  releaseHeldBoard,
  sendBoard,
  sizeOf,
  tidyUp,
} from './board.ts';
import { type Size, SizeSpring } from './camera.ts';
import { type Fits, type HeightSource, loadFits, nextFit, type Reading, saveFits, withFits } from './fit.ts';
import { useLatest } from './useLatest.ts';
import { deviceByName } from './viewport.ts';

const SAVE_DELAY = 300;
const TIDY_DURATION = 450;

/**
 * The board (screens, notes and lines) for one target app: loaded from and
 * saved to `.canvas/board.json` in the project, with animated screen resizes.
 */
export function useBoard(target: string | null) {
  const [board, setBoard] = useState<Board | null>(null);
  // Screen sizes mid-animation; a screen without an entry is its device's size.
  const [springSizes, setSizes] = useState<Record<string, Size>>({});
  // How tall each page was measured: a screen with no height of its own follows its page.
  const [fits, setFits] = useState<Fits>({});
  const readings = useRef(new Map<string, Reading>());
  const sizes = useMemo(() => withFits(board?.frames ?? [], springSizes, fits), [board?.frames, springSizes, fits]);
  const [tidying, setTidying] = useState(false);
  const springs = useRef(new Map<string, SizeSpring>());

  // What the project's .canvas/board.json holds, as far as we know: unchanged boards aren't written,
  // so opening the canvas alone leaves no .canvas/ in the project.
  const savedText = useRef<string | null>(null);
  const sending = useRef<Promise<void>>(Promise.resolve());
  // The server's stamp on the project's board, which a held change is on top of.
  const base = useRef<number | null>(null);
  const latest = useLatest(board);

  useEffect(() => {
    if (!target) return;
    let current = true;
    openBoard(target).then(({ board: opened, held, base: stamp }) => {
      if (!current) return;
      base.current = stamp;
      savedText.current = held ? null : boardText(opened);
      setFits(loadFits(target));
      setBoard(opened);
    });
    return () => {
      current = false;
    };
  }, [target]);

  useEffect(() => {
    if (!target || !board) return;
    const text = boardText(board);
    if (text === savedText.current) return;
    const t = setTimeout(() => {
      // One at a time, in order, so an older board can't land after a newer one.
      sending.current = sending.current.then(async () => {
        const stamp = await sendBoard(target, board, base.current);
        if (stamp === null) return;
        base.current = stamp;
        savedText.current = text;
        if (latest.current && boardText(latest.current) === text) releaseHeldBoard(target);
      });
    }, SAVE_DELAY);
    return () => clearTimeout(t);
  }, [target, board, latest]);

  // On reload or close, browser storage holds a change not sent yet, and the next load sends it:
  // a request might not finish as the page goes, and could lose a race with the reload's own read.
  useEffect(() => {
    if (!target) return;
    const flush = () => {
      if (latest.current && boardText(latest.current) !== savedText.current)
        holdBoard(target, latest.current, base.current);
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [target, latest]);

  const opened = !!board;
  useEffect(() => {
    if (target && opened) saveFits(target, fits);
  }, [target, opened, fits]);

  useEffect(() => {
    const running = springs.current;
    return () => {
      for (const s of running.values()) s.cancel();
    };
  }, []);

  const updateFrame = (id: string, patch: Partial<FrameModel>) =>
    setBoard((b) => b && { ...b, frames: b.frames.map((f) => (f.id === id ? { ...f, ...patch } : f)) });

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
  const addScreen = (path: string, device: string, name?: string): FrameModel | null => {
    const base = current.current;
    if (!base) return null;
    const frame: FrameModel = { ...placeFrame(base, path, device, sizes), ...(name && { name }) };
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
    if (item.kind === 'frame') {
      springs.current.get(item.id)?.cancel();
      springs.current.delete(item.id);
      readings.current.delete(item.id);
      setFits(({ [item.id]: _gone, ...rest }) => rest);
    }
    const attached = (end: ConnectorEnd) => 'item' in end && end.item === item.id;
    setBoard({
      frames: board.frames.filter((f) => f.id !== item.id),
      notes: board.notes.filter((n) => n.id !== item.id),
      connectors: board.connectors.filter((c) => c.id !== item.id && !attached(c.from) && !attached(c.to)),
    });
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
    // The device sets the width; a height someone set stays, and so does a fitted one until the page reflows.
    const to = { width: device.width, height: frame.height ?? sizes[id]?.height ?? device.height };
    readings.current.delete(id);
    let spring = springs.current.get(id);
    if (!spring) {
      spring = new SizeSpring((size) => setSizes((s) => ({ ...s, [id]: size })));
      springs.current.set(id, spring);
    }
    spring.animate(sizeOf(frame, sizes), to);
    updateFrame(id, { device: device.name });
    return to;
  };

  const dropSpring = (id: string) => {
    springs.current.get(id)?.cancel();
    springs.current.delete(id);
    setSizes(({ [id]: _gone, ...rest }) => rest);
  };

  /** Give a screen a height of its own, which it keeps whatever its page does. */
  const setFrameHeight = (id: string, height: number) => {
    dropSpring(id);
    updateFrame(id, { height: clampFrameHeight(height) });
  };

  /** Go back to following the page: from the device's height, so a page sized to its window measures true. */
  const fitToPage = (id: string) => {
    dropSpring(id);
    readings.current.delete(id);
    setFits(({ [id]: _gone, ...rest }) => rest);
    setBoard((b) => {
      if (!b) return b;
      const frames = b.frames.map((f) => {
        if (f.id !== id) return f;
        const { height: _old, ...rest } = f;
        return rest;
      });
      return { ...b, frames };
    });
  };

  /** What a screen's page measured; a screen with a height of its own ignores it. */
  const pageMeasured = (id: string, reading: Reading) => {
    const frame = current.current?.frames.find((f) => f.id === id);
    if (!frame || frame.height !== undefined) return;
    const last = readings.current.get(id);
    readings.current.set(id, reading);
    setFits((all) => {
      const fit = nextFit(frame.path, all[id], last, reading);
      return fit ? { ...all, [id]: fit } : all;
    });
  };

  /** A new page load: its first measurement has nothing to be compared with. */
  const pageLoaded = (id: string) => readings.current.delete(id);

  /** Where a screen's height comes from. */
  const heightSource = (frame: FrameModel): HeightSource => {
    if (frame.height !== undefined) return 'set';
    return fits[frame.id]?.height === null ? 'window' : 'page';
  };

  return {
    board,
    sizes,
    setFrameHeight,
    fitToPage,
    pageMeasured,
    pageLoaded,
    heightSource,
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
    tidy,
    resizeFrame,
  };
}
