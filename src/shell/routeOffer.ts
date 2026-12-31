// Where the project's routes couldn't be read, two screens whose addresses differ in one segment may still be one route:
// the panel asks, and only the person's click makes them one (SPEC.md, section 1b).

import type { FrameModel } from '../model/board.ts';
import type { EditPages } from '../model/editPages.ts';
import { draftSlug } from '../shared/drafts.ts';
import { patternBetween } from '../shared/routePatterns.ts';

export interface RouteOffer {
  /** The other screen's page. */
  like: string;
  /** The route both would be on. */
  route: string;
}

const hasDigit = (path: string) => /\d/.test(path);

/** Whether an address can be asked about: the app's own, and on no route yet, nor one kept apart. */
const isOpen = (path: string, pages: EditPages) =>
  draftSlug(path) === null && pages.routeOf(path) === null && pages.apartOf(path) === null;

/** What to ask about a screen's page: one other page, one with a number in it first (`/orders/2`, then `/orders/new`). */
export function routeOffer(frame: FrameModel, frames: readonly FrameModel[], pages: EditPages): RouteOffer | null {
  if (!pages.unread || frame.variant || !isOpen(frame.path, pages)) return null;
  const offers = frames
    .filter((f) => !f.variant && isOpen(f.path, pages))
    .flatMap((f) => {
      const route = patternBetween(frame.path, f.path);
      return route === null ? [] : [{ like: f.path, route }];
    });
  return offers.find((o) => hasDigit(o.like)) ?? offers[0] ?? null;
}
