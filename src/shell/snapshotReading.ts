// What a screen whose last-seen snapshot can be inspected means for the rest of the board (SPEC.md, "Last-seen
// snapshots"). Plain functions; the registry of frames that feeds them is snapshotWindows.ts.

import type { ShellMessage } from '../shared/protocol.ts';
import type { Selection } from './selection.ts';

/**
 * The screens whose pins can be followed: those whose page is connected, and those whose snapshot can be inspected,
 * which stands in for the page while the app is down. Not for anything else `connected` is for (edits, verification,
 * Claude's marks): a snapshot takes no edit and shows nothing of what Claude is doing.
 */
export function pinnable(
  connected: Record<string, boolean>,
  reading: Record<string, boolean>,
): Record<string, boolean> {
  const ids = Object.keys(reading).filter((id) => reading[id] && !connected[id]);
  return ids.length ? { ...connected, ...Object.fromEntries(ids.map((id) => [id, true])) } : connected;
}

/** How long a pick made on a snapshot that has gone waits for the live page to load and take it, in ms. */
export const LEFT_GRACE = 10_000;

/**
 * Whether a selection was made on a screen's snapshot that has since gone, with no live page taking its place: the
 * box that showed it was the snapshot's, and its values were never the live page's.
 */
export function leftOnSnapshot(selection: Selection | null, reading: Record<string, boolean>): string | null {
  return selection?.kind === 'element' && selection.snapshot && !reading[selection.frameId] ? selection.frameId : null;
}

/**
 * What to tell a screen's live page, once it has loaded, so that an element picked on its snapshot is selected there
 * too: the anchor the pick recorded, the same one a comment's pin finds its element by. Null for any other selection.
 */
export function carryOver(selection: Selection | null, frameId: string): ShellMessage | null {
  if (selection?.kind !== 'element' || !selection.snapshot || selection.frameId !== frameId) return null;
  const { selector, text, html } = selection.el;
  return { type: 'select-anchored', selector, text, html };
}
