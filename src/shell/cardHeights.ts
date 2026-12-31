// How tall each note and document card is drawn, as the stage measures them (they grow with their text). Layouts made
// away from the stage, which place screens clear of cards, need them, so the stage keeps them here too.

import type { Heights } from '../model/shapes.ts';

const known: Heights = {};

export const cardHeights = {
  set(id: string, height: number): void {
    known[id] = height;
  },
  /** The heights measured so far, by id. A card not measured yet isn't in it. */
  all(): Heights {
    return { ...known };
  },
};
