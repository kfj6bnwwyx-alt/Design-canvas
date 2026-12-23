// Where a heading stands on screen far out. Its point is its top left at its own size; as its type grows past that
// size (the floor, headings.ts) it grows upward from where its bottom edge was, so it doesn't run down over the screen
// it labels. A screen's name keeps its size on screen above the screen, so a heading put close over one is also raised
// clear of it. Rather than cover what is above it, it goes down where there is room, and otherwise stops growing. The
// sizes are `restHeight`, `liftAt`, `dropAt` and `cappedFont` (headings.ts); Headings.css draws the same, with what depends on the zoom written for each
// (zoomStyle.ts).

import { type Board, type FrameModel, type Heading, NOTE_OVERHANG, NOTE_TILTED, sizeOf } from './board.ts';
import { lineEm } from './headingMeasure.ts';
import { fitFont, headingBox, type Room, restHeight, SUB_RATIO } from './headings.ts';
import { DOC_HEIGHT } from './shapes.ts';
import type { Box } from './viewport.ts';

/** For each heading that stands over a screen, the room between its bottom edge and the nearest one's top. */
export function gapsOverScreens(headings: Heading[] = [], frames: FrameModel[] = []): Record<string, number> {
  const gaps: Record<string, number> = {};
  for (const h of headings) {
    const box = headingBox(h);
    const bottom = h.y + restHeight(h);
    const below = frames.flatMap((f) => {
      const over = box.x < f.x + sizeOf(f, {}).width && f.x < box.x + box.width;
      return over && f.y >= bottom ? [f.y - bottom] : [];
    });
    if (below.length) gaps[h.id] = Math.min(...below);
  }
  return gaps;
}

/** How one heading stands: its room over a screen (`gap`), and to what is above it. */
export interface Stand extends Room {
  gap?: number;
}

export type Stands = Record<string, Stand>;

/** What a heading stands among. */
type Around = Pick<Board, 'headings' | 'frames' | 'notes' | 'docs'>;

const boxesOf = ({ frames, notes, docs }: Around): Box[] => [
  ...frames.map((f) => ({ x: f.x, y: f.y, ...sizeOf(f, {}) })),
  // A note is tilted, so it takes a little more than its size.
  ...notes.map((n) => ({ x: n.x - NOTE_OVERHANG.x, y: n.y - NOTE_OVERHANG.y, ...NOTE_TILTED })),
  ...(docs ?? []).map((d) => ({ x: d.x, y: d.y, width: d.width, height: DOC_HEIGHT })),
];

/**
 * The type a heading would need to reach `box` sideways, growing from its point: 0 where it is over or under it
 * already, null where it grows away from it.
 */
function reachTo(h: Heading, box: Box): number | null {
  const em = Math.max(lineEm(h.text), h.sub ? lineEm(h.sub, 'sub') * SUB_RATIO : 0, 0.01);
  const [near, far] =
    h.align === 'right' ? [h.x - (box.x + box.width), h.x - box.x] : [box.x - h.x, box.x + box.width - h.x];
  return far <= 0 ? null : Math.max(0, near / em);
}

/**
 * Of what ends above the heading's point, the one that stops its type soonest: not until it is both as wide as the way
 * to it and as tall as the room to it, what is free `under` it included.
 */
function roomAbove(h: Heading, boxes: Box[], under: number): Room | null {
  let found: (Required<Pick<Room, 'room' | 'reach'>> & { stops: number }) | null = null;
  for (const box of boxes) {
    const reach = box.y + box.height <= h.y ? reachTo(h, box) : null;
    if (reach === null) continue;
    const room = h.y + restHeight(h) - (box.y + box.height);
    const stops = Math.max(reach, fitFont(room + under, !!h.sub, 1));
    if (!found || stops < found.stops) found = { room, reach, stops };
  }
  return found && { room: found.room, reach: found.reach, under };
}

/** Further than any heading grows: nothing is under it. */
const OPEN = 10_000_000;

/**
 * How far down from its bottom edge a heading may go: to the nearest thing under it that it could reach. Over a screen
 * (`gap`) it stays put, since that screen's name is there.
 */
function roomUnder(h: Heading, boxes: Box[], gap: number | undefined): number {
  if (gap !== undefined) return 0;
  const bottom = h.y + restHeight(h);
  const tops = boxes.flatMap((box) =>
    box.y + box.height > h.y && reachTo(h, box) !== null ? [Math.max(0, box.y - bottom)] : [],
  );
  return Math.min(OPEN, ...tops);
}

/** How each heading that stands over a screen, or under anything, stands. */
export function standsOf(around: Around): Stands {
  const gaps = gapsOverScreens(around.headings, around.frames);
  const boxes = boxesOf(around);
  const stands: Stands = {};
  for (const h of around.headings ?? []) {
    const gap = gaps[h.id];
    const above = roomAbove(h, boxes, roomUnder(h, boxes, gap));
    if (gap !== undefined || above) stands[h.id] = { ...(gap !== undefined && { gap }), ...above };
  }
  return stands;
}

/** What Headings.css needs of one heading. */
export const standVars = (h: Pick<Heading, 'size' | 'sub'>, at: Stand): Record<string, string> => ({
  '--rest': `${restHeight(h)}px`,
  ...(at.gap !== undefined && { '--gap': `${at.gap}px` }),
  ...(at.room !== undefined && {
    '--room': `${at.room}px`,
    '--under': `${at.under ?? 0}px`,
    '--reach': `${at.reach ?? 0}px`,
  }),
});
