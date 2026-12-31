// Where the canvas would write an edit that is only class swaps: asked for the board to say it, and again by the write
// itself (SPEC.md section 6b). Reads only.

import { type SwapRefusal, swapsOf } from '../../src/shared/directSwap.ts';
import type { ComponentReach, Edit } from '../../src/shared/edit.ts';
import { componentsIn } from '../components/exportsOf.ts';
import { readSourceFile } from '../sourceFile.ts';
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
  const answer = planSwap(edit, await searchSource(root, wanted));
  if ('refused' in answer || edit.componentReach?.reach !== 'every') return answer;
  return (await isInComponent(root, edit.componentReach, answer.plan)) ? answer : refusal('everyElsewhere', 1);
}

/** Whether a place is in the component's own lines, as its file has them now: a use of it changes only that one. */
async function isInComponent(root: string, { name, file }: ComponentReach, { file: at, line, hash }: SwapPlan) {
  if (at !== file) return false;
  const read = await readSourceFile(root, file);
  if ('refused' in read || read.hash !== hash) return false;
  return componentsIn(file, read.text).some((c) => c.name === name && line >= c.line && line <= c.end);
}
