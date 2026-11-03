import { type PointerEvent, type RefObject, useEffect, useRef, useState } from 'react';
import { normalizeWheel } from '../shared/input.ts';
import { applyWheel, type View } from './viewport.ts';

const CLICK_SLOP = 3;

/**
 * Moving around the canvas: scroll pans (Shift: sideways), pinch or ⌘/Ctrl + scroll zooms at the cursor, and Space +
 * drag, middle-drag or the hand tool pans. A press on empty canvas that doesn't move is a click.
 */
export function useStagePan(
  viewport: RefObject<HTMLElement | null>,
  view: View,
  setView: (update: (v: View) => View) => void,
  canPan: boolean,
  onBackgroundClick: (at: { x: number; y: number }) => void,
) {
  const drag = useRef<{ x: number; y: number; moved: number; pan: boolean } | null>(null);
  const [panning, setPanning] = useState(false);

  // Native listener: React's onWheel is passive and can't stop the browser zooming.
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      // Scroll what scrolls by itself, such as a long comment.
      if (e.target instanceof Element && e.target.closest('textarea, .scrolls-itself') && !(e.ctrlKey || e.metaKey))
        return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const w = normalizeWheel(e);
      setView((v) => applyWheel(v, w, e.clientX - r.left, e.clientY - r.top));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [viewport, setView]);

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    const pan = e.button === 1 || (e.button === 0 && canPan);
    const background = e.button === 0 && (e.target === e.currentTarget || e.target === e.currentTarget.firstChild);
    if (!pan && !background) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, moved: 0, pan };
    if (pan) setPanning(true);
  };
  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    d.x = e.clientX;
    d.y = e.clientY;
    d.moved += Math.abs(dx) + Math.abs(dy);
    if (d.pan) setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
  };
  // A cancelled or lost pointer (the OS took it, the window lost focus) ends the drag but isn't a click.
  const endDrag = () => {
    drag.current = null;
    setPanning(false);
  };
  const onPointerUp = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    endDrag();
    if (!d || d.pan || d.moved >= CLICK_SLOP) return;
    const r = e.currentTarget.getBoundingClientRect();
    onBackgroundClick({ x: (e.clientX - r.left - view.x) / view.z, y: (e.clientY - r.top - view.y) / view.z });
  };

  return {
    panning,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: endDrag, onLostPointerCapture: endDrag },
  };
}
