// The open shadow roots of a page: a component's own tree, which a sheet adopted by the document doesn't style, so the
// embed shield (embedShield.ts) adopts its sheet into each of them too. Closed roots can't be reached from outside.

import { ROOTS_KEY, type RootControl } from './shadowWrap.ts';

/** At most this many roots are taken, so a page can't make the walk without end. */
export const MAX_ROOTS = 2000;

/** The open shadow roots in and under `node`, and those inside them, in the page's order. */
export function openRootsIn(node: Node, limit = MAX_ROOTS): ShadowRoot[] {
  const found: ShadowRoot[] = [];
  const pending: Node[] = [node];
  while (pending.length && found.length < limit) {
    const at = pending.shift() as Node;
    for (const el of elementsIn(at)) {
      if (!el.shadowRoot || found.length >= limit) continue;
      found.push(el.shadowRoot);
      pending.push(el.shadowRoot);
    }
  }
  return found;
}

function elementsIn(node: Node): Element[] {
  // Not `instanceof`: an element of a frame's document isn't an instance of this window's class.
  const own = node.nodeType === Node.ELEMENT_NODE ? [node as Element] : [];
  const below = 'querySelectorAll' in node ? [...(node as ParentNode).querySelectorAll('*')] : [];
  return [...own, ...below];
}

/** Calls `found` with the open shadow roots in whatever is added to the page from now on. */
export function watchOpenRoots(doc: Document, found: (roots: ShadowRoot[]) => void): () => void {
  const View = doc.defaultView;
  if (!View?.MutationObserver) return () => {};
  const observer = new View.MutationObserver((records) => {
    const roots = records.flatMap((r) =>
      [...r.addedNodes].flatMap((n) => (n instanceof Element ? openRootsIn(n) : [])),
    );
    if (roots.length) found(roots);
  });
  observer.observe(doc.documentElement, { childList: true, subtree: true });
  return () => observer.disconnect();
}

/** The early script's control (shadowWrap.ts), taken off the window, or null where there's none. */
export function takeRootControl(win: Window): RootControl | null {
  try {
    const found: unknown = Reflect.get(win, ROOTS_KEY);
    Reflect.deleteProperty(win, ROOTS_KEY);
    const take = typeof found === 'object' && found !== null ? Reflect.get(found, 'take') : undefined;
    return typeof take === 'function' ? (found as RootControl) : null;
  } catch {
    return null;
  }
}

/**
 * Shadow roots held weakly, so a page that makes and drops components all the time doesn't have them kept alive here,
 * and at most `limit` of them: when full, roots no longer in the page go first, then new ones are turned away. A root
 * let go while still alive is passed to `dropped` (to take off what was put there) and can be taken again later.
 */
export class WeakRoots {
  private refs: WeakRef<ShadowRoot>[] = [];
  private readonly seen = new WeakSet<ShadowRoot>();

  constructor(
    private readonly limit = MAX_ROOTS,
    private readonly dropped: (root: ShadowRoot) => void = () => {},
  ) {}

  get size(): number {
    return this.refs.length;
  }

  /** Whether `root` is new here and was taken. */
  add(root: ShadowRoot): boolean {
    if (this.seen.has(root)) return false;
    if (this.refs.length >= this.limit) this.prune((r) => r.host.isConnected);
    if (this.refs.length >= this.limit) return false;
    this.seen.add(root);
    this.refs.push(new WeakRef(root));
    return true;
  }

  /** The roots still alive, dropping those that aren't. */
  *alive(): Generator<ShadowRoot> {
    this.prune(() => true);
    for (const ref of this.refs) {
      const root = ref.deref();
      if (root) yield root;
    }
  }

  private prune(keep: (root: ShadowRoot) => boolean): void {
    this.refs = this.refs.filter((ref) => {
      const root = ref.deref();
      if (root && keep(root)) return true;
      if (root) {
        this.seen.delete(root);
        this.dropped(root);
      }
      return false;
    });
  }
}
