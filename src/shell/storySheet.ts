// Stories laid out as a sheet: a row to each component, its states side by side under a heading with its name. Which
// component a screen is in is read from its path (shared/stories.ts) and never saved.

import type { Board, FrameModel, Heading } from '../model/board.ts';
import { newHeading, withFrame, withHeading } from '../model/boardChanges.ts';
import { MAX_HEADINGS } from '../model/boardParse.ts';
import { obstaclesFor } from '../model/freeSpace.ts';
import { headingBox, MAX_HEADING_TEXT, oneLine } from '../model/headings.ts';
import type { Heights } from '../model/shapes.ts';
import { type Box, LABEL_SPACE, type Size } from '../model/viewport.ts';
import { MAX_SCREENS } from '../shared/proposal.ts';
import { componentKey } from '../shared/stories.ts';
import type { NewScreen } from './addPages.ts';
import { arrangeWith, newScreensAt } from './boardArrange.ts';
import type { Rider } from './headingRiders.ts';
import type { Riding } from './placed.ts';

export interface StoryScreen extends NewScreen {
  /** The component's title, for its heading. */
  title: string;
}

export interface StorySheet {
  frames: FrameModel[];
  headings: Heading[];
  /** Where the grid was laid from, and the headings it carries: what laying it out again needs (placed.ts). */
  origin: { x: number; y: number };
  riding: Riding;
}

/** Between a heading and the names of the screens under it. */
const HEADING_GAP = 16;

/** How far above its row's first screen a sheet's heading starts: over the screen's name and the gap. */
const headingRise = (height: number) => LABEL_SPACE + HEADING_GAP + height;

/** What a heading over `frame` takes of the board above it, for bringing a sheet into view with its headings. */
export function headingRoom(frame: FrameModel): Box {
  const height = headingRise(headingBox(newHeading(0, 0, { text: 'H', size: 's' })).height);
  return { x: frame.x, y: frame.y - height, width: 1, height };
}

/** A component's heading over `first`, and how it rides with that screen when the sheet is laid out again. */
function headingOver(first: FrameModel, text: string): { heading: Heading; rider: Rider } {
  const heading = newHeading(first.x, 0, { text, size: 's' });
  const box = headingBox(heading);
  const dy = -headingRise(box.height);
  const rider: Rider = {
    id: heading.id,
    frame: first.id,
    kind: 'above',
    dx: 0,
    dy,
    box: { x: 0, y: 0, width: box.width, height: box.height },
  };
  return { heading, rider };
}

/** The leftmost new screen of each component that the board has no story of yet, and the title it goes by. */
function newComponents(b: Board, frames: FrameModel[], screens: StoryScreen[]) {
  const named = new Set(b.frames.map((f) => componentKey(f.path)));
  const found = new Map<string, { first: FrameModel; title: string }>();
  // `newScreensAt` makes a frame for each screen and keeps their order, so `screens[i]` is what `frames[i]` was made of.
  frames.forEach((frame, i) => {
    const key = componentKey(frame.path);
    if (key === null || named.has(key)) return;
    const was = found.get(key);
    if (!was) found.set(key, { first: frame, title: oneLine(screens[i].title, MAX_HEADING_TEXT) });
    else if (frame.x < was.first.x) was.first = frame;
  });
  return [...found.values()].filter((c) => c.title);
}

/** New story screens as a block of their own (`newScreensAt`), as many as fit, with a heading over each new row. */
export function storySheet(
  b: Board,
  sizes: Record<string, Size>,
  screens: StoryScreen[],
  heights: Heights = {},
): StorySheet {
  const wanted = screens.slice(0, Math.max(0, MAX_SCREENS - b.frames.length));
  if (!wanted.length) return { frames: [], headings: [], origin: { x: 0, y: 0 }, riding: { riders: [], at: {} } };
  const { frames, origin } = newScreensAt(b, sizes, wanted, heights);
  const room = Math.max(0, MAX_HEADINGS - (b.headings?.length ?? 0));
  const made = newComponents(b, frames, wanted)
    .slice(0, room)
    .map((c) => headingOver(c.first, c.title));
  const riders = made.map((m) => m.rider);
  // Laid out again with the headings, so that the rows leave room for them.
  const obstacles = obstaclesFor(b, sizes, heights, new Set());
  const out = arrangeWith(frames, sizes, { by: 'page' }, { obstacles, origin, riders });
  return {
    frames: out.frames,
    headings: made.map(({ heading }) => ({ ...heading, ...out.headings.get(heading.id) })),
    origin,
    riding: { riders, at: Object.fromEntries(out.headings) },
  };
}

/** The board with a sheet's screens and headings on it: one change, so one step of undo's. */
export const withStorySheet = (b: Board, sheet: StorySheet): Board =>
  sheet.headings.reduce(withHeading, sheet.frames.reduce(withFrame, b));
