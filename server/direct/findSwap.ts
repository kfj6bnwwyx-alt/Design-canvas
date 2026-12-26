// Where the canvas would write an edit that is only class swaps: asked for the board to say it, and again by the write
// itself (SPEC.md section 6b). Reads only.

import { type SwapRefusal, swapsOf } from '../../src/shared/directSwap.ts';
import type { Edit } from '../../src/shared/edit.ts';
import { wantedOf } from './candidates.ts';
import { searchSource } from './sourceSearch.ts';
import { planSwap, refusal, type SwapPlan } from './swapPlan.ts';

/** Where to write an edit, when there is certainly just one place, or why the edit is Claude's. */
export async function planFor(root: string, edit: Edit): Promise<{ plan: SwapPlan } | SwapRefusal> {
  const direct = swapsOf(edit);
  if ('refused' in direct) return refusal(direct.refused);
  const { classes = '', html = '', text = '', source = null } = edit.element ?? {};
  const wanted = wantedOf(
    { classes, html, text, source },
    direct.swaps.map((s) => s.from),
  );
  return planSwap(edit, await searchSource(root, wanted));
}
