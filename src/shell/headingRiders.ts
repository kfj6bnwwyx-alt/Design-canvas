// Headings that name screens, carried along when the screens are laid out again (Tidy up, `arrange_screens`). Which
// screens a heading names is read from where things stand at the moment of the move, never saved: a heading level with
// a screen just to its right names that screen's row, and one just over a screen names the group below it. A heading
// that names nothing that clearly stays where it is.

import { type FrameModel, type Heading, sizeOf } from './board.ts';
import type { Size } from './camera.ts';
import { headingBox } from './headings.ts';
import { type Box, LABEL_SPACE } from './viewport.ts';

/** How far a heading may be from the screen it names, in world px: about two rows' gap. */
export const NAMING_REACH = 400;
/** A heading may touch what it names by this much and still be beside it rather than over it. */
const TOUCH = 2;

type Sizes = Record<string, Size>;

/**
 * A heading riding with a screen. `left`: it names the row `frame` is in and sits left of that row's first screen;
 * `above`: it names the group `frame` leads and sits over it. `dx` and `dy` are its place from the screen's corner (from
 * the row's left edge for `left`), and `box` its box from its own place.
 */
export interface Rider {
  id: string;
  frame: string;
  kind: 'left' | 'above';
  dx: number;
  dy: number;
  box: Box;
}

interface Candidate {
  frame: FrameModel;
  kind: Rider['kind'];
  gap: number;
  off: number;
}

/** A screen the heading's box is left of and level with, within reach. */
function leftOf(box: Box, f: FrameModel, sizes: Sizes): Candidate | null {
  const { height } = sizeOf(f, sizes);
  const gap = f.x - (box.x + box.width);
  const middle = box.y + box.height / 2;
  if (gap < -TOUCH || gap > NAMING_REACH) return null;
  if (middle < f.y - LABEL_SPACE || middle > f.y + height) return null;
  return { frame: f, kind: 'left', gap, off: Math.abs(box.y - f.y) };
}

/** A screen the heading's box is directly over, within reach. */
function over(box: Box, f: FrameModel, sizes: Sizes): Candidate | null {
  const { width } = sizeOf(f, sizes);
  const gap = f.y - LABEL_SPACE - (box.y + box.height);
  if (gap < -TOUCH || gap > NAMING_REACH) return null;
  if (box.x + box.width <= f.x || box.x >= f.x + width) return null;
  return { frame: f, kind: 'above', gap, off: Math.abs(box.x - f.x) };
}

const nearer = (a: Candidate, b: Candidate) => a.gap - b.gap || a.off - b.off || (a.kind === 'left' ? -1 : 1);

/** The screen a heading names, or null when it names none clearly. */
function named(h: Heading, frames: FrameModel[], sizes: Sizes): Candidate | null {
  const box = headingBox(h);
  const found = frames.flatMap((f) => [leftOf(box, f, sizes), over(box, f, sizes)].filter((c) => c !== null));
  return found.sort(nearer)[0] ?? null;
}

/** The left edge of the row `f` is in, among `frames`: the screens level with it on its left, unbroken. */
function rowLeft(f: FrameModel, frames: FrameModel[], sizes: Sizes): number {
  const level = frames.filter((o) => o.y < f.y + sizeOf(f, sizes).height && f.y < o.y + sizeOf(o, sizes).height);
  return Math.min(f.x, ...level.filter((o) => o.x <= f.x).map((o) => o.x));
}

/** The headings among `headings` that name some of `frames`, as they stand now. */
export function ridersOf(headings: Heading[] = [], frames: FrameModel[], sizes: Sizes = {}): Rider[] {
  return headings.flatMap((h) => {
    const c = named(h, frames, sizes);
    if (!c) return [];
    const fromX = c.kind === 'left' ? rowLeft(c.frame, frames, sizes) : c.frame.x;
    const box = headingBox(h);
    return [
      {
        id: h.id,
        frame: c.frame.id,
        kind: c.kind,
        dx: h.x - fromX,
        dy: h.y - c.frame.y,
        box: { ...box, x: box.x - h.x, y: box.y - h.y },
      },
    ];
  });
}

/** Where a laid-out row's screen is: its x, and its row's top and left edge. */
export interface RowPlace {
  x: number;
  top: number;
  left: number;
}

/** A rider's place once its screen is at `at`. */
export function riderAt(r: Rider, at: RowPlace): { x: number; y: number } {
  return { x: (r.kind === 'left' ? at.left : at.x) + r.dx, y: at.top + r.dy };
}

/** A rider's box from its row's top (`top` 0), for keeping rows apart and clear of what they go around. */
export function riderBox(r: Rider, at: Omit<RowPlace, 'top'>): Box {
  const { x, y } = riderAt(r, { ...at, top: 0 });
  return { ...r.box, x: x + r.box.x, y: y + r.box.y };
}

/** `headings` with the riders put where `placeOf` says, the rest as they were. */
export function withRidersAt(
  headings: Heading[] | undefined,
  placed: Map<string, { x: number; y: number }>,
): Heading[] | undefined {
  if (!headings || !placed.size) return headings;
  return headings.map((h) => {
    const at = placed.get(h.id);
    return at ? { ...h, ...at } : h;
  });
}
