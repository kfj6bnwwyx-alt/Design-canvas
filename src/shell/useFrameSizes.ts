import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { clampFrameHeight, type FrameModel, sizeOf } from './board.ts';
import { type Size, SizeSpring } from './camera.ts';
import {
  type Fit,
  type Fits,
  followFit,
  type HeightSource,
  layeredScreens,
  loadFits,
  nextFit,
  type Reading,
  type Seen,
  saveFits,
  seeing,
  withFits,
} from './fit.ts';
import { snapshotStore } from './snapshotStore.ts';
import { useLatest } from './useLatest.ts';
import { deviceByName } from './viewport.ts';
import { WindowTrials } from './windowTrials.ts';

/** How big each screen is drawn, and what changes it. */
export interface FrameSizesApi {
  /** Sizes that differ from what the device and a set height say: mid-animation, or fitted to the page. */
  sizes: Record<string, Size>;
  /**
   * The same by the pages' own measured heights, whatever is open over them: what layouts of screens go by. A dialog
   * open over a page shows the screen taller (`sizes`), which is no change in the page and moves nothing.
   */
  pageSizes: Record<string, Size>;
  /** The screens showing the height of a dialog open in them: drawn over the screens around them (`.is-layered`). */
  layered: Record<string, boolean>;
  /** Switch a screen's device, springing its size. Returns the size it's heading to. */
  resizeFrame: (id: string, deviceName: string) => Size | null;
  /** Give a screen a height of its own, which it keeps whatever its page does. */
  setFrameHeight: (id: string, height: number) => void;
  /** Go back to following the page. */
  fitToPage: (id: string) => void;
  /** What a screen's page measured; a screen with a height of its own ignores it. */
  pageMeasured: (id: string, reading: Reading) => void;
  /** A new page load: its first measurement has nothing to be compared with. */
  pageLoaded: (id: string) => void;
  heightSource: (frame: FrameModel) => HeightSource;
  /** How long the page is when it's more than the screen follows. */
  fullHeight: (frame: FrameModel) => number | undefined;
  /** A screen left the board. */
  forget: (id: string) => void;
}

/**
 * How big each screen is drawn: animated resizes, a height someone set, or its page's measured height.
 * `changeFrame` applies a change to one screen on the board.
 */
