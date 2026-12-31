// Things on the board as outlines: which one is at a point, and where their sides are.
import { type Board, NOTE_ANGLE, NOTE_SIZE, type Side, sizeOf } from './board.ts';
import type { Size } from './viewport.ts';

export interface Point {
  x: number;
  y: number;
}

/** A thing's outline: `angle` (degrees) turns it about its centre. */
export interface Shape extends Point, Size {
  angle: number;
}

/** Measured heights of notes and documents' cards, which grow with their text. */
export type Heights = Record<string, number>;

/** A document card's height before it's been measured. */
export const DOC_HEIGHT = 220;

function rotate(p: Point, about: Point, degrees: number): Point {
  const r = (degrees * Math.PI) / 180;
  const dx = p.x - about.x;
  const dy = p.y - about.y;
  return {
    x: about.x + dx * Math.cos(r) - dy * Math.sin(r),
    y: about.y + dx * Math.sin(r) + dy * Math.cos(r),
  };
}

export const centerOf = (s: Shape): Point => ({ x: s.x + s.width / 2, y: s.y + s.height / 2 });

export function shapeOf(board: Board, id: string, sizes: Record<string, Size>, heights: Heights): Shape | null {
  const note = board.notes.find((n) => n.id === id);
  if (note) {
    const height = heights[id] ?? NOTE_SIZE.height;
    return { x: note.x, y: note.y, width: NOTE_SIZE.width, height, angle: NOTE_ANGLE };
  }
  const doc = board.docs?.find((d) => d.id === id);
  if (doc) return { x: doc.x, y: doc.y, width: doc.width, height: heights[id] ?? DOC_HEIGHT, angle: 0 };
  const frame = board.frames.find((f) => f.id === id);
  return frame ? { x: frame.x, y: frame.y, ...sizeOf(frame, sizes), angle: 0 } : null;
}

function contains(s: Shape, p: Point): boolean {
  const c = centerOf(s);
  const local = rotate(p, c, -s.angle);
  return Math.abs(local.x - c.x) <= s.width / 2 && Math.abs(local.y - c.y) <= s.height / 2;
}

/** The topmost thing at a world point, in drawing order: notes, then documents, then screens. */
export function itemAt(board: Board, p: Point, sizes: Record<string, Size>, heights: Heights): string | null {
  const ids = [...board.notes, ...(board.docs ?? []), ...board.frames].map((i) => i.id);
  return (
    ids.find((id) => {
      const s = shapeOf(board, id, sizes, heights);
      return s && contains(s, p);
    }) ?? null
  );
}

/** The middle of one of the shape's sides. */
export function sidePoint(s: Shape, side: Side): Point {
  const c = centerOf(s);
  const local = {
    top: { x: c.x, y: s.y },
    right: { x: s.x + s.width, y: c.y },
    bottom: { x: c.x, y: s.y + s.height },
    left: { x: s.x, y: c.y },
  }[side];
  return rotate(local, c, s.angle);
}

/** The side a point is closest to: where a line let go on a thing attaches. */
export function nearestSide(s: Shape, p: Point): Side {
  const c = centerOf(s);
  const local = rotate(p, c, -s.angle);
  const across = s.width / 2 - Math.abs(local.x - c.x);
  const along = s.height / 2 - Math.abs(local.y - c.y);
  if (across < along) return local.x < c.x ? 'left' : 'right';
  return local.y < c.y ? 'top' : 'bottom';
}

/**
 * The side a line let go at `p` attaches to: the nearest, or none in the middle
 * of the thing, which leaves it to whichever side faces the other end.
 */
export function sideAt(s: Shape, p: Point): Side | undefined {
  const c = centerOf(s);
  const local = rotate(p, c, -s.angle);
  if (Math.abs(local.x - c.x) < s.width / 4 && Math.abs(local.y - c.y) < s.height / 4) return undefined;
  return nearestSide(s, p);
}

/** The side that faces a point. */
export function facingSide(s: Shape, toward: Point): Side {
  const c = centerOf(s);
  const local = rotate(toward, c, -s.angle);
  const dx = (local.x - c.x) / s.width;
  const dy = (local.y - c.y) / s.height;
  if (Math.abs(dx) >= Math.abs(dy)) return dx < 0 ? 'left' : 'right';
  return dy < 0 ? 'top' : 'bottom';
}
