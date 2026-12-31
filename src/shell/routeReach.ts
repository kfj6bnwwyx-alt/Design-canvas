// What Claude is told of an edit on a param route (SPEC.md, section 5): the route, and the other addresses of it on the
// board where the element was found, so that it changes the route's component and never one record's page.

import type { FrameModel } from '../model/board.ts';
import type { Edit } from '../shared/edit.ts';
import { MAX_ALSO_ON } from '../shared/routePatterns.ts';
import type { EditPages } from './editPages.ts';

/** A screen on another address of an edit's route, to be asked whether it has the element. */
export interface Sibling {
  frameId: string;
  page: string;
}

/** Edits on their way to Claude, each with the param route its page is on. */
export const withRoute = (edits: Edit[], pages: EditPages): Edit[] =>
  edits.map((e) => {
    const route = e.element ? pages.routeOf(e.element.page) : null;
    return e.element && route !== null ? { ...e, element: { ...e.element, route } } : e;
  });

/** The screens to ask, one for each other address of the edit's route, ten at most. A variant's edit shows on it alone. */
export function siblingsToAsk(
  e: Edit,
  group: string,
  frames: readonly FrameModel[],
  connected: Record<string, boolean>,
  pages: EditPages,
): Sibling[] {
  const page = e.element?.page;
  if (page === undefined || group) return [];
  const byPage = new Map<string, Sibling>();
  for (const f of frames) {
    if (f.variant || !connected[f.id] || byPage.has(f.path) || !pages.isSibling(f.path, page)) continue;
    byPage.set(f.path, { frameId: f.id, page: f.path });
  }
  return [...byPage.values()].slice(0, MAX_ALSO_ON);
}

/** The edit with the other addresses its element was found on; none named where there are none. */
export const withAlsoOn = (e: Edit, found: string[]): Edit =>
  e.element && found.length ? { ...e, element: { ...e.element, alsoOn: found } } : e;
