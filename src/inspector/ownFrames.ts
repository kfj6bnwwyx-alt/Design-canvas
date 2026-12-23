// The windows of a page's own frames that the inspector can reach: the page's frames (iframe) of its own origin, in the
// page, in a component's open shadow root and in each other, those there now and those added or loaded again later. A
// key pressed in one never reaches the page's window, so whoever listens for keys (escapeKey.ts) listens in each of
// them too. A frame from another origin can't be reached, and nothing here tries.

import { attempt } from './attempt.ts';
import { observerFor } from './docObserver.ts';
import { openRootsIn } from './openRoots.ts';
import { onRootMade } from './pageRoots.ts';

/** At most this many frames are followed, so a page can't make the watch grow without end. */
const MAX_FRAMES = 200;

type Tree = Document | ShadowRoot;

/** The window of a frame whose document this page may read, or null (another origin, or no document yet). */
function reachableWindow(frame: HTMLIFrameElement): Window | null {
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
 * The frames followed in one document. `observe` is an arrow property because it's handed to `onRootMade` to be called
 * later; the rest are only called as methods.
 */
class OwnFrames {
  private readonly held = new Map<HTMLIFrameElement, () => void>();
  private readonly observed = new WeakSet<Tree>();
  private readonly tracked = new WeakSet<HTMLIFrameElement>();
  private readonly stops: Array<() => void> = [];

  constructor(
    private readonly doc: Document,
    private readonly on: (win: Window) => () => void,
  ) {}

  /** Follow the document's frames, and those of any shadow root made in it later. Returns how to stop. */
  start(): () => void {
    this.observe(this.doc);
    const win = this.doc.defaultView;
    if (win) this.stops.push(onRootMade(win, this.observe));
    return () => {
      for (const stop of this.stops.splice(0)) stop();
      for (const frame of [...this.held.keys()]) this.release(frame);
    };
  }

  private release(frame: HTMLIFrameElement) {
    this.held.get(frame)?.();
    this.held.delete(frame);
  }

  private attach(frame: HTMLIFrameElement) {
    this.release(frame);
    const win = reachableWindow(frame);
    if (!win || this.held.size >= MAX_FRAMES) return;
    const off = this.on(win);
    const inner = watchOwnFrames(win.document, this.on);
    this.held.set(frame, () => {
      attempt(inner, undefined);
      attempt(off, undefined);
    });
  }

  private track(frame: HTMLIFrameElement) {
    if (this.tracked.has(frame)) return;
    this.tracked.add(frame);
    const reload = () => this.attach(frame);
    frame.addEventListener('load', reload);
    this.stops.push(() => frame.removeEventListener('load', reload));
    this.attach(frame);
  }

  private prune() {
    for (const frame of [...this.held.keys()]) if (!frame.isConnected) this.release(frame);
  }

  private seen(nodes: Node[]) {
    for (const node of nodes) {
      for (const frame of framesIn(node)) this.track(frame);
      for (const root of openRootsIn(node)) this.observe(root);
    }
  }

  readonly observe = (tree: Tree) => {
    const top = 'documentElement' in tree ? tree.documentElement : tree;
    if (this.observed.has(tree) || !top) return;
    const observer = observerFor(this.doc, (records) => {
      this.prune();
      this.seen(records.flatMap((r) => [...r.addedNodes]));
    });
    if (!observer) return;
    this.observed.add(tree);
    observer.observe(top, { childList: true, subtree: true });
    this.stops.push(() => observer.disconnect());
    this.seen([top]);
  };
}

/**
 * Calls `on` with the window of each reachable frame in `doc`, and again for each frame's own frames, whenever one is
 * there or loads again (a new document has none of what was put on the last). `on` returns how to undo what it did.
 * Returns how to stop; that undoes it all.
 */
export function watchOwnFrames(doc: Document, on: (win: Window) => () => void): () => void {
  return new OwnFrames(doc, on).start();
}
