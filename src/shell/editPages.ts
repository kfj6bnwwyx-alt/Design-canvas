// Which addresses are one page for edits (SPEC.md, section 1b): the same page, or two addresses of one param route the
// project's code names (shared/routePatterns.ts). It is worked out each time from the routes read, so an edit only ever
// keeps the address it was made on, and with no routes read every address is its own page.

import { draftSlug } from '../shared/drafts.ts';
import { pageKey, samePage } from '../shared/paths.ts';
import { apartAt, type KnownRoutes, routeAt, sameRoute } from '../shared/routePatterns.ts';

export interface EditPages {
  /** Whether an edit made on one of these addresses shows on the other. */
  same: (a: string, b: string) => boolean;
  /** Whether they are two addresses of one route, so each shows a record of its own. */
  isSibling: (a: string, b: string) => boolean;
  /** The param route an address is on (`/orders/:id`), or null. */
  routeOf: (address: string) => string | null;
  /** The param route an address is on that the person keeps apart: its addresses share nothing. Null for any other. */
  apartOf: (address: string) => string | null;
  /** What makes a page its own for edits: the same for two addresses of one route. */
  keyOf: (address: string) => string;
  /** The project's routes couldn't be read, so the person may be asked whether two addresses are one (routeOffer.ts). */
  unread?: true;
}

/** Every address is its own page: no routes were read, or none has a param. */
export const NO_ROUTES: EditPages = {
  same: samePage,
  isSibling: () => false,
  routeOf: () => null,
  apartOf: () => null,
  keyOf: pageKey,
};

export function editPagesFor(known: KnownRoutes): EditPages {
  if (!known.patterns.length) return known.unread ? { ...NO_ROUTES, unread: true } : NO_ROUTES;
  // A draft's address is the canvas's own, whatever the app's routes would make of it.
  const isSibling = (a: string, b: string) =>
    !samePage(a, b) && draftSlug(a) === null && draftSlug(b) === null && sameRoute(known, a, b);
  return {
    same: (a, b) => samePage(a, b) || isSibling(a, b),
    isSibling,
    routeOf: (address) => (draftSlug(address) === null ? (routeAt(known, address)?.route ?? null) : null),
    keyOf: (address) => (draftSlug(address) === null ? routeAt(known, address)?.key : null) ?? pageKey(address),
    apartOf: (address) => (draftSlug(address) === null ? apartAt(known, address) : null),
    ...(known.unread && { unread: true }),
  };
}
