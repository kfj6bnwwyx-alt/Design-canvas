// Whether what a screen shows is the app working (SPEC.md, "Last-seen snapshots"): a snapshot is never taken of a page
// whose own load was a server error (a 500 while the server is up counts as up everywhere else), of a dev server's
// error overlay, of a framework's error page served as a success, of an error state the page marks itself
// (`data-canvas-error`), nor of a blank document. The status is the browser's
// (`responseStatus`), else the one the canvas's proxy marked on the inspector's tag, and it holds only while the page
// is at the address it loaded: a client-side navigation away from a 404 shows another page. A 4xx is left to the
// server, which keeps a designed not-found page but not one replacing a good snapshot (`server/pageStatuses.ts`).

import { declaredErrorShown, devOverlayShown, frameworkErrorShown } from './devOverlays.ts';
import { blankShape, type PageShape, pageShape } from './pageShape.ts';

type Broken = 'status' | 'overlay' | 'error-page' | 'blank';

/** The proxy's mark of the page's status, on the inspector's own tag. */
const STATUS_MARK = 'script[data-canvas-inspector][data-page-status]';

/** Where the page was as the inspector loaded, for the proxy's mark where the browser has no entry. */
const LOADED_AT = typeof location === 'undefined' ? '' : location.href;

const withoutHash = (url: string) => url.split('#')[0];

type NavigationEntry = { responseStatus?: unknown; name?: unknown } | undefined;

const navigationEntry = () => performance.getEntriesByType?.('navigation')[0] as NavigationEntry;

/** The page is still at the address it loaded, not gone elsewhere in itself (`history.pushState`). */
function atLoadAddress(entry: NavigationEntry): boolean {
  const loaded = typeof entry?.name === 'string' && entry.name ? entry.name : LOADED_AT;
  return withoutHash(loaded) === withoutHash(location.href);
}

/**
 * The status the page's own load got, for its snapshot to carry (`page-snapshot`): what the browser or the proxy's mark
 * says, else a success, since the proxy marks every error it serves to a screen (server/inject.ts); null once the page
 * has gone elsewhere in itself, where its load says nothing of what it shows. Made up by a page, it harms only its own
 * snapshot: the server takes the worse of it and its own record.
 */
export function loadStatus(doc: Document): number | null {
  return atLoadAddress(navigationEntry()) ? (navigationStatus(doc) ?? 200) : null;
}

/**
 * The HTTP status of the page's own load, as far as anything says, while it's still at that load's address; null when
 * nothing says or it has gone elsewhere (`history.pushState`).
 */
export function navigationStatus(doc: Document): number | null {
  const entry = navigationEntry();
  if (!atLoadAddress(entry)) return null;
  const status = entry?.responseStatus;
  if (typeof status === 'number' && status > 0) return status;
  const marked = Number(doc.querySelector(STATUS_MARK)?.getAttribute('data-page-status'));
  return Number.isInteger(marked) && marked > 0 ? marked : null;
}

/**
 * Why the page isn't one to keep a snapshot of, or null when it is. `shape` saves walking the page twice; the page is
 * walked only once nothing cheaper has decided.
 */
export function brokenPage(doc: Document, skip?: (el: Element) => boolean, shape?: PageShape): Broken | null {
  if ((navigationStatus(doc) ?? 200) >= 500) return 'status';
  if (devOverlayShown(doc)) return 'overlay';
  if (frameworkErrorShown(doc) || declaredErrorShown(doc)) return 'error-page';
  return blankShape(shape ?? pageShape(doc, skip)) ? 'blank' : null;
}
