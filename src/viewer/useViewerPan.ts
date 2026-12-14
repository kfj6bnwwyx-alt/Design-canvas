import { type PointerEvent, type RefObject, useEffect, useRef, useState } from 'react';
import { normalizeWheel } from '../shared/input.ts';
import { applyWheel, type View } from '../shell/viewport.ts';
import { isDrag } from './panGesture.ts';
import { firstTwo, type Pair, type Point, pairInViewport, pinchView } from './pinchGesture.ts';
import { viewerWheel } from './viewerWheel.ts';

interface Press {
  id: number;
  start: { x: number; y: number };
  last: { x: number; y: number };
  dragging: boolean;
}

/** The wheel pans and zooms the board, through a native listener on the viewport. */
function useWheelPan(viewport: RefObject<HTMLElement | null>, setView: (update: (v: View) => View) => void) {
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
}

/**
 * Moving around a board that can't be edited: scroll pans (Shift: sideways), pinch or ⌘/Ctrl + scroll zooms at the
 * cursor, and dragging anything pans. The pointer is taken only once a press has moved, so a press that doesn't move
 * is still a click on whatever it was on (a pin, or a screen to open). On a touch screen one finger pans the same way,
 * and two pinch: zoom about their midpoint, which moves with them.
 */
export function useViewerPan(viewport: RefObject<HTMLElement | null>, setView: (update: (v: View) => View) => void) {
  const press = useRef<Press | null>(null);
  const [panning, setPanning] = useState(false);
  // A drag ends in a click on wherever it let go: that click isn't one.
  const dragged = useRef(false);
  // The fingers down, in client px.
  const touches = useRef(new Map<number, Point>());

  useWheelPan(viewport, setView);

  const inViewport = (pair: Pair): Pair => pairInViewport(pair, viewport.current?.getBoundingClientRect());
  /** A finger moved: with a second one down it's a pinch, which ends any drag the first had begun. */
  const pinchMoved = (e: PointerEvent<HTMLElement>) => {
    const before = firstTwo(touches.current);
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const after = firstTwo(touches.current);
    if (!before || !after) return;
    const [from, to] = [inViewport(before), inViewport(after)];
    setView((v) => pinchView(v, from, to));
  };
  /** Whether this finger made it a pinch. */
  const touchDown = (e: PointerEvent<HTMLElement>) => {
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.current.size < 2) return false;
    press.current = null;
    dragged.current = true;
    setPanning(true);
    return true;
  };
  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'touch' && touchDown(e)) return;
    if (e.button !== 0 && e.button !== 1) return;
    const at = { x: e.clientX, y: e.clientY };
    press.current = { id: e.pointerId, start: at, last: at, dragging: false };
    dragged.current = false;
  };
  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    if (touches.current.size >= 2 && touches.current.has(e.pointerId)) return pinchMoved(e);
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    const at = { x: e.clientX, y: e.clientY };
    if (!p.dragging && isDrag(p.start, at)) {
      p.dragging = true;
      dragged.current = true;
      // A finger's touch is held by what it landed on already.
      if (e.pointerType !== 'touch') e.currentTarget.setPointerCapture(e.pointerId);
      setPanning(true);
    }
    if (!p.dragging) return;
    const dx = at.x - p.last.x;
    const dy = at.y - p.last.y;
    p.last = at;
    setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
  };
  const end = (e: PointerEvent<HTMLElement>) => {
    touches.current.delete(e.pointerId);
    press.current = null;
    setPanning(touches.current.size >= 2);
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
