import type { PointerEvent } from 'react';

/** Whether the primary button is still down, as an event from the pointer says. */
const primaryDown = (ev: Event) => ((ev as globalThis.PointerEvent).buttons & 1) === 1;

/** The other buttons' presses mid-drag take no menu with them: the drag is the only thing going on. */
const refuseMenu = (ev: Event) => {
  ev.preventDefault();
  ev.stopPropagation();
};

/**
 * Follow a pointer from this press until it's let go. Losing capture without a pointerup (OS gesture, window blur)
 * ends it too, so a drag can't get stuck; `end` can tell which from the event's type. A press of another button
 * (the right one, say) mid-drag does nothing to the drag and opens no menu: the browser takes the capture away for it,
 * which is told from the others by that press having been heard and the first button still being down, and the drag
 * takes it back. What was pressed may be taken out of the page mid-drag (a part that failed, PartBoundary.tsx): it hears
 * nothing more, so the window tells of the end then. Returns what stops following it without calling `end`: a drag cancelled.
 */
export function trackPointer(
  e: PointerEvent<Element>,
  move: (ev: globalThis.PointerEvent) => void,
  end: (ev: Event) => void,
): () => void {
  const el = e.currentTarget;
  const id = e.pointerId;
  el.setPointerCapture(id);
  // Another button's press arrives as a move that says which button changed, and as the menu it asks for.
  let otherPressed = false;
  const onMove = (ev: Event) => {
    if ((ev as globalThis.PointerEvent).button > 0) otherPressed = true;
    move(ev as globalThis.PointerEvent);
  };
  const onMenu = (ev: Event) => {
    otherPressed = true;
    refuseMenu(ev);
  };
  const finishes = ['pointerup', 'pointercancel', 'lostpointercapture'];
  const stop = () => {
    el.removeEventListener('pointermove', onMove);
    for (const type of finishes) {
      el.removeEventListener(type, onEnd);
      window.removeEventListener(type, onEndElsewhere, true);
    }
    window.removeEventListener('contextmenu', onMenu, true);
  };
  const onEnd = (ev: Event) => {
    if (ev.type === 'lostpointercapture' && otherPressed && primaryDown(ev) && keepsHold()) return;
    stop();
    end(ev);
  };
  const onEndElsewhere = (ev: Event) => {
    if (!el.isConnected && (ev as globalThis.PointerEvent).pointerId === id) onEnd(ev);
  };
  /** Takes the pointer back, once; false if the browser won't have it back, and the drag is over. */
  const keepsHold = () => {
    try {
      el.setPointerCapture(id);
      return true;
    } catch {
      return false;
    }
  };
  window.addEventListener('contextmenu', onMenu, true);
  el.addEventListener('pointermove', onMove);
  for (const type of finishes) {
    el.addEventListener(type, onEnd);
    window.addEventListener(type, onEndElsewhere, true);
  }
  return () => {
    stop();
    if (el.hasPointerCapture(id)) el.releasePointerCapture(id);
  };
}
