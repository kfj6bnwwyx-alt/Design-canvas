// Why a screen must stay a live page whatever its snapshot shows (resting.ts takes the answer as `needsPage`): what
// the snapshot wouldn't show or the canvas still has to do in the page. Plain functions over what the board holds.

import type { FrameModel } from '../model/board.ts';
import { type EditPages, NO_ROUTES } from '../model/editPages.ts';
import type { TrackedEdit } from '../model/edits.ts';
import { spreads } from '../model/placeReach.ts';
import { draftSlug } from '../shared/drafts.ts';

export interface Needs {
  frames: readonly FrameModel[];
  /** Every edit the board tracks, sent or not, verified or not. */
  edits: readonly TrackedEdit[];
  /** Whether a screen's page said it has no instance of the component an edit goes to. */
  hasNone?: (t: TrackedEdit, f: FrameModel) => boolean;
  /** Which addresses are one page for edits; each is its own without it. */
  pages?: EditPages;
  /** Screens Claude is working in, as `useWorking` says (the value is the element, or null for the whole screen). */
  working: Readonly<Record<string, string | null>>;
  /** Screens showing a dialog's height. */
  layered: Readonly<Record<string, boolean>>;
  /** The screen a comment is open on, if any. */
  commentOn: string | null;
  /**
   * When an edit was first seen verified (in the app's source, and checked), or null. With `snapshotAt`, a verified edit
   * stops needing the page once a snapshot of the screen was taken after that.
   */
  verifiedAt?: (t: Pick<TrackedEdit, 'group' | 'edit'>) => number | null;
  /** When the last-seen snapshot of the screen's page at its width was taken, if there is one. */
  snapshotAt?: (f: FrameModel) => number | null;
}

/** Whether the screen's snapshot was taken after the edit was verified, so it shows what the source now has. */
function snapshotShowsIt(t: Pick<TrackedEdit, 'group' | 'edit'>, f: FrameModel, n: Needs): boolean {
  const verified = n.verifiedAt?.(t) ?? null;
  const taken = n.snapshotAt?.(f) ?? null;
  return verified !== null && taken !== null && taken >= verified;
}

/**
 * Whether an edit's changes show on this screen: its variant, or the ordinary screens for a shared edit. A token's edit
 * shows on every screen, and a snapshot is taken without it.
 */
export function editShows(
  t: Pick<TrackedEdit, 'group' | 'edit'>,
  f: FrameModel,
  pages: EditPages = NO_ROUTES,
): boolean {
  if (t.edit.token) return true;
  if (!t.edit.element) return false;
  const inGroup = t.group ? f.id === t.group : !f.variant;
  return inGroup && (spreads(t) || pages.same(f.path, t.edit.element.page));
}

/** Whether it has nothing to show of a change to a component everywhere: on another page, which has no instance. */
const showsNone = (t: TrackedEdit, f: FrameModel, { hasNone, pages = NO_ROUTES }: Needs): boolean =>
  spreads(t) && !pages.same(f.path, t.edit.element?.page ?? '') && !!hasNone?.(t, f);

/** A screen being compared: a variant, an option, or what they were made from. */
function compared(f: FrameModel, frames: readonly FrameModel[]): boolean {
  return !!f.variant || !!f.optionOf || frames.some((o) => o.variant?.of === f.id || o.optionOf === f.id);
}

/** Why a screen needs its live page, or null. */
export function needsPageBecause(f: FrameModel, n: Needs): string | null {
  if (draftSlug(f.path)) return 'a draft, which has no snapshot';
  if (compared(f, n.frames)) return 'compared with another version';
  if (n.edits.some((t) => editShows(t, f, n.pages) && !snapshotShowsIt(t, f, n) && !showsNone(t, f, n)))
    return 'an edit shows on it or is being checked';
  if (Object.hasOwn(n.working, f.id)) return 'Claude is working in it';
  if (Object.hasOwn(n.layered, f.id) && n.layered[f.id]) return 'a dialog is open in it';
  if (n.commentOn === f.id) return 'a comment is open on it';
  return null;
}

/** The ids of the screens that need their live page. */
export function screensNeedingPage(n: Needs): Set<string> {
  return new Set(n.frames.filter((f) => needsPageBecause(f, n) !== null).map((f) => f.id));
}
