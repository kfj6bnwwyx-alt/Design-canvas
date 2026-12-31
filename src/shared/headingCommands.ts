// Claude putting a heading on the board over MCP (add_heading): what it is put beside, as add_note's, with a heading's
// own sides. The request itself is `src/model/headingRequest.ts`.

import { NEAR_AND_POINT, type Near, parseNearBy } from './noteCommands.ts';

/**
 * Which side of the thing a heading goes: to its right, below it, to its LEFT (a row's name, which grows leftward away
 * from the row) or ABOVE it (clear of a screen's label). A note has only the first two.
 */
export const HEADING_SIDES = ['right', 'below', 'left', 'above'] as const;
export type HeadingSide = (typeof HEADING_SIDES)[number];

/** What a heading is put beside: a screen, a note or a document's card, as a note's is. */
export type HeadingNear = Near<HeadingSide>;

export { NEAR_AND_POINT };

export const parseHeadingNear = (v: unknown): HeadingNear | null => parseNearBy(v, HEADING_SIDES);
