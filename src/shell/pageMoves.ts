// A page that moves itself (a login check that redirects, a link someone followed in Interact) isn't something a
// person did, so it isn't a step of undo's, and undo never replays it by loading pages again. The screen's address is
// put right in every step of the history instead, the way a measured fit is (placed.ts): a step that had the screen
// where it was has it where it is now. The Page field is different: setting it is a step, and undoing it goes back to
// the address before.

import type { Board } from './board.ts';

/** A step's board with one screen's address changed from `from` to `to`, wherever the step had it at `from`. */
export const pageMovedSnapshot =
  (frameId: string, from: string, to: string) =>
  <S extends { board: Board }>(s: S): S => {
    const moves = (f: { id: string; path: string }) => f.id === frameId && f.path === from;
    if (!s.board.frames.some(moves)) return s;
    return { ...s, board: { ...s.board, frames: s.board.frames.map((f) => (moves(f) ? { ...f, path: to } : f)) } };
  };
