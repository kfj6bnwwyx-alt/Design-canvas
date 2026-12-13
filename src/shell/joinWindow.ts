/**
 * The stretch in which what Claude does to the board is one step to undo: a document and the note about it, sent a
 * moment apart, are one thing to take back. Any press, undo or other change of a person's ends it.
 */
export const JOIN = 3000;

export interface JoinWindow {
  /** Whether a change Claude makes now joins the step already open. */
  isOpen: (now: number) => boolean;
  /** Keep it open for a while longer, from `now`. */
  extend: (now: number) => void;
  /** How long until it's over, 0 when it is. */
  remaining: (now: number) => number;
  close: () => void;
}

export function joinWindow(): JoinWindow {
  let until = 0;
  return {
    isOpen: (now) => now < until,
    extend: (now) => {
      until = now + JOIN;
    },
    remaining: (now) => Math.max(0, until - now),
    close: () => {
      until = 0;
    },
  };
}
