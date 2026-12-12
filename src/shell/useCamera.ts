import { type RefObject, useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { CameraSpring } from './camera.ts';
import { type Box, bringInto, fitRect, type Insets, safeWorld, type View, zoomAt } from './viewport.ts';
import { ViewStore } from './viewStore.ts';

export interface CameraApi {
  store: ViewStore;
  getView: () => View;
  /** Wheel, drag and pinch: immediate, and they take over from any animation. */
  setView: (update: (v: View) => View) => void;
  jumpTo: (to: View) => void;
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
}

/**
 * The canvas camera: direct manipulation sets it immediately; commands
 * (fit, zoom steps, zoom to selection) spring to it.
 *
 * `bottomInset` returns the strip to keep clear at the bottom (under the
 * floating toolbar) when fitting.
 */
export function useCamera(
  viewport: RefObject<HTMLElement | null>,
  bottomInset: () => number,
  leftInset: () => number = () => 0,
): CameraApi {
  const store = useMemo(() => new ViewStore({ x: 0, y: 0, z: 1 }), []);
  const spring = useMemo(() => new CameraSpring(store.set), [store]);
  useEffect(() => () => spring.cancel(), [spring]);

  const rect = () => viewport.current?.getBoundingClientRect() ?? null;

  /** Wheel, drag and pinch: immediate, and they take over from any animation. */
  const userSetView = useCallback(
    (update: (v: View) => View) => {
      spring.cancel();
      store.set(update);
    },
    [spring, store],
  );

  const jumpTo = (to: View) => {
    spring.cancel();
    store.set(to);
  };

  const animateTo = (to: View) => {
    const r = rect();
    if (r) spring.animate(store.get(), to, r.width, r.height);
  };

  /** The view that fits `box`, or null before the viewport is laid out. */
  const fitting = (box: Box | null, maxZoom: number, pad = 40): View | null => {
    const r = rect();
    if (!r || !box) return null;
    // In the part of the viewport clear of the outline and the toolbar.
    const left = leftInset();
    const fit = fitRect(box, r.width - left, r.height - bottomInset(), pad, maxZoom);
    return { ...fit, x: fit.x + left };
  };

  /** Zoom about the viewport centre. Repeated steps build on where a running animation is heading. */
  const zoomTo = (z: (current: number) => number) => {
    const r = rect();
    if (!r) return;
    const base = spring.target ?? store.get();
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

  const insets = (): Insets => ({ left: leftInset(), bottom: bottomInset() });

  const safeView = () => {
    const r = rect();
    const v = spring.target ?? store.get();
    return r ? { area: safeWorld(v, r.width, r.height, insets()), z: v.z } : null;
  };

  const bringingInto = (box: Box): View | null => {
    const r = rect();
    if (!r) return null;
    const v = spring.target ?? store.get();
    const to = bringInto(v, box, r.width, r.height, insets());
    return to.x === v.x && to.y === v.y && to.z === v.z ? null : to;
  };

  return {
    store,
    getView: store.get,
    setView: userSetView,
    jumpTo,
    animateTo,
    fitting,
    zoomTo,
    worldCenter,
    worldAt,
    safeView,
    bringingInto,
  };
}

/** The camera's view, for what's drawn with it. Rendering with this follows every frame of a pan. */
export const useView = (store: ViewStore): View => useSyncExternalStore(store.subscribe, store.get);
