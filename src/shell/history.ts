/** Past and future states around the present one, for undo and redo. */
export interface History<T> {
  past: T[];
  present: T;
  future: T[];
}

/** How many steps back undo can go. */
const MAX_STEPS = 100;

export const startHistory = <T>(present: T): History<T> => ({ past: [], present, future: [] });

/** A new state: it's what undo goes back from, and whatever had been undone is gone. */
export const record = <T>({ past, present }: History<T>, next: T): History<T> => ({
  past: [...past, present].slice(-MAX_STEPS),
  present: next,
  future: [],
});

export const stepBack = <T>(h: History<T>): History<T> =>
  h.past.length
    ? { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] }
    : h;

export const stepForward = <T>(h: History<T>): History<T> =>
  h.future.length ? { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) } : h;
