// Which boards may switch on the inspector that only reads (view.ts). A published board has no proxy to write a
// port into the tag, so the tag names the boards itself: `data-canvas-board` holds origins, or `self` for the
// place this page is served from, as a published draft's board is.

import { SAME_SITE } from '../shared/published.ts';

/** An http(s) origin, as the browser writes it; null for anything more (a path, a query) or else (`*`, `null`). */
function asOrigin(token: string): string | null {
  if (!URL.canParse(token)) return null;
  const u = new URL(token);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  if (u.username || u.password || u.search || u.hash || u.pathname !== '/') return null;
  return u.origin;
}

/** The origin of a page's address; "null" for one with none (`file:`, `about:`), which matches nothing. */
const ownOrigin = (pageUrl: string): string => (URL.canParse(pageUrl) ? new URL(pageUrl).origin : 'null');

/**
 * The origins a tag's `data-canvas-board` names, `self` read from this page's own URL. Null, so nothing switches on,
 * when the value is missing, empty, or has anything in it that isn't an origin: a typo shouldn't quietly trust less
 * or more than was meant. The URL, not `self.origin`: a published draft runs in a sandbox without
 * `allow-same-origin`, where the document's origin is opaque ("null") but its address is still the board's.
 */
export function boardOrigins(attribute: string | null | undefined, pageUrl: string): string[] | null {
  const tokens = (attribute ?? '').split(/\s+/).filter(Boolean);
  if (!tokens.length) return null;
  const origins: string[] = [];
  for (const token of tokens) {
    const origin = asOrigin(token === SAME_SITE ? ownOrigin(pageUrl) : token);
    if (!origin) return null;
    origins.push(origin);
  }
  return origins;
}

/** Whether a message's origin is one of the boards named. An opaque origin is never one. */
export function isBoardOrigin(origin: string, boards: readonly string[]): boolean {
  return origin !== 'null' && boards.includes(origin);
}
