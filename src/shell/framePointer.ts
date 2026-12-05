// Which screen the pointer is over, as the shell itself sees it. A right-click in a page reaches the shell only as a
// message the page could have forged, so the shell takes it only while its own pointer events say the pointer is on
// that screen's iframe. These fire on the iframe element in the shell's document, so the page has no say in them (its
// own `pointer-over` message is the page's word, and isn't used for this).
//
// What the events said is checked against the browser's hover state when asked: the board panning or zooming under a
// still pointer, or the screen being taken off the board, sends no event to the shell while the pointer stays inside a
// page, but the browser moves its hover. Clearing on every pan instead would refuse the next real right-click after a
// wheel zoom in a page, since no new event comes until the pointer leaves the screen and comes back.

export interface FramePointer {
  /** Whether the pointer is over this iframe now. */
  isOver: (iframe: Element | null | undefined) => boolean;
  /** The pointer came onto this element, or left it (`null`). */
  set: (el: Element | null) => void;
}

const browserHover = (el: Element) => el.matches(':hover');

export function framePointer(hovered: (el: Element) => boolean = browserHover): FramePointer {
  let over: Element | null = null;
  return {
    isOver: (iframe) => !!iframe && iframe === over && iframe.isConnected && hovered(iframe),
    set: (el) => {
      over = el;
    },
  };
}

const isIframe = (t: EventTarget | null): t is Element => (t as Element | null)?.tagName === 'IFRAME';

/** Follow the pointer onto and off the shell's iframes, from real events only. Returns a way to stop. */
export function watchFramePointer(pointer: FramePointer, doc: Document = document, win: Window = window): () => void {
  const onOver = (e: Event) => {
    if (e.isTrusted) pointer.set(isIframe(e.target) ? e.target : null);
  };
  const onOut = (e: Event) => {
    if (!e.isTrusted) return;
    // Out of the window altogether, or off the iframe it was on.
    const leftWindow = (e as PointerEvent).relatedTarget === null;
    if (leftWindow || (isIframe(e.target) && pointer.isOver(e.target))) pointer.set(null);
  };
  // Focus going into a screen blurs the window too, and leaves the document focused; only leaving it counts.
  const onBlur = () => {
    setTimeout(() => {
      if (!doc.hasFocus()) pointer.set(null);
    });
  };
  doc.addEventListener('pointerover', onOver, true);
  doc.addEventListener('pointerout', onOut, true);
  win.addEventListener('blur', onBlur);
  return () => {
    doc.removeEventListener('pointerover', onOver, true);
    doc.removeEventListener('pointerout', onOut, true);
    win.removeEventListener('blur', onBlur);
  };
}

/** The one the shell keeps. */
export const screenPointer = framePointer();
