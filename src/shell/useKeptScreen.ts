import { useState } from 'react';
import type { FrameModel } from '../model/board.ts';
import { keptAfterGone, stillKept } from './keptScreen.ts';
import type { SelectionApi } from './useSelection.ts';

/**
 * The Layers tab's screen to keep (keptScreen.ts), heard from the selection itself: `elementGone` is an element going by
 * itself, `clearSelection` the person letting go (Esc, a click on the board). Use the selection returned, so both are.
 */
export function useKeptScreen(base: SelectionApi, frames: readonly FrameModel[] | undefined) {
  const [held, setKept] = useState<string | null>(null);
  const kept = stillKept(held, base.selection, frames);
  // Forgotten for good: what is selected next, or a screen brought back by undo, must not find it again.
  if (kept !== held) setKept(kept);
  const selection: SelectionApi = {
    ...base,
    elementGone: (frameId) => {
      setKept((now) => keptAfterGone(now, base.selection, frameId));
      base.elementGone(frameId);
    },
    clearSelection: () => {
      setKept(null);
      base.clearSelection();
    },
  };
  return { selection, kept };
}
