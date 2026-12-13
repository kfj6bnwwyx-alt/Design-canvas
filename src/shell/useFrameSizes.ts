import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { clampFrameHeight, type FrameModel, sizeOf } from './board.ts';
import { type Size, SizeSpring } from './camera.ts';
import {
  type Fits,
  followFit,
  type HeightSource,
  layeredScreens,
  loadFits,
  type Reading,
  saveFits,
  withFits,
} from './fit.ts';
import { heldScreens } from './heldScreens.ts';
import { nudges } from './nudges.ts';
import { screenKeys, screenPresses } from './screenFocus.ts';
import { screenUse } from './screenUse.ts';
import { type Action, type Context, NUDGE, ScreenWatch } from './screenWatch.ts';
import { snapshotStore } from './snapshotStore.ts';
import { outdatedSprings } from './springDevices.ts';
import { useLatest } from './useLatest.ts';
import { useSavedFits } from './useSavedFits.ts';
import { deviceByName } from './viewport.ts';

/** When someone last pressed in a screen, by the clock `Date.now` gives; undefined if they never have. */
function inputAt(frameId: string): number | undefined {
  const press = screenPresses.last;
  const pressed = press?.frameId === frameId ? press.at : undefined;
  const at = Math.max(pressed ?? Number.NEGATIVE_INFINITY, screenKeys.last(frameId) ?? Number.NEGATIVE_INFINITY);
  return Number.isFinite(at) ? Date.now() - (performance.now() - at) : undefined;
}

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
  // What each screen's page has done when its window changed (screenWatch.ts), and the timer that ends a question it
  // hasn't answered.
  const watches = useRef(new Map<string, { watch: ScreenWatch; timer?: ReturnType<typeof setTimeout> }>());
  const latestFits = useLatest(fits);
  const springs = useRef(new Map<string, SizeSpring>());
  // The device each screen's animated size was started for: one for another device is dropped (springDevices.ts).
  const heading = useRef(new Map<string, string>());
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
  useSavedFits(
    target,
    useMemo(() => frames?.map((f) => f.id), [frames]),
    fits,
    setFits,
  );

  const latestPageSizes = useLatest(pageSizes);
  const latestLayers = useLatest(shownLayers);

  useEffect(() => {
    const running = springs.current;
    const on = watches.current;
    return () => {
      for (const [id, w] of on) {
        clearTimeout(w.timer);
        nudges.set(id, 0);
      }
      on.clear();
      for (const s of running.values()) s.cancel();
    };
  }, []);

  const dropSpring = (id: string) => {
    springs.current.get(id)?.cancel();
    springs.current.delete(id);
    heading.current.delete(id);
    setSizes(({ [id]: _gone, ...rest }) => rest);
  };

  /** What a screen's page has shown is no more: its window goes back to its screen's. */
  const dropWatch = (id: string) => {
    const w = watches.current.get(id);
    if (!w) return;
    clearTimeout(w.timer);
    watches.current.delete(id);
    nudges.set(id, 0);
  };

  const dropFit = (id: string) => {
    dropWatch(id);
    setFits(({ [id]: _gone, ...rest }) => rest);
  };

  /** Switch a screen's device, springing its size. Returns the size it's heading to. */
  const resizeFrame = (id: string, deviceName: string): Size | null => {
    const frame = frames?.find((f) => f.id === id);
    if (!frame) return null;
    const device = deviceByName(deviceName);
    // The device sets the width; a height someone set stays, and so does a fitted one until the page reflows.
    const to = { width: device.width, height: frame.height ?? sizes[id]?.height ?? device.height };
    resetWatch(id);
    let spring = springs.current.get(id);
    if (!spring) {
      spring = new SizeSpring((size) => setSizes((s) => ({ ...s, [id]: size })));
      springs.current.set(id, spring);
    }
    heading.current.set(id, device.name);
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

  const watchOf = (id: string) => {
    let w = watches.current.get(id);
    if (!w) {
      w = { watch: new ScreenWatch() };
      watches.current.set(id, w);
    }
    return w;
  };

  /** What the board knows around a screen's page right now. */
  const contextOf = (frame: FrameModel): Context => {
    const fit = latestFits.current[frame.id];
    return {
      now: Date.now(),
      fit: fit?.path === frame.path ? fit.height : undefined,
      drawn: sizeOf(frame, latestPageSizes.current).height,
      held: heldScreens.isHeld(frame.id),
      inUse: screenUse.isIn(frame.id),
      inputAt: inputAt(frame.id),
      free: !latestLayers.current[frame.id] && !snapshotStore.shownKey.split('\n').includes(frame.id),
    };
  };

  const apply = (id: string, path: string, actions: Action[]) => {
    for (const action of actions) {
      if ('nudge' in action) nudges.set(id, action.nudge ? (action.by ?? NUDGE) : 0);
      else if ('window' in action) {
        // A size a change of device was animated to kept the height the screen then followed: it isn't the screen's now.
        dropSpring(id);
        setFits((all) => ({ ...all, [id]: { path, height: null } }));
      } else
        setFits((all) => {
          const fit = followFit(path, all[id]?.path === path ? all[id] : undefined, action.follow);
          return fit ? { ...all, [id]: fit } : all;
        });
    }
  };

  /** Ends a question to a page that hasn't answered it in time. */
  const watchTimer = (id: string) => {
    const w = watches.current.get(id);
    if (!w) return;
    clearTimeout(w.timer);
    const wake = w.watch.wake();
    if (wake === undefined) return;
    w.timer = setTimeout(
      () => {
        const frame = latest.current?.find((f) => f.id === id);
        if (!frame) return dropWatch(id);
        apply(id, frame.path, w.watch.again(contextOf(frame)));
        watchTimer(id);
      },
      Math.max(0, wake - Date.now()),
    );
  };

  const resetWatch = (id: string) => {
    const w = watches.current.get(id);
    if (!w) return;
    apply(id, '', w.watch.reset());
    clearTimeout(w.timer);
  };

  /** What a screen's page measured; a screen with a height of its own ignores it. */
  const pageMeasured = (id: string, reading: Reading) => {
    const frame = latest.current?.find((f) => f.id === id);
    if (!frame || frame.height !== undefined) return dropWatch(id);
    const layer = !!reading.layer;
    setLayers((all) => (!!all[id] === layer ? all : { ...all, [id]: layer }));
    apply(id, frame.path, watchOf(id).watch.hear(reading, contextOf(frame)));
    watchTimer(id);
  };

  /** A new page load: its first measurement has nothing to be compared with. */
  const pageLoaded = (id: string) => {
    resetWatch(id);
    // Nothing is open in a page that has only just loaded.
    setLayers((all) => (all[id] ? { ...all, [id]: false } : all));
  };

  // A device put back by undo, or changed from elsewhere: the size animated for the other one is no longer the screen's.
  // biome-ignore lint/correctness/useExhaustiveDependencies: goes by the screens alone; the rest is refs and setters.
  useEffect(() => {
    for (const id of outdatedSprings(frames ?? [], heading.current)) {
      dropSpring(id);
      resetWatch(id);
    }
  }, [frames]);

  /** Where a screen's height comes from. */
  const heightSource = (frame: FrameModel): HeightSource => {
    if (frame.height !== undefined) return 'set';
    return fits[frame.id]?.height === null ? 'window' : 'page';
  };

  /** How long the page is when it's more than the screen follows. */
  const fullHeight = (frame: FrameModel) => (frame.height === undefined ? fits[frame.id]?.full : undefined);

  /** A screen left the board. */
  const forget = (id: string) => {
    // Its animated size goes too: a screen brought back by undo is its device's size.
    dropSpring(id);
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
