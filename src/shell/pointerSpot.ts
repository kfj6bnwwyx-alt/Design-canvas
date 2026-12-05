// Where the pointer last was, from the board's own trusted events. While the pointer is inside a screen the board
// hears nothing, so this is where it went in; and when the board moves under a still pointer (a pan, a zoom), the
// browser may not say the pointer is now over another screen, but this is still where the pointer is.

export interface PointerSpot {
  /** Whether the last spot is inside this element's box as it is now, with nothing else on top of it there. */
  over: (el: Element | null | undefined) => boolean;
  /** A trusted event with a pointer position. */
  seen: (e: { isTrusted: boolean; clientX: number; clientY: number }) => void;
  /** The pointer left the window, or the window lost focus to elsewhere: where it is isn't known. */
  forget: () => void;
}

type HitAt = (x: number, y: number) => Element | null;

export function pointerSpot(hitAt: HitAt = (x, y) => document.elementFromPoint(x, y)): PointerSpot {
  let at: { x: number; y: number } | null = null;
  return {
    over: (el) => {
      if (!at || !el?.isConnected) return false;
      const r = el.getBoundingClientRect();
      const inside = at.x >= r.left && at.x < r.right && at.y >= r.top && at.y < r.bottom;
      // A menu, a panel, a card or another screen over it there takes the pointer instead.
      return inside && hitAt(at.x, at.y) === el;
    },
    seen: (e) => {
      if (e.isTrusted) at = { x: e.clientX, y: e.clientY };
    },
    forget: () => {
      at = null;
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
