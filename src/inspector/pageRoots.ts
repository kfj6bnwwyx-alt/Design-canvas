// The open shadow roots the page makes, as the early script hears them (shadowWrap.ts), for whoever in the inspector
// needs them: the embed shield (embedShield.ts) and the snapshots (shadowWatch.ts). The control can be taken off the
// window only once, so it's taken here, the first time anyone asks, and each root is told to every listener; one that
// comes later hears first the roots already made that are still alive, at most `MAX_ROOTS` of them, held weakly.

import { MAX_ROOTS, takeRootControl, WeakRoots } from './openRoots.ts';

type Heard = (root: ShadowRoot) => void;

let taken = false;
const listeners = new Set<Heard>();
const made = new WeakRoots(MAX_ROOTS);

function tell(fn: Heard, root: ShadowRoot): void {
  try {
    fn(root);
  } catch {
    // One listener's trouble isn't the others'.
  }
}

/**
 * Calls `fn` with each open root the page has made with `attachShadow`, those made already and those to come, until
 * the function it returns is called.
 */
export function onRootMade(win: Window, fn: Heard): () => void {
  for (const root of made.alive()) tell(fn, root);
  listeners.add(fn);
  const stop = () => {
    listeners.delete(fn);
  };
  if (taken) return stop;
  // Looked for again on a later call while it isn't there: it's the early script's to put first.
  const control = takeRootControl(win);
  if (!control) return stop;
  taken = true;
  control.take((root) => {
    made.add(root);
    for (const listener of listeners) tell(listener, root);
  });
  return stop;
}
