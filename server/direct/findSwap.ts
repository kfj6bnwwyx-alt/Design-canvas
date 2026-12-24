// Where the canvas would write an edit that is only class swaps, for the board to say before anyone asks for it
// (SPEC.md section 6b). Reads only.

import { type DirectAnswer, swapsOf } from '../../src/shared/directSwap.ts';
import type { Edit } from '../../src/shared/edit.ts';
import { searchSource } from './sourceSearch.ts';
import { planSwap, refusal } from './swapPlan.ts';

/** The place an edit's classes are written, when there is certainly just one, or why the edit is Claude's. */
export async function findSwap(root: string, edit: Edit): Promise<DirectAnswer> {
  const direct = swapsOf(edit);
  if ('refused' in direct) return refusal(direct.refused);
  const classes = (edit.element?.classes ?? '').split(/\s+/).filter(Boolean);
  const answer = planSwap(edit, await searchSource(root, classes, direct.swaps));
  if ('refused' in answer) return answer;
  return { found: { file: answer.plan.file, line: answer.plan.line, swaps: direct.swaps } };
}
