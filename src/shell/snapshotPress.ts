// A press on a snapshot's frame that its page never heard. Chrome drops a press on a frame only just drawn: it reaches the
// board aimed at the frame's element, or at the box around it, and the page in it hears nothing, so the pick is lost.
// The board does what the page would have done: the press is told to the snapshot's inspector as a point of its page,
// and the inspector acts as it does for a click in the current tool. A press the page did hear never reaches the board
// (it stays in the frame), so a press seen here has no twin; the inspector also drops a replay close behind a press it
// heard (SPEC.md, "Last-seen snapshots").

/** A point on the board's page, or in the snapshot's. */
export type Point = { x: number; y: number };

/** Where a pointer went down, and which pointer it was. */
export type Down = Point & { pointerId: number };

/** Where a frame stands on the board: its box as drawn, which the zoom scales. */
export type Box = { left: number; top: number; width: number; height: number };

/** The frame's size as its own page lays it out, before the zoom. */
export type Size = { width: number; height: number };

/** How far a press may move before it is a drag, which is nobody's click: in board pixels. */
export const SLOP = 4;

/** The spot of the snapshot's page a point of the board is on, or null if the frame has no size to speak of. */
export function pagePoint(at: Point, box: Box, size: Size): Point | null {
  if (!(box.width > 0 && box.height > 0 && size.width > 0 && size.height > 0)) return null;
  const x = ((at.x - box.left) * size.width) / box.width;
  const y = ((at.y - box.top) * size.height) / box.height;
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

/** A press that came up where it went down, near enough to be a click. */
export function isPlainClick(down: Point, up: Point, slop = SLOP): boolean {
  return Math.hypot(up.x - down.x, up.y - down.y) <= slop;
}

/** What the board saw of a press on the frame. */
export type Press = {
  down: Down;
  up: Down;
  button: number;
  /** Whether Ctrl was held: on a Mac that makes the press a right-click, which is the page's context menu, no click. */
  ctrlKey: boolean;
  takesPointer: boolean;
};

/**
 * Whether a press is one to replay: the primary button of one pointer, a click, on a frame that was meant to take the
 * pointer (not one the board holds it from, as in Interact): a press that came to the board there is one the page didn't
 * get. Shift, Alt and Meta are the press's own: the inspector's click does the same whatever is held, so the replay does,
 * but Ctrl isn't a click.
 */
export function shouldReplay(press: Press): boolean {
  const { down, up, button, ctrlKey, takesPointer } = press;
  return button === 0 && !ctrlKey && takesPointer && down.pointerId === up.pointerId && isPlainClick(down, up);
}

/** What the board saw of a press in Interact, where the frame takes no pointer and the page hears nothing. */
export type Follow = {
  down: Down;
  up: Down;
  button: number;
  /** Ctrl, Meta, Shift or Alt was held: not a plain click on a link. */
  modified: boolean;
  /** The browser's own, not a script's. */
  trusted: boolean;
};

/** Whether a press is a plain click the person made, which follows a link in the snapshot (`link-at`). */
export function shouldFollow({ down, up, button, modified, trusted }: Follow): boolean {
  return trusted && button === 0 && !modified && down.pointerId === up.pointerId && isPlainClick(down, up);
}
