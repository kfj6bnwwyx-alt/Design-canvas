// Why a screen must stay a live page whatever its snapshot shows (resting.ts takes the answer as `needsPage`): what
// the snapshot wouldn't show or the canvas still has to do in the page. Plain functions over what the board holds.

import { draftSlug } from '../shared/drafts.ts';
import { samePage } from '../shared/paths.ts';
import type { FrameModel } from './board.ts';
import type { TrackedEdit } from './edits.ts';

export interface Needs {
  frames: readonly FrameModel[];
  /** Every edit the board tracks, sent or not, verified or not. */
  edits: readonly Pick<TrackedEdit, 'group' | 'edit'>[];
  /** Screens Claude is working in, as `useWorking` says (the value is the element, or null for the whole screen). */
  working: Readonly<Record<string, string | null>>;
  /** Screens showing a dialog's height. */
  layered: Readonly<Record<string, boolean>>;
  /** The screen a comment is open on, if any. */
  commentOn: string | null;
}

/**
 * Whether an edit's changes show on this screen: its variant, or the ordinary screens for a shared edit. A token's edit
 * shows on every screen, and a snapshot is taken without it.
 */
function editShows(t: Pick<TrackedEdit, 'group' | 'edit'>, f: FrameModel): boolean {
  if (t.edit.token) return true;
  if (!t.edit.element) return false;
  const inGroup = t.group ? f.id === t.group : !f.variant;
  return inGroup && samePage(f.path, t.edit.element.page);
}

/** A screen being compared: a variant, an option, or what they were made from. */
function compared(f: FrameModel, frames: readonly FrameModel[]): boolean {
  return !!f.variant || !!f.optionOf || frames.some((o) => o.variant?.of === f.id || o.optionOf === f.id);
}

/** Why a screen needs its live page, or null. */
export function needsPageBecause(f: FrameModel, n: Needs): string | null {
  if (draftSlug(f.path)) return 'a draft, which has no snapshot';
  if (compared(f, n.frames)) return 'compared with another version';
  if (n.edits.some((t) => editShows(t, f))) return 'an edit shows on it or is being checked';
  if (Object.hasOwn(n.working, f.id)) return 'Claude is working in it';
  if (Object.hasOwn(n.layered, f.id) && n.layered[f.id]) return 'a dialog is open in it';
  if (n.commentOn === f.id) return 'a comment is open on it';
  return null;
}

/** The ids of the screens that need their live page. */
export function screensNeedingPage(n: Needs): Set<string> {
  return new Set(n.frames.filter((f) => needsPageBecause(f, n) !== null).map((f) => f.id));
}
