// A link clicked in a last-seen snapshot (SPEC.md, "Last-seen snapshots"): the page is only a copy, so the link goes
// nowhere in it, and its address is told to the board, which decides whether there is a snapshot of that page to show
// instead (src/shell/snapshotLinks.ts). In Interact the snapshot's frame takes no pointer (the board keeps it, so a
// wheel or a drag moves the board), so the click is the board's: it sees a plain click on the screen, checks it is the
// person's, and asks the inspector what link is at that point (`link-at`). The page's own script never runs in a snapshot.

import type { InspectorMessage } from '../shared/protocol.ts';

/**
 * A served snapshot's links have no address of their own (the server turns `href` into `data-off-href`, which keeps the
 * address the page had, in full), so a click goes nowhere on its own account.
 */
const LINK = 'a[data-off-href], a[href]';

/** Where the link an element is in leads, if it is in one. */
export function linkOf(el: Element | null | undefined): string | null {
  const link = el?.closest?.(LINK);
  if (!(link instanceof HTMLAnchorElement)) return null;
  return link.getAttribute('data-off-href') ?? link.href;
}

/** Tell the board of the link at a point of the page, if there is one. */
export function reportLinkAt(
  send: (msg: InspectorMessage) => void,
  x: number,
  y: number,
  doc: Pick<Document, 'elementFromPoint'> = document,
): void {
  const url = linkOf(doc.elementFromPoint(x, y));
  if (url) send({ type: 'link-clicked', url });
}
