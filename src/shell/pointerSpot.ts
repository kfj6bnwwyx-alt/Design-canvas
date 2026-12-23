// Where the pointer last was, from the board's own trusted events. While the pointer is inside a screen the board
// hears nothing, so this is where it went in; and when the board moves under a still pointer (a pan, a zoom), the
// browser may not say the pointer is now over another screen, but this is still where the pointer is.

interface PointerSpot {
  /** Whether the last spot is inside this element's box as it is now, with nothing else on top of it there. */
  over: (el: Element | null | undefined) => boolean;
  /** A trusted event with a pointer position. */
  seen: (e: { isTrusted: boolean; clientX: number; clientY: number }) => void;
  /**
   * The pointer went into this element, from evidence better than a spot: it's on it, wherever the last spot was, until
   * the board hears the pointer anywhere else or it leaves.
   */
  enter: (el: Element) => void;
  /** Where the last real spot was, in window px; null when it isn't known. */
  at: () => Spot | null;
  /** The pointer left the window, or the window lost focus to elsewhere: where it is isn't known. */
  forget: () => void;
}

type HitAt = (x: number, y: number) => Element | null;
type Spot = { x: number; y: number };

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** The point of `el`'s box nearest the spot, if the spot is within `reach` of it, with `el` on top there. */
function reaches(el: Element, at: Spot, reach: number, hitAt: HitAt): boolean {
  const r = el.getBoundingClientRect();
  const x = clamp(at.x, r.left, r.right - 1);
  const y = clamp(at.y, r.top, r.bottom - 1);
  // A menu, a panel, a card or another screen over it there takes the pointer instead.
  return Math.hypot(at.x - x, at.y - y) <= reach && r.right > r.left && hitAt(x, y) === el;
}

/**
 * `reach` is for frames whose pointer events the board never hears, such as a sandboxed draft, which runs in a process
 * of its own: the board's last event is then a little outside the frame, where the pointer went in. Within that reach
 * of its edge the pointer counts as on it, and stays on it, wherever the board moves it, until the board hears the
 * pointer anywhere else. Without it, the spot must be inside the box as it is now.
 */
export function pointerSpot(hitAt: HitAt = (x, y) => document.elementFromPoint(x, y), reach = 0): PointerSpot {
  let at: Spot | null = null;
  let entered: Element | null = null;
  return {
    over: (el) => {
      if (!el?.isConnected) return false;
      if (el === entered) return true;
      if (!at) return false;
      const on = reaches(el, at, reach, hitAt);
      if (on && reach > 0) entered = el;
      return on;
    },
    enter: (el) => {
      entered = el;
    },
    at: () => at,
    seen: (e) => {
      if (!e.isTrusted) return;
      at = { x: e.clientX, y: e.clientY };
      entered = null;
    },
    forget: () => {
      at = null;
      entered = null;
    },
  };
}

const EVENTS = ['pointermove', 'pointerover', 'pointerdown', 'wheel'] as const;

/** Follow the pointer from the board's own trusted events. Returns a way to stop. */
export function watchPointerSpot(spot: PointerSpot, doc: Document = document, win: Window = window): () => void {
  const seen = (e: Event) => spot.seen(e as PointerEvent);
  const left = () => spot.forget();
  // Focus going into a screen blurs the window too, and leaves the document focused; only leaving it counts.
  const blurred = () => {
    setTimeout(() => {
      if (!doc.hasFocus()) spot.forget();
    });
  };
  for (const type of EVENTS) doc.addEventListener(type, seen, { capture: true, passive: true });
  doc.documentElement.addEventListener('pointerleave', left);
  win.addEventListener('blur', blurred);
  return () => {
    for (const type of EVENTS) doc.removeEventListener(type, seen, { capture: true });
    doc.documentElement.removeEventListener('pointerleave', left);
    win.removeEventListener('blur', blurred);
  };
}
