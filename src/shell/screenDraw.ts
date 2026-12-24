// A screen being drawn on the board with the Draw tool, and the rectangle waiting to be told what it shows. Kept
// outside the board, as a drag is (itemDrag.ts): nothing is saved, and undo knows of it only to cancel it.

import type { Drawn } from './drawnSize.ts';

export type Pending =
  /** Under the pointer; `why` it can't be added there, if it can't. */
  | { phase: 'drawing'; drawn: Drawn; why: string | null }
  /** Let go somewhere it can go: the form is open. */
  | { phase: 'chosen'; drawn: Drawn };

interface ScreenDraw {
  /** A press with the tool: `stop` stops following the pointer. Whatever was pending is dropped. */
  begin: (stop: () => void) => void;
  change: (drawn: Drawn & { tooSmall: boolean }, why: string | null) => void;
  /** The pointer's up: what was drawn waits for its page, unless it was too small or had nowhere to go. */
  release: () => void;
  /** Undo or Esc: drop it, drag and all. Whether there was anything. */
  cancel: () => boolean;
  /** Drop what's pending, the drag being over already. */
  clear: () => void;
  pending: () => Pending | null;
  subscribe: (listener: () => void) => () => void;
}

export function screenDrawStore(): ScreenDraw {
  let stop: (() => void) | null = null;
  let pending: Pending | null = null;
  const listeners = new Set<() => void>();
  const set = (next: Pending | null) => {
    if (next === pending) return;
    pending = next;
    for (const l of listeners) l();
  };
  const drop = () => {
    stop = null;
    set(null);
  };
  return {
    begin: (following) => {
      stop?.();
      drop();
      stop = following;
    },
    change: ({ tooSmall, ...drawn }, why) => {
      if (stop) set(tooSmall ? null : { phase: 'drawing', drawn, why });
    },
    release: () => {
      stop = null;
      set(pending?.phase === 'drawing' && !pending.why ? { phase: 'chosen', drawn: pending.drawn } : null);
    },
    cancel: () => {
      const had = !!stop || !!pending;
      stop?.();
      drop();
      return had;
    },
    clear: drop,
    pending: () => pending,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The shell's own. */
export const screenDraw = screenDrawStore();
