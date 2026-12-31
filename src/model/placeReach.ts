// Which screens show an edit to a component, and what they're told so that every instance previews: everywhere reaches
// every screen of the edit's group, whatever its page; a list's rows are shown together on the element's own page.

import { reachPlace } from '../shared/componentReach.ts';
import type { TrackedEdit } from './edits.ts';

/** Whether the edit shows on screens of other pages too. */
export const spreads = (t: Pick<TrackedEdit, 'edit'>): boolean =>
  t.edit.componentReach?.reach === 'every' && reachPlace(t.edit) !== null;

/** What a `set-style` for the edit says besides, to a screen that is on the element's page or isn't. */
export function placeFields(t: Pick<TrackedEdit, 'edit'>, onPage: boolean) {
  const place = reachPlace(t.edit);
  const reach = t.edit.componentReach;
  if (place === null || !reach) return {};
  if (reach.reach === 'every') return { alsoAt: place, ...(!onPage && { elsewhere: true as const }) };
  // A row is told from another part of its file by the component's lines: without them it previews alone.
  if (!reach.inList || !onPage || reach.end === undefined) return {};
  return { alsoAt: place, beside: { from: reach.line, to: reach.end } };
}