export function useFrameSizes(
  target: string | null,
  frames: FrameModel[] | undefined,
  changeFrame: (id: string, change: (frame: FrameModel) => FrameModel) => void,
): FrameSizesApi {
  // Screen sizes mid-animation; a screen without an entry is its device's size.
  const [springSizes, setSizes] = useState<Record<string, Size>>({});
  // How tall each page was measured: a screen with no height of its own follows its page.
  const [fits, setFits] = useState<Fits>({});
  // Which pages have a dialog open over them: the screen shows the device's height meanwhile (fit.ts), and it's no
  // measurement of the page, so it isn't kept.
  const [layers, setLayers] = useState<Record<string, boolean>>({});
  const readings = useRef(new Map<string, Seen>());
  const trials = useRef(new WindowTrials());
  const latestFits = useLatest(fits);
  const springs = useRef(new Map<string, SizeSpring>());
  const latest = useLatest(frames);
  // A screen showing its last-seen snapshot shows its page's own height: whatever was open in the page under it isn't seen.
  const covered = useSyncExternalStore(snapshotStore.subscribe, () => snapshotStore.shownKey);
  const shownLayers = useMemo(() => {
    const over = new Set(covered ? covered.split('\n') : []);
    return Object.fromEntries(Object.entries(layers).filter(([id]) => !over.has(id)));
  }, [layers, covered]);
  const sizes = useMemo(
    () => withFits(frames ?? [], springSizes, fits, shownLayers),
    [frames, springSizes, fits, shownLayers],
  );
  const pageSizes = useMemo(() => withFits(frames ?? [], springSizes, fits), [frames, springSizes, fits]);

  const layered = useMemo(() => layeredScreens(frames ?? [], fits, shownLayers), [frames, fits, shownLayers]);

  useEffect(() => {
    if (target) setFits(loadFits(target));
  }, [target]);

  const opened = !!frames;
  useEffect(() => {
    if (target && opened) saveFits(target, fits);
  }, [target, opened, fits]);

  useEffect(() => {
    const running = springs.current;
    const on = trials.current;
    return () => {
      on.stop();
      for (const s of running.values()) s.cancel();
    };
  }, []);

  const dropSpring = (id: string) => {
    springs.current.get(id)?.cancel();
    springs.current.delete(id);
    setSizes(({ [id]: _gone, ...rest }) => rest);
  };

  const dropFit = (id: string) => {
    readings.current.delete(id);
    trials.current.forget(id);
    setFits(({ [id]: _gone, ...rest }) => rest);
  };

  /** Switch a screen's device, springing its size. Returns the size it's heading to. */
  const resizeFrame = (id: string, deviceName: string): Size | null => {
    const frame = frames?.find((f) => f.id === id);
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
    changeFrame(id, (f) => ({ ...f, device: device.name }));
    return to;
  };

  /** Give a screen a height of its own, which it keeps whatever its page does. */
  const setFrameHeight = (id: string, height: number) => {
    dropSpring(id);
    changeFrame(id, (f) => ({ ...f, height: clampFrameHeight(height) }));
  };

  /** Go back to following the page: from the device's height, so a page sized to its window measures true. */
  const fitToPage = (id: string) => {
    dropSpring(id);
    dropFit(id);
    changeFrame(id, ({ height: _old, ...rest }) => rest);
  };

  /** The page isn't known to be tied to its window (it failed a trial, or nothing answered one in time): it is followed. */
  const followAgain = (id: string, path: string) => {
    trials.current.end(id);
    const seen = readings.current.get(id);
    if (!seen) return;
    setFits((all) => {
      const fit = followFit(path, undefined, seen.last);
      return fit ? { ...all, [id]: fit } : all;
    });
  };

  /** A page taken to follow its window, from the reading that said so; tried by sending its screen to the device's height. */
  const takeForTied = (id: string, path: string, seen: Seen, before: Fit | undefined) => {
    const standing = trials.current.standingOf(id, path);
    if (standing === 'failed') {
      const follow = followFit(path, before, seen.last);
      if (follow) setFits((all) => ({ ...all, [id]: follow }));
      return;
    }
    if (standing !== 'confirmed')
      trials.current.start(id, { from: seen.last, ratio: seen.ratio }, () => followAgain(id, path));
    setFits((all) => ({ ...all, [id]: { path, height: null } }));
  };

  /**
   * A page kept as tied to its window from an earlier visit, shown a new window size: it must answer by moving, or it
   * is followed. One that has shown it follows (a trial of this visit) is never asked again.
   */
  const watchKept = (id: string, path: string, seen: Seen) => {
    if (!seen.moved || !seen.anchor || trials.current.isOn(id) || trials.current.standingOf(id, path)) return;
    trials.current.start(id, { from: seen.anchor }, () => followAgain(id, path));
    if (trials.current.hear(id, path, seen.last) === 'refuted') followAgain(id, path);
  };

  /** What a screen's page measured; a screen with a height of its own ignores it. */
  const pageMeasured = (id: string, reading: Reading) => {
    const frame = latest.current?.find((f) => f.id === id);
    if (!frame || frame.height !== undefined) return;
    const seen = seeing(readings.current.get(id), reading);
    readings.current.set(id, seen);
    const layer = !!reading.layer;
    setLayers((all) => (!!all[id] === layer ? all : { ...all, [id]: layer }));
    const answer = trials.current.hear(id, frame.path, reading);
    if (answer === 'refuted') return followAgain(id, frame.path);
    const before = latestFits.current[id];
    if (before?.height === null && before.path === frame.path) return watchKept(id, frame.path, seen);
    const fit = nextFit(frame.path, before, seen);
    if (fit?.height === null) takeForTied(id, frame.path, seen, before);
    else if (fit) setFits((all) => ({ ...all, [id]: fit }));
  };

  /** A new page load: its first measurement has nothing to be compared with. */
  const pageLoaded = (id: string) => {
    readings.current.delete(id);
    trials.current.end(id);
    // Nothing is open in a page that has only just loaded.
    setLayers((all) => (all[id] ? { ...all, [id]: false } : all));
  };

  /** Where a screen's height comes from. */
  const heightSource = (frame: FrameModel): HeightSource => {
    if (frame.height !== undefined) return 'set';
    return fits[frame.id]?.height === null ? 'window' : 'page';
  };

  /** How long the page is when it's more than the screen follows. */
  const fullHeight = (frame: FrameModel) => (frame.height === undefined ? fits[frame.id]?.full : undefined);

  /** A screen left the board. */
  const forget = (id: string) => {
    springs.current.get(id)?.cancel();
    springs.current.delete(id);
    dropFit(id);
    setLayers(({ [id]: _gone, ...rest }) => rest);
  };

  return {
    sizes,
    pageSizes,
    layered,
    resizeFrame,
    setFrameHeight,
    fitToPage,
    pageMeasured,
    pageLoaded,
    heightSource,
    fullHeight,
    forget,
  };
}
