// A new token that is verified while no page uses it yet isn't in what the pages serve (Tailwind 4 leaves an unused one
// out of its build), and only the canvas's preview shows it. Where a picture wears an edit that uses it, the picture
// takes the token too: `screenshot_page` and `canvas publish --unsent-edits`. Plain functions.

import { shownByPreview } from '../src/model/addedCheck.ts';
import type { TrackedEdit } from '../src/model/edits.ts';
import { pointsOnlyAt } from '../src/model/tokenEdits.ts';
import type { Edit } from '../src/shared/edit.ts';

const uses = (t: TrackedEdit, name: string): boolean =>
  pointsOnlyAt(t, name) || t.edit.changes.some((c) => c.token === name);

/** The verified, unused new tokens that `worn` uses, straight or through one that points at another. */
export function borrowedTokens(
  tracked: readonly TrackedEdit[],
  sent: (id: string) => Edit | undefined,
  worn: readonly TrackedEdit[],
): TrackedEdit[] {
  const unused = tracked.filter((t) => shownByPreview(t, sent(t.edit.id), () => false));
  const borrowed = new Set<TrackedEdit>();
  // What is borrowed may use another: a set takes in what is added to it while it is gone through.
  const users = new Set(worn);
  for (const user of users) {
    for (const t of unused) {
      const name = t.edit.token?.name;
      if (name === undefined || !uses(user, name)) continue;
      borrowed.add(t);
      users.add(t);
    }
  }
  return tracked.filter((t) => borrowed.has(t) && !worn.includes(t));
}
