// Where a heading stands on screen far out. Its point is its top left at its own size; as its type grows past that
// size (the floor, headings.ts) it grows upward from where its bottom edge was, so it doesn't run down over the screen
// it labels. A screen's name keeps its size on screen above the screen, so a heading put close over one is also raised
// clear of it. The sizes are `restHeight` and `liftAt` (headings.ts); Headings.css draws the same, with the name's room
// written for each zoom (zoomStyle.ts).

import { type FrameModel, type Heading, sizeOf } from './board.ts';
import { headingBox, restHeight } from './headings.ts';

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

/** What Headings.css needs of one heading. */
export const standVars = (h: Pick<Heading, 'size' | 'sub'>, gap: number | undefined): Record<string, string> => ({
  '--rest': `${restHeight(h)}px`,
  ...(gap !== undefined && { '--gap': `${gap}px` }),
});
