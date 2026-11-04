import { type RefObject, useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { CameraSpring } from './camera.ts';
import { type Box, fitRect, type View, zoomAt } from './viewport.ts';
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
    return r && box ? fitRect(box, r.width, r.height - bottomInset(), pad, maxZoom) : null;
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

  return { store, getView: store.get, setView: userSetView, jumpTo, animateTo, fitting, zoomTo, worldCenter };
}

/** The camera's view, for what's drawn with it. Rendering with this follows every frame of a pan. */
export const useView = (store: ViewStore): View => useSyncExternalStore(store.subscribe, store.get);
