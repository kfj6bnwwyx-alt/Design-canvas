// A link clicked in a last-seen snapshot (SPEC.md, "Last-seen snapshots"): the page is only a copy, so the link goes
// nowhere in it, and its address is told to the board, which decides whether there is a snapshot of that page to show
// instead (src/shell/snapshotLinks.ts). Only a real click in Interact, on a link, with no key held: a script's own
// `click()` is no click of the person's, and a snapshot carries no script of the page's anyway.

import type { InspectMode, InspectorMessage } from '../shared/protocol.ts';

/**
 * A served snapshot's links have no address of their own (the server turns `href` into `data-off-href`, which keeps the
 * address the page had, in full), so a click goes nowhere on its own account.
 */
const LINK = 'a[data-off-href], a[href]';

/** Where the link a click was on leads, if the person chose to follow it plainly. */
export function clickedLink(e: MouseEvent): string | null {
  if (!e.isTrusted || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return null;
  const link = (e.target as Element | null)?.closest?.(LINK);
  if (!(link instanceof HTMLAnchorElement)) return null;
  return link.getAttribute('data-off-href') ?? link.href;
}

/** Tell the board of links clicked in Interact, and keep them from going anywhere. Returns a way to stop. */
export function reportLinkClicks(
  send: (msg: InspectorMessage) => void,
  mode: () => InspectMode,
  doc: Document = document,
): () => void {
  const onClick = (e: MouseEvent) => {
    if (mode() !== 'interact') return;
    const url = clickedLink(e);
    if (!url) return;
    e.preventDefault();
    send({ type: 'link-clicked', url });
  };
  doc.addEventListener('click', onClick, true);
  return () => doc.removeEventListener('click', onClick, true);
}
