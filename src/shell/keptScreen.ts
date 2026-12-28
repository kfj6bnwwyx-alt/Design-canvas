// The screen the Layers tab stays on when the element selected in it goes by itself (its page loads again, the app draws
// it afresh). Nothing is selected then, and the screen isn't selected either: ⌫ would delete it.

import { frameOfSelection, type Selection } from './selection.ts';

/** What is kept after an element in `frameId` went by itself: that screen, if that element was what was selected. */
export function keptAfterGone(kept: string | null, selection: Selection | null, frameId: string): string | null {
  return selection?.kind === 'element' && selection.frameId === frameId ? frameId : kept;
}

/** What is still kept: nothing once anything is selected or the screen has left the board (no frames: not read yet). */
export function stillKept(
  kept: string | null,
  selection: Selection | null,
  frames: readonly { id: string }[] | undefined,
): string | null {
  if (selection) return null;
  return frames && !frames.some((f) => f.id === kept) ? null : kept;
}

/** The screen the Layers tab is of. */
export const tabScreenId = (selection: Selection | null, kept: string | null): string | null =>
  selection ? frameOfSelection(selection) : kept;
