// The open shadow roots a page makes, as the early script hears them (shadowWrap.ts), for whoever in the inspector
// needs them: the embed shield (embedShield.ts), the snapshots (shadowWatch.ts) and whoever follows the page's frames
// (ownFrames.ts), each of which is a page with an early script and roots of its own. The control can be taken off a
// window only once, so it's taken here, the first time anyone asks, and each root is told to every listener of its own
// page; one that comes later hears first the roots already made that are still alive, at most `MAX_ROOTS` of them, held
// weakly.

import { MAX_ROOTS, takeRootControl, WeakRoots } from './openRoots.ts';

type Heard = (root: ShadowRoot) => void;

interface PageRoots {
  taken: boolean;
  listeners: Set<Heard>;
  made: WeakRoots;
}

/** By document, as a frame's window stays the same object when another page is loaded in it. */
const pages = new WeakMap<Document, PageRoots>();

function rootsOf(doc: Document): PageRoots {
  const had = pages.get(doc);
  if (had) return had;
  const page = { taken: false, listeners: new Set<Heard>(), made: new WeakRoots(MAX_ROOTS) };
  pages.set(doc, page);
  return page;
}

function tell(fn: Heard, root: ShadowRoot): void {
  try {
    fn(root);
  } catch {
    // One listener's trouble isn't the others'.
  }
}

/**
 * Calls `fn` with each open root the page in `win` has made with `attachShadow`, those made already and those to come,
 * until the function it returns is called.
 */
export function onRootMade(win: Window, fn: Heard): () => void {
  const page = rootsOf(win.document);
  for (const root of page.made.alive()) tell(fn, root);
  page.listeners.add(fn);
  const stop = () => {
    page.listeners.delete(fn);
  };
  if (page.taken) return stop;
  // Looked for again on a later call while it isn't there: it's the early script's to put first.
  const control = takeRootControl(win);
  if (!control) return stop;
  page.taken = true;
  control.take((root) => {
    page.made.add(root);
    for (const listener of page.listeners) tell(listener, root);
  });
  return stop;
}
