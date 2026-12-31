// The words for an edit or a screen on a param route: which route it is, and where the edit does and doesn't show.

import type { FrameModel } from '../model/board.ts';
import type { EditPages } from '../model/editPages.ts';
import type { TrackedEdit } from '../model/edits.ts';

/** What an edit's row says of the route its element is on. */
export interface RouteNotes {
  /** `Route /orders/:id · made on /orders/1`. */
  made: string;
  /** About the route's other addresses on the board. */
  others: string[];
}

const MOST_NAMED = 3;

/** `/orders/2`, `/orders/2 or /orders/3`, or the first three and how many more. */
export function pagesNamed(pages: readonly string[], word: 'and' | 'or'): string {
  const each = [...new Set(pages)];
  if (each.length > MOST_NAMED)
    return `${each.slice(0, MOST_NAMED).join(', ')} ${word} ${each.length - MOST_NAMED} more`;
  return each.length < 2 ? (each[0] ?? '') : `${each.slice(0, -1).join(', ')} ${word} ${each.at(-1)}`;
}

/** The screens on other addresses of the edit's route that share it. */
export const siblingFrames = (t: TrackedEdit, frames: readonly FrameModel[], pages: EditPages): FrameModel[] =>
  frames.filter(
    (f) =>
      (t.group ? f.id === t.group : !f.variant) && !!t.edit.element && pages.isSibling(f.path, t.edit.element.page),
  );

/** The line under an edit's name, for an element on a param route. */
export function madeOn(t: TrackedEdit, pages: EditPages): string | null {
  const page = t.edit.element?.page;
  const route = page === undefined ? null : pages.routeOf(page);
  return route === null ? null : `Route ${route} · made on ${page}`;
}

/** The other addresses that said they have no such element. It isn't lost: another record may simply not show it. */
export function notOnSiblings(
  t: TrackedEdit,
  frames: readonly FrameModel[],
  pages: EditPages,
  status: { connected: Record<string, boolean>; detached: Record<string, Set<string>> },
): string | null {
  const without = siblingFrames(t, frames, pages).filter(
    (f) => status.connected[f.id] && status.detached[f.id]?.has(t.elementId),
  );
  if (!without.length) return null;
  return `Not on ${pagesNamed(
    without.map((f) => f.path),
    'or',
  )}: no element like it there.`;
}

/** The route of a screen's page and whether its edits are shared by it, for the switch that says so; null off a route. */
export function routeSwitch(frame: FrameModel, pages: EditPages): { route: string; shared: boolean } | null {
  // A variant's edits are its own either way.
  if (frame.variant) return null;
  const [route, apart] = [pages.routeOf(frame.path), pages.apartOf(frame.path)];
  if (route !== null) return { route, shared: true };
  return apart === null ? null : { route: apart, shared: false };
}

/** What the screen panel says of its page: the route, and how many screens its edits are shared with. */
export function routeOfScreen(frame: FrameModel, frames: readonly FrameModel[], pages: EditPages): string | null {
  const apart = pages.apartOf(frame.path);
  if (apart !== null) return frame.variant ? `Route ${apart}` : `Route ${apart} · each page has its own edits`;
  const route = pages.routeOf(frame.path);
  if (route === null) return null;
  // A variant's edits are its own.
  const sharing = frame.variant
    ? 0
    : frames.filter((f) => f.id !== frame.id && !f.variant && pages.same(f.path, frame.path)).length;
  const shared = sharing === 1 ? '1 other screen' : `${sharing} other screens`;
  return sharing ? `Route ${route} · edits are shared with ${shared}` : `Route ${route}`;
}
