// Which screens have their page's window made a little taller than the screen (screenWatch.ts), to see whether the page
// sizes itself to it. Only FrameView draws it, and hides the extra.

type Listener = () => void;

export interface Nudges {
  /** How many px taller the window is than the screen, 0 for none. */
  get: (frameId: string) => number;
  set: (frameId: string, px: number) => void;
  subscribe: (listener: Listener) => () => void;
}

export function nudgesStore(): Nudges {
  const nudges = new Map<string, number>();
  const listeners = new Set<Listener>();
  return {
    get: (frameId) => nudges.get(frameId) ?? 0,
    set: (frameId, px) => {
      if ((nudges.get(frameId) ?? 0) === px) return;
      if (px > 0) nudges.set(frameId, px);
      else nudges.delete(frameId);
      for (const l of listeners) l();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The shell's own. */
export const nudges = nudgesStore();

/** The style that makes an iframe `px` taller than its screen without showing it: the extra is clipped off the bottom. */
export function nudgeStyle(px: number): { height: string; clipPath: string } | undefined {
  if (px <= 0) return undefined;
  return { height: `calc(100% + ${px}px)`, clipPath: `inset(0 0 ${px}px 0)` };
}
