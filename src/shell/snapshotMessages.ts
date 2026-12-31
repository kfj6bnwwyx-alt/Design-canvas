// What a screen's snapshot may say to the board, and what the live page may say meanwhile (SPEC.md, "Last-seen
// snapshots"). A snapshot is inspected by the inspector that only reads, which runs in a sandbox with an origin of
// its own: the browser calls it "null", which any sandboxed page has, so the board goes by the window a message came
// from (`snapshotWindows.ts`) and names it `SNAPSHOT_FROM` instead of an origin.

import type { InspectorMessage, ShellMessage } from '../shared/protocol.ts';
import { isReadingMessage } from '../shared/viewMessages.ts';

type Type = InspectorMessage['type'];

/** The `from` of a message that came from a screen's snapshot: not an origin, so no check for one takes it for one. */
export const SNAPSHOT_FROM = 'snapshot';

/**
 * What a snapshot's inspector may say: pointing, picking, commenting and following pins, and the gestures that go to the
 * board. Not what a page's own load means (its address, title, height, links, text or a snapshot of it), which a
 * snapshot would only say about itself: a list of what's allowed, so a message added later is left out until it's added.
 */
const FROM_SNAPSHOT: ReadonlySet<Type> = new Set<Type>([
  'selected',
  'deselected',
  'pointer-over',
  'context-menu',
  'wheel',
  'wheel-kept',
  'shortcut',
  'pan-by',
  'pan-key',
  'comment-at',
  'pin-rects',
  'pressed',
  'keyed',
  'escaped',
  'link-clicked',
]);

/** Taken from both, whichever the screen is showing: the count says which it came from (similarCounts.ts). */
const FROM_EITHER: ReadonlySet<Type> = new Set<Type>(['similar-found']);

/**
 * What a snapshot's inspector says of an element, put on the page the screen shows: the snapshot is served at an
 * address of its own, which isn't where anything is anchored, so a pin made on it lands on the same element of the live
 * page once the app is back.
 */
export function onPage(msg: InspectorMessage, from: string, page: string): InspectorMessage {
  if (from !== SNAPSHOT_FROM) return msg;
  if (msg.type === 'selected') return { ...msg, element: { ...msg.element, page } };
  if (msg.type === 'comment-at' && msg.element) return { ...msg, element: { ...msg.element, page } };
  return msg;
}

/** Whether the board acts on this from a snapshot's inspector (`ready` apart, which `snapshotReady` takes). */
export const takenFromSnapshot = (msg: InspectorMessage): boolean =>
  FROM_SNAPSHOT.has(msg.type) || FROM_EITHER.has(msg.type);

/**
 * Whether the board acts on this from the live page while its screen is showing a snapshot that can be inspected. The
 * live page, if its inspector is still there (a page left open, or one the app has just brought back), says what's about
 * itself; what it'd say about picking and pins is the snapshot's to say, or the two would take turns.
 */
export const takenFromLive = (msg: InspectorMessage, snapshotReading: boolean): boolean =>
  !snapshotReading || !FROM_SNAPSHOT.has(msg.type);

/** What goes to a snapshot's inspector: what it reads, nothing that would change a page. It's sent where no origin can be named. */
export const sentToSnapshot = (msg: ShellMessage): boolean =>
  isReadingMessage(msg) || msg.type === 'show-similar' || msg.type === 'leave-out';
