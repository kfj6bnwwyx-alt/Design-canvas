// The windows of a page's own frames that the inspector can reach: the page's frames (iframe) of its own origin, in the
// page, in a component's open shadow root and in each other, those there now and those added or loaded again later. A
// key pressed in one never reaches the page's window, so whoever listens for keys (escapeKey.ts) listens in each of
// them too. A frame from another origin can't be reached, and nothing here tries.

import { attempt } from './attempt.ts';
import { openRootsIn } from './openRoots.ts';
import { onRootMade } from './pageRoots.ts';

/** At most this many frames are followed, so a page can't make the watch grow without end. */
export const MAX_FRAMES = 200;

type Tree = Document | ShadowRoot;

/** The window of a frame whose document this page may read, or null (another origin, or no document yet). */
export function reachableWindow(frame: HTMLIFrameElement): Window | null {
  return attempt(() => {
    const win = frame.contentWindow;
    return win?.document ? win : null;
  }, null);
}

/** The frames in `node` and under it, in an open shadow root of it too. */
function framesIn(node: Node): HTMLIFrameElement[] {
  const found: HTMLIFrameElement[] = [];
  const add = (n: Node) => {
    // Not `instanceof`: a node of a frame's document isn't an instance of this window's classes.
    if (n.nodeType === 1 && (n as Element).localName === 'iframe') found.push(n as HTMLIFrameElement);
    if ('querySelectorAll' in n) found.push(...(n as ParentNode).querySelectorAll<HTMLIFrameElement>('iframe'));
  };
  add(node);
  for (const root of openRootsIn(node)) add(root);
  return found;
}

/**
 * Calls `on` with the window of each reachable frame in `doc`, and again for each frame's own frames, whenever one is
 * there or loads again (a new document has none of what was put on the last). `on` returns how to undo what it did.
 * Returns how to stop; that undoes it all.
 */
export function watchOwnFrames(doc: Document, on: (win: Window) => () => void): () => void {
  const held = new Map<HTMLIFrameElement, () => void>();
  const observed = new WeakSet<Tree>();
  const tracked = new WeakSet<HTMLIFrameElement>();
  const stops: Array<() => void> = [];

  const release = (frame: HTMLIFrameElement) => {
    held.get(frame)?.();
    held.delete(frame);
  };

  const attach = (frame: HTMLIFrameElement) => {
    release(frame);
    const win = reachableWindow(frame);
    if (!win || held.size >= MAX_FRAMES) return;
    const off = on(win);
    const inner = watchOwnFrames(win.document, on);
    held.set(frame, () => {
      attempt(inner, undefined);
      attempt(off, undefined);
    });
  };

  const track = (frame: HTMLIFrameElement) => {
    if (tracked.has(frame)) return;
    tracked.add(frame);
    const reload = () => attach(frame);
    frame.addEventListener('load', reload);
    stops.push(() => frame.removeEventListener('load', reload));
    attach(frame);
  };

  const prune = () => {
    for (const frame of [...held.keys()]) if (!frame.isConnected) release(frame);
  };

  const seen = (nodes: Node[]) => {
    for (const node of nodes) {
      for (const frame of framesIn(node)) track(frame);
      for (const root of openRootsIn(node)) observe(root);
    }
  };

  const observe = (tree: Tree) => {
    const View = doc.defaultView;
    const top = 'documentElement' in tree ? tree.documentElement : tree;
    if (observed.has(tree) || !View?.MutationObserver || !top) return;
    observed.add(tree);
    const observer = new View.MutationObserver((records) => {
      prune();
      seen(records.flatMap((r) => [...r.addedNodes]));
    });
    observer.observe(top, { childList: true, subtree: true });
    stops.push(() => observer.disconnect());
    seen([top]);
  };

  observe(doc);
  const win = doc.defaultView;
  if (win) stops.push(onRootMade(win, observe));
  return () => {
    for (const stop of stops.splice(0)) stop();
    for (const frame of [...held.keys()]) release(frame);
  };
}
