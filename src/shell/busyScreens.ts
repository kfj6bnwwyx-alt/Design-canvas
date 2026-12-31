// Screens the board is using on its own account, which count as in use (src/inspector/inUse.ts): a loop held still
// there would leave what is measured different from what a person sees, so Claude working on the whole screen, or
// checking an edit in it after it was applied, lets the page run.

import type { FrameModel } from '../model/board.ts';
import { sendState } from '../model/editSending.ts';
import type { TrackedEdit } from '../model/edits.ts';
import type { Edit } from '../shared/edit.ts';
import { type Check, plan } from './verify.ts';

type Plan = (t: TrackedEdit, frames: FrameModel[], connected: Record<string, boolean>) => Check[] | null;

/** The screens each applied edit is being checked in (`plan`): none for one with no screen to be checked in yet. */
export function verifyingScreens(
  edits: TrackedEdit[],
  sent: Record<string, Edit>,
  frames: FrameModel[],
  connected: Record<string, boolean>,
  planFor: Plan = plan,
): Set<string> {
  const ids = new Set<string>();
  for (const t of edits) {
    if (sendState(t, sent[t.edit.id]) !== 'applied') continue;
    for (const check of planFor(t, frames, connected) ?? []) ids.add(check.frameId);
  }
  return ids;
}

/** Every screen the board is using: Claude on the whole of it (a mark with no element), or an edit checked in it. */
export function busyScreens(marks: Record<string, string | null>, verifying: Set<string>): Set<string> {
  const whole = Object.entries(marks)
    .filter(([, selector]) => selector === null)
    .map(([id]) => id);
  return new Set([...whole, ...verifying]);
}
