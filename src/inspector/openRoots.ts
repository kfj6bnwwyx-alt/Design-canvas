// The open shadow roots of a page: a component's own tree, which a sheet adopted by the document doesn't style, so the
// embed shield (embedShield.ts) adopts its sheet into each of them too. Closed roots can't be reached from outside.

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
  const own = node instanceof Element ? [node] : [];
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
