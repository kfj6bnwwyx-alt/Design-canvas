// Whether a `pointerout` means the pointer left the page's window, onto the board around the screen. A `pointerleave`
// on the document doesn't always come for a page in a frame, which left a hover box drawn there; a `pointerout` with
// nothing on the other side does. Going into a frame inside the page isn't leaving: the out is from that frame.

const FRAMES = new Set(['IFRAME', 'FRAME', 'OBJECT', 'EMBED']);

export function leftWindow(e: Pick<PointerEvent, 'relatedTarget' | 'target'>): boolean {
  if (e.relatedTarget !== null) return false;
  const from = e.target as Element | null;
  return !(from && FRAMES.has(from.tagName));
}
