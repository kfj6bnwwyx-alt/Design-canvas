import type { PointerEvent } from 'react';

/**
 * Follow a pointer from this press until it's let go. Losing capture without a pointerup (OS gesture, window blur)
 * ends it too, so a drag can't get stuck; `end` can tell which from the event's type. Returns what stops following
 * it without calling `end`: a drag cancelled.
 */
export function trackPointer(
  e: PointerEvent<Element>,
  move: (ev: globalThis.PointerEvent) => void,
  end: (ev: Event) => void,
): () => void {
  const el = e.currentTarget;
  const id = e.pointerId;
  el.setPointerCapture(id);
  const onMove = (ev: Event) => move(ev as globalThis.PointerEvent);
  const finishes = ['pointerup', 'pointercancel', 'lostpointercapture'];
  const stop = () => {
    el.removeEventListener('pointermove', onMove);
    for (const type of finishes) el.removeEventListener(type, onEnd);
  };
  const onEnd = (ev: Event) => {
    stop();
    end(ev);
  };
  el.addEventListener('pointermove', onMove);
  for (const type of finishes) el.addEventListener(type, onEnd);
  return () => {
    stop();
    if (el.hasPointerCapture(id)) el.releasePointerCapture(id);
  };
}
