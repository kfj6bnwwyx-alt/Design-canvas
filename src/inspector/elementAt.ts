// The element at a point of the page, for the board pointing at it without the pointer being in the page: a line's
// end dragged over a screen.

/** Something that can say what's drawn at a point: the document, or an open shadow root. */
export type PointRoot = Pick<DocumentOrShadowRoot, 'elementFromPoint'>;

/** How deep to look through shadow roots: a page nesting them further is answered with the host at this depth. */
const MAX_DEPTH = 20;

/** The deepest element at a point, looking into open shadow roots as a pointer event's path does. */
export function elementAt(x: number, y: number, root: PointRoot = document): Element | null {
  let el = root.elementFromPoint(x, y);
  for (let depth = 0; el?.shadowRoot && depth < MAX_DEPTH; depth++) {
    const inner = el.shadowRoot.elementFromPoint(x, y);
    // A root answers with its own host when nothing in it is there.
    if (!inner || inner === el) break;
    el = inner;
  }
  return el;
}
