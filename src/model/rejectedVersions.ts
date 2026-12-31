// Versions of a page that weren't chosen: sent along with the one that was, as context Claude can see.
import type { Edit, RejectedVersion } from '../shared/edit.ts';
import type { EditPages } from './editPages.ts';
import { onPage, type TrackedEdit } from './edits.ts';

/** The most that go along: enough to see what was turned down, not a second copy of the page. */
export const MAX_REJECTED = 20;

/** What was turned down on this page: its edits marked not chosen, each named after the version it came from. */
export function rejectedFor(
  edits: TrackedEdit[],
  page: string,
  variantName: (group: string) => string | undefined,
  pages?: EditPages,
): RejectedVersion[] {
  return edits
    .filter((t) => t.notChosen && onPage(t, page, pages))
    .slice(0, MAX_REJECTED)
    .map((t) => ({
      variant: t.group ? (variantName(t.group) ?? 'Variant') : 'Original',
      selector: t.edit.element?.selector ?? '',
      changes: t.edit.changes,
    }));
}

/** The payload with what was turned down on its page attached to each edit: a token's is about no page, so it has none. */
export function withRejected(payload: Edit[], rejected: RejectedVersion[]): Edit[] {
  return rejected.length ? payload.map((e) => (e.token ? e : { ...e, rejected })) : payload;
}
