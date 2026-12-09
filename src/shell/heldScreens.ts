// Which screens have something held still because nobody is using them (src/inspector/idleMotion.ts), for the mark on
// each one's name bar. Only a screen's page says so, and a page could say anything; the worst it can do is show or
// hide its own mark, so it's taken as a yes or no per screen and nothing else.

type Listener = () => void;

export interface HeldScreens {
  isHeld: (frameId: string) => boolean;
  set: (frameId: string, held: boolean) => void;
  subscribe: (listener: Listener) => () => void;
}

export function heldScreensStore(): HeldScreens {
  const held = new Set<string>();
  const listeners = new Set<Listener>();
  return {
    isHeld: (frameId) => held.has(frameId),
    set: (frameId, on) => {
      if (held.has(frameId) === on) return;
      if (on) held.add(frameId);
      else held.delete(frameId);
      for (const l of listeners) l();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The shell's own. */
export const heldScreens = heldScreensStore();
