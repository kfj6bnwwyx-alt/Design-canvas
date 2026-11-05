import type { InspectorMessage } from '../shared/protocol.ts';

const MAX_LINKS = 100;
/** Client-rendered pages draw their links after they load. */
const LATE = 1500;

/** The paths this page links to on its own site. */
export function pageLinks(doc: Document, origin: string): string[] {
  const links = new Set<string>();
  for (const a of doc.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    if (a.origin === origin) links.add(a.pathname + a.search);
    if (links.size >= MAX_LINKS) break;
  }
  return [...links];
}

/** Say what the page links to, so the canvas can suggest those pages. Sent only when there's something new to say. */
export function reportLinks(send: (msg: InspectorMessage) => void): () => void {
  let last = '';
  const report = () => {
    const links = pageLinks(document, location.origin);
    const said = links.join('\n');
    if (said === last) return;
    last = said;
    send({ type: 'page-links', links });
  };
  return () => {
    report();
    setTimeout(report, LATE);
  };
}
