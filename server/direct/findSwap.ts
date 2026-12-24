// Where the canvas would write an edit that is only class swaps, for the board to say before anyone asks for it, and for
// the write itself, which looks again (SPEC.md section 6b). Reads only.

import { type DirectAnswer, type SwapRefusal, swapsOf } from '../../src/shared/directSwap.ts';
import type { Edit } from '../../src/shared/edit.ts';
import { wantedOf } from './candidates.ts';
import { searchSource } from './sourceSearch.ts';
import { planSwap, refusal, type SwapPlan } from './swapPlan.ts';

/** Where to write an edit, when there is certainly just one place, or why the edit is Claude's. */
export async function planFor(root: string, edit: Edit): Promise<{ plan: SwapPlan } | SwapRefusal> {
  const direct = swapsOf(edit);
  if ('refused' in direct) return refusal(direct.refused);
  const { classes = '', html = '', text = '' } = edit.element ?? {};
  const wanted = wantedOf(
    { classes, html, text },
    direct.swaps.map((s) => s.from),
  );
  return planSwap(edit, await searchSource(root, wanted));
}

/** The place an edit's classes are written, for a person to read, or why the edit is Claude's. */
export async function findSwap(root: string, edit: Edit): Promise<DirectAnswer> {
  const answer = await planFor(root, edit);
  if ('refused' in answer) return answer;
  const { file, line, swaps } = answer.plan;
  return { found: { file, line, swaps: swaps.map(({ from, to }) => ({ from, to })) } };
}
