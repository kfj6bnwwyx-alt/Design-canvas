// Whether what a screen shows is the app working (SPEC.md, "Last-seen snapshots"): a snapshot is never taken of a page
// whose own load was an error (a 500 while the server is up counts as up everywhere else), of a dev server's error
// overlay, of a framework's error page served as a success, nor of a blank document. The status is the browser's
// (`responseStatus`, Chrome's and Firefox's), else the one the canvas's proxy marked on the inspector's tag.

import { devOverlayShown, frameworkErrorShown } from './devOverlays.ts';
import { blankShape, type PageShape, pageShape } from './pageShape.ts';

export type Broken = 'status' | 'overlay' | 'error-page' | 'blank';

/** The proxy's mark of the page's status, on the inspector's own tag. */
const STATUS_MARK = 'script[data-canvas-inspector][data-page-status]';

/** The HTTP status of the page's own load, as far as anything says; null when nothing does. */
export function navigationStatus(doc: Document): number | null {
  const entry = performance.getEntriesByType?.('navigation')[0] as { responseStatus?: unknown } | undefined;
  const status = entry?.responseStatus;
  if (typeof status === 'number' && status > 0) return status;
  const marked = Number(doc.querySelector(STATUS_MARK)?.getAttribute('data-page-status'));
  return Number.isInteger(marked) && marked > 0 ? marked : null;
}

/** Why the page isn't one to keep a snapshot of, or null when it is. `shape` saves walking the page twice. */
export function brokenPage(
  doc: Document,
  skip?: (el: Element) => boolean,
  shape: PageShape = pageShape(doc, skip),
): Broken | null {
  if ((navigationStatus(doc) ?? 200) >= 400) return 'status';
  if (devOverlayShown(doc)) return 'overlay';
  if (frameworkErrorShown(doc)) return 'error-page';
  return blankShape(shape) ? 'blank' : null;
}
