// Which cards and notes this tab un-hid from Claude, for the server to tell a deliberate un-hide from a tab that never
// heard of the hide (`keepSavedHidden`, SPEC.md phase 9). Only what the board this tab built on had hidden can be named.

import type { Board } from '../model/board.ts';
import { docsOf } from '../model/boardChanges.ts';

const KEPT = 200;

type Hideable = { id: string; hiddenFromAI?: boolean };
const hideable = (b: Board): Hideable[] => [...docsOf(b), ...b.notes];

/** The ids hidden in `base` that `sent` has unhidden, bounded. Empty when there is no board this tab built on. */
export function unhiddenIds(base: Board | null, sent: Board): string[] {
  if (!base) return [];
  const hiddenThen = new Set(
    hideable(base)
      .filter((i) => i.hiddenFromAI === true)
      .map((i) => i.id),
  );
  return hideable(sent)
    .filter((i) => i.hiddenFromAI !== true && hiddenThen.has(i.id))
    .map((i) => i.id)
    .slice(0, KEPT);
}
