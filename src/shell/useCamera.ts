import { type RefObject, useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { type Box, bringInto, fitRect, type Insets, safeWorld, type View, zoomAt } from '../model/viewport.ts';
import { takeBrowserScroll } from './browserScroll.ts';
import { CameraSpring } from './camera.ts';
import { CameraHold, type Keep } from './cameraHold.ts';
import { ViewStore } from './viewStore.ts';

export interface CameraApi {
  store: ViewStore;
  getView: () => View;
  /** Where a running animation is heading, else the view. */
  heading: () => View;
  /** Wheel, drag and pinch: immediate, and they take over from any animation. */
  setView: (update: (v: View) => View) => void;
  jumpTo: (to: View) => void;
  /** End a running animation where it is. */
  stop: () => void;
  animateTo: (to: View) => void;
  /** The view that fits `box`, or null before the viewport is laid out. */
  fitting: (box: Box | null, maxZoom: number, pad?: number) => View | null;
  /** Zoom about the viewport centre. Repeated steps build on where a running animation is heading. */
  zoomTo: (z: (current: number) => number) => void;
  /** The world point at the centre of the viewport. */
  worldCenter: () => { x: number; y: number };
  /** The world point under a point of the window (px), or null when it isn't over the viewport. */
  worldAt: (client: { x: number; y: number }) => { x: number; y: number } | null;
  /** The clear part of the viewport as a world box, and the zoom it's seen at; null before the viewport is laid out. */
  safeView: () => { area: Box; z: number } | null;
  /**
   * The view that has `box` comfortably in sight, moved as little as it can (panned, and zoomed out only if the box is
   * too big for the space), or null when it is in sight already. Builds on where a running animation is heading.
   */
  bringingInto: (box: Box) => View | null;
  /** Put every move through `keep` first, until `hold(null)`. An animation's own frames aren't, only where it goes. */
  hold: (keep: Keep | null) => void;
}

/**
 * The canvas camera: direct manipulation sets it immediately; commands
 * (fit, zoom steps, zoom to selection) spring to it.
 *
 * `bottomInset` returns the strip to keep clear at the bottom (under the
 * floating toolbar) when fitting.
 */
export function useCamera(viewport: RefObject<HTMLElement | null>, bottomInset: () => number): CameraApi {
  const store = useMemo(() => new ViewStore({ x: 0, y: 0, z: 1 }), []);
  const spring = useMemo(() => new CameraSpring(store.set), [store]);
  useEffect(() => () => spring.cancel(), [spring]);
  const holding = useMemo(() => new CameraHold(), []);
  const hold = useCallback((keep: Keep | null) => holding.set(keep), [holding]);
  const stop = useCallback(() => spring.cancel(), [spring]);
  /** Where a running animation is heading, else the view. Read it before cancelling, which loses the target. */
  const heading = useCallback((): View => spring.target ?? store.get(), [spring, store]);

  const rect = () => viewport.current?.getBoundingClientRect() ?? null;

  /** Wheel, drag and pinch: immediate, and they take over from any animation. */
  const userSetView = useCallback(
    (update: (v: View) => View) => {
      const now = heading();
      spring.cancel();
      // Held, a move is from where the camera is heading and not from a zoom it is only passing.
      store.set(holding.held ? holding.apply(update(now), now) : update);
    },
    [spring, store, holding, heading],
  );

  // Heard on the document, since the stage may be drawn after this runs. A scroll is told of a frame late, and a press
  // may come first: it's taken back then too, or the move would close the menu that press opens.
  useEffect(() => {
    const take = () => {
      if (viewport.current) takeBrowserScroll(viewport.current, spring.target !== null, userSetView);
    };
    const onScroll = (e: Event) => {
      if (e.target === viewport.current) take();
    };
    document.addEventListener('scroll', onScroll, true);
    document.addEventListener('pointerdown', take, true);
    return () => {
      document.removeEventListener('scroll', onScroll, true);
      document.removeEventListener('pointerdown', take, true);
    };
  }, [viewport, spring, userSetView]);

  const jumpTo = (to: View) => {
    const now = heading();
    spring.cancel();
    store.set(holding.apply(to, now));
  };

  const animateTo = (to: View) => {
    const r = rect();
    if (r) spring.animate(store.get(), holding.apply(to, heading()), r.width, r.height);
  };

  /** The view that fits `box`, or null before the viewport is laid out. */
  const fitting = (box: Box | null, maxZoom: number, pad = 40): View | null => {
    const r = rect();
    if (!r || !box) return null;
    // In the part of the viewport clear of the toolbar.
    return fitRect(box, r.width, r.height - bottomInset(), pad, maxZoom);
  };

  /** Zoom about the viewport centre. Repeated steps build on where a running animation is heading. */
  const zoomTo = (z: (current: number) => number) => {
    const r = rect();
    if (!r) return;
    const base = heading();
    animateTo(zoomAt(base, r.width / 2, r.height / 2, z(base.z)));
  };

  /** The world point at the centre of the viewport. */
  const worldCenter = () => {
    const r = rect();
    const v = store.get();
    return r ? { x: (r.width / 2 - v.x) / v.z, y: (r.height / 2 - v.y) / v.z } : { x: 0, y: 0 };
  };

  const worldAt = (client: { x: number; y: number }) => {
    const r = rect();
    if (!r || client.x < r.left || client.x > r.right || client.y < r.top || client.y > r.bottom) return null;
    const v = store.get();
    return { x: (client.x - r.left - v.x) / v.z, y: (client.y - r.top - v.y) / v.z };
  };

  const insets = (): Insets => ({ bottom: bottomInset() });

  const safeView = () => {
    const r = rect();
    const v = heading();
    return r ? { area: safeWorld(v, r.width, r.height, insets()), z: v.z } : null;
  };

  const bringingInto = (box: Box): View | null => {
    const r = rect();
    if (!r) return null;
    const v = heading();
    const to = bringInto(v, box, r.width, r.height, insets());
    return to.x === v.x && to.y === v.y && to.z === v.z ? null : to;
  };

  return {
    store,
    getView: store.get,
    heading,
    setView: userSetView,
    jumpTo,
    stop,
    animateTo,
    fitting,
    zoomTo,
    worldCenter,
    worldAt,
    safeView,
    bringingInto,
    hold,
  };
}

/** The camera's view, for what's drawn with it. Rendering with this follows every frame of a pan. */
export const useView = (store: ViewStore): View => useSyncExternalStore(store.subscribe, store.get);
