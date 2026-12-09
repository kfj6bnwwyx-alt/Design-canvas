import { type PointerEvent, type RefObject, useEffect, useRef, useState } from 'react';
import { normalizeWheel } from '../shared/input.ts';
import { applyWheel, type View } from '../shell/viewport.ts';
import { isDrag } from './panGesture.ts';
import { viewerWheel } from './viewerWheel.ts';

interface Press {
  id: number;
  start: { x: number; y: number };
  last: { x: number; y: number };
  dragging: boolean;
}

/**
 * Moving around a board that can't be edited: scroll pans (Shift: sideways), pinch or ⌘/Ctrl + scroll zooms at the
 * cursor, and dragging anything pans. The pointer is taken only once a press has moved, so a press that doesn't move
 * is still a click on whatever it was on (a pin, or a screen to open).
 */
export function useViewerPan(viewport: RefObject<HTMLElement | null>, setView: (update: (v: View) => View) => void) {
  const press = useRef<Press | null>(null);
  const [panning, setPanning] = useState(false);
  // A drag ends in a click on wherever it let go: that click isn't one.
  const dragged = useRef(false);

  // Native listener: React's onWheel is passive and can't stop the browser zooming the page.
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const w = normalizeWheel(e);
      const now = performance.now();
      // A scroll that began in the open screen holds the board still until the wheel has been quiet.
      if (viewerWheel.onBoard(e.target, w, now) === 'hold') return;
      const r = el.getBoundingClientRect();
      setView((v) => applyWheel(v, w, e.clientX - r.left, e.clientY - r.top));
      viewerWheel.moved(now);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [viewport, setView]);

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    const at = { x: e.clientX, y: e.clientY };
    press.current = { id: e.pointerId, start: at, last: at, dragging: false };
    dragged.current = false;
  };
  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    const at = { x: e.clientX, y: e.clientY };
    if (!p.dragging && isDrag(p.start, at)) {
      p.dragging = true;
      dragged.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      setPanning(true);
    }
    if (!p.dragging) return;
    const dx = at.x - p.last.x;
    const dy = at.y - p.last.y;
    p.last = at;
    setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
  };
  const end = () => {
    press.current = null;
    setPanning(false);
  };

  return {
    panning,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: end,
      onPointerCancel: end,
      onLostPointerCapture: end,
      onClickCapture: (e: React.MouseEvent) => {
        if (!dragged.current) return;
        dragged.current = false;
        e.stopPropagation();
      },
      // Middle-click autoscroll would fight middle-drag panning.
      onAuxClick: (e: React.MouseEvent) => e.preventDefault(),
    },
  };
}
