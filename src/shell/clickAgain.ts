// The line a screen shows when the click that chose it couldn't reach a frame from another site (frameReplay.ts). One at
// a time, gone on the next press anywhere or after a few seconds. View state only.

export interface Spot {
  x: number;
  y: number;
}

export const CLICK_AGAIN_TEXT = 'Click again to use this';
export const CLICK_AGAIN_MS = 3000;

type Listener = () => void;

export function clickAgainStore(target: () => EventTarget = () => window) {
  let shown: { frameId: string; at: Spot } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<Listener>();
  const set = (next: typeof shown) => {
    shown = next;
    for (const l of listeners) l();
  };
  /** A press on the board's own page is heard here; one in a screen's page is told by its inspector. */
  const press = () => {
    if (!shown) return;
    clearTimeout(timer);
    target().removeEventListener('pointerdown', press, true);
    set(null);
  };
  return {
    at: (frameId: string): Spot | null => (shown?.frameId === frameId ? shown.at : null),
    press,
    /** What a screen's page says: show the line at `at`, or take its own away. */
    say: (frameId: string, at: Spot | null) => {
      if (!at) {
        if (shown?.frameId === frameId) press();
        return;
      }
      press();
      set({ frameId, at });
      target().addEventListener('pointerdown', press, true);
      timer = setTimeout(press, CLICK_AGAIN_MS);
    },
    subscribe: (listener: Listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The shell's own. */
export const clickAgain = clickAgainStore();
