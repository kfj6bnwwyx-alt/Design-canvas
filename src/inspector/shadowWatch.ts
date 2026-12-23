// What a snapshot follows inside open shadow roots (SPEC.md, "Last-seen snapshots"): the page's observer watches each
// root as well as the document, so a component's page (lit) is taken again when what it shows changes. Roots are those
// in the page as it starts, those the page makes with `attachShadow` (pageRoots.ts), and those in what's added to the
// document or a watched root (a declarative one); at most `MAX_ROOTS`, held weakly.

import { MAX_ROOTS, openRootsIn, WeakRoots } from './openRoots.ts';
import { onRootMade } from './pageRoots.ts';

export class ShadowWatch {
  private readonly roots = new WeakRoots(MAX_ROOTS);
  private unlisten = () => {};

  constructor(
    private readonly observer: MutationObserver,
    private readonly init: MutationObserverInit,
    /** Told of each root as it's taken, to watch for more than changes. */
    private readonly taken: (root: ShadowRoot) => void = () => {},
  ) {}

  /** The roots followed that are still in the page. */
  open(): ShadowRoot[] {
    return [...this.roots.alive()].filter((root) => root.host.isConnected);
  }

  /** Watch the roots in `doc` now and those the page makes from now on. */
  start(doc: Document): void {
    const win = doc.defaultView;
    if (win) this.unlisten = onRootMade(win, (root) => this.watch([root]));
    this.watch(openRootsIn(doc));
  }

  /** Stop hearing of new roots. The observer is its owner's to disconnect. */
  stop(): void {
    this.unlisten();
  }

  /** Watch the roots in what `records` added. */
  added(records: MutationRecord[]): void {
    for (const record of records)
      for (const node of record.addedNodes) if (node.nodeType === Node.ELEMENT_NODE) this.watch(openRootsIn(node));
  }

  private watch(roots: ShadowRoot[]): void {
    for (const root of roots) {
      if (!this.roots.add(root)) continue;
      this.observer.observe(root, this.init);
      this.taken(root);
    }
  }
}
