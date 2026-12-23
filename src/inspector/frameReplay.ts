// A first click into a page's own frame (a map, a video) only chooses the screen: until it's chosen the frame takes no
// pointer (embedShield.ts), so the press lands on the page beneath, which tells the board to choose the screen. Once the
// board has, the frame takes the pointer, and a second click is the first that reaches it. For a frame of the page's own
// origin that second click is saved: the press that chose the screen is passed on to the element at that spot in the
// frame, as a person's click would be (pointer and mouse events, the focus, then the click itself). A frame from
// another site can't be reached by any script, so there the screen is chosen and the frame takes the pointer at once,
// and the click that did it is the page's alone: the board is told, so it can say to click again.

import { attempt } from './attempt.ts';
import { openRootsIn } from './openRoots.ts';

/** How long after a press the choice of the screen it made is taken to be that press's, in ms: a round trip to the board. */
export const CHOOSING_WINDOW = 800;
const FRAMES = 'iframe, embed, object';
/** How many frames deep a click is followed, and how many frames are looked at on a page. */
const DEPTH = 4;
const MOST_FRAMES = 200;

interface Press {
  x: number;
  y: number;
  at: number;
}

/** A point in the box's own coordinates, after any scale the page puts on it (a transform): the box's size against its drawn size. */
function inside(frame: Element, x: number, y: number): { x: number; y: number } | null {
  const r = frame.getBoundingClientRect();
  if (x < r.left || y < r.top || x >= r.left + r.width || y >= r.top + r.height) return null;
  const el = frame as HTMLElement;
  const sx = el.offsetWidth && r.width ? el.offsetWidth / r.width : 1;
  const sy = el.offsetHeight && r.height ? el.offsetHeight / r.height : 1;
  return { x: (x - r.left) * sx, y: (y - r.top) * sy };
}

/** The last frame in the page's order (the one drawn on top, as a rule) that has the point, in the document and open roots. */
function frameAt(doc: Document, x: number, y: number): { frame: HTMLIFrameElement; x: number; y: number } | null {
  const trees: ParentNode[] = [doc, ...openRootsIn(doc)];
  const all = trees.flatMap((tree) => Array.from(tree.querySelectorAll(FRAMES))).slice(0, MOST_FRAMES);
  for (let i = all.length - 1; i >= 0; i--) {
    const at = inside(all[i], x, y);
    if (at && all[i].tagName === 'IFRAME') return { frame: all[i] as HTMLIFrameElement, ...at };
  }
  return null;
}

/** The document of a frame of this page's own origin; null for another site's, which no script can reach. */
const documentOf = (frame: HTMLIFrameElement): Document | null => attempt(() => frame.contentDocument, null);

/** Whether the frame is what the pointer is on now that it takes it, not something of the page's drawn over it. */
function isPressed(frame: Element, x: number, y: number): boolean {
  const tree = frame.getRootNode() as Document | ShadowRoot;
  return attempt(() => tree.elementFromPoint(x, y) === frame, false);
}

/** The element to focus: the target, or the nearest thing around it that takes focus. */
function focusable(el: Element): HTMLElement | null {
  const found = el.closest<HTMLElement>(
    'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable]',
  );
  return found && !found.matches(':disabled') ? found : null;
}

function mouseInit(view: Window, x: number, y: number, down: boolean): MouseEventInit {
  return {
    bubbles: true,
    cancelable: true,
    composed: true,
    view,
    clientX: x,
    clientY: y,
    button: 0,
    buttons: down ? 1 : 0,
  };
}

/** A click at (x, y) of a frame's document: pointer and mouse events, the focus, then the click. */
function clickAt(doc: Document, x: number, y: number): void {
  const view = doc.defaultView;
  if (!view) return;
  const target = doc.elementFromPoint(x, y);
  if (!target) return;
  const nested = frameInDoc(target, x, y);
  if (nested) {
    clickAt(nested.doc, nested.x, nested.y);
    return;
  }
  const pointer = (type: string, down: boolean) =>
    new view.PointerEvent(type, {
      ...mouseInit(view, x, y, down),
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
    });
  const mouse = (type: string, down: boolean) => new view.MouseEvent(type, mouseInit(view, x, y, down));
  target.dispatchEvent(pointer('pointerdown', true));
  target.dispatchEvent(mouse('mousedown', true));
  focusable(target)?.focus();
  target.dispatchEvent(pointer('pointerup', false));
  target.dispatchEvent(mouse('mouseup', false));
  (target as HTMLElement).click();
}

/** A frame of the page's own the point is in, in a document `elementFromPoint` found a frame in. */
function frameInDoc(target: Element, x: number, y: number): { doc: Document; x: number; y: number } | null {
  if (target.tagName !== 'IFRAME') return null;
  const doc = documentOf(target as HTMLIFrameElement);
  const at = doc && inside(target, x, y);
  return doc && at ? { doc, x: at.x, y: at.y } : null;
}

/** Follows the press that may choose the screen, and passes it on into a frame of the page's own once the screen is chosen. */
export class FrameReplay {
  private press: Press | null = null;

  constructor(
    private readonly doc: Document,
    /** Whether the person is using the page itself: the tool is Interact. */
    private readonly interacting: () => boolean,
    private readonly now: () => number = () => performance.now(),
    /** The press was on a frame no script can reach, at this spot of the page. */
    private readonly outOfReach: (at: { x: number; y: number }) => void = () => {},
  ) {}

  /** A press in the page while the screen isn't chosen; the one that may choose it. */
  noted(e: PointerEvent): void {
    this.press = e.button === 0 ? { x: e.clientX, y: e.clientY, at: this.now() } : null;
  }

  /** The screen has just been chosen, and the frames take the pointer now: pass on the press that did it, if it was on one. */
  chosen(): void {
    const press = this.press;
    this.press = null;
    if (!press || !this.interacting() || this.now() - press.at > CHOOSING_WINDOW) return;
    attempt(() => this.replay(press), undefined);
  }

  /** The press is not the choice of a screen any more: it went elsewhere, or the screen was let go of. */
  forget(): void {
    this.press = null;
  }

  private replay({ x, y }: Press): void {
    let at = frameAt(this.doc, x, y);
    // Where the press is in the tree that holds the frame `at`.
    let here = { x, y };
    for (let depth = 0; at && depth < DEPTH; depth++) {
      const doc = documentOf(at.frame);
      if (!doc) {
        if (isPressed(at.frame, here.x, here.y)) this.outOfReach({ x, y });
        return;
      }
      const nested = frameAt(doc, at.x, at.y);
      if (!nested) {
        clickAt(doc, at.x, at.y);
        return;
      }
      here = at;
      at = nested;
    }
  }
}
