import { type RefObject, useCallback, useEffect, useMemo, useState } from 'react';
import { CameraSpring } from './camera.ts';
import { useLatest } from './useLatest.ts';
import { type Box, fitRect, type View, zoomAt } from './viewport.ts';

/**
 * The canvas camera: direct manipulation sets it immediately; commands
 * (fit, zoom steps, zoom to selection) spring to it.
 *
 * `bottomInset` returns the strip to keep clear at the bottom (under the
 * floating toolbar) when fitting.
 */
export function useCamera(viewport: RefObject<HTMLElement | null>, bottomInset: () => number) {
  const [view, setView] = useState<View>({ x: 0, y: 0, z: 1 });
  const latest = useLatest(view);
  const spring = useMemo(() => new CameraSpring(setView), []);
  useEffect(() => () => spring.cancel(), [spring]);

  const rect = () => viewport.current?.getBoundingClientRect() ?? null;

  /** Wheel, drag and pinch: immediate, and they take over from any animation. */
  const userSetView = useCallback(
    (update: (v: View) => View) => {
      spring.cancel();
      setView(update);
    },
    [spring],
  );

  const jumpTo = (to: View) => {
    spring.cancel();
    setView(to);
  };

  const animateTo = (to: View) => {
    const r = rect();
    if (r) spring.animate(latest.current, to, r.width, r.height);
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
    const base = spring.target ?? latest.current;
    animateTo(zoomAt(base, r.width / 2, r.height / 2, z(base.z)));
  };

  /** The world point at the centre of the viewport. */
  const worldCenter = () => {
    const r = rect();
    const v = latest.current;
    return r ? { x: (r.width / 2 - v.x) / v.z, y: (r.height / 2 - v.y) / v.z } : { x: 0, y: 0 };
  };

  return { view, setView: userSetView, jumpTo, animateTo, fitting, zoomTo, worldCenter };
}
