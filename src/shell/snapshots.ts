// What a screen shows when its app isn't answering: its last-seen snapshot, if it has one (SPEC.md, "Last-seen
// snapshots"), and how its tag reads. Plain functions; the store that feeds them is snapshotStore.ts.

import { draftSlug } from '../shared/drafts.ts';
import { isObject } from '../shared/guards.ts';
import { NO_PRIVATE_SETTING, type PrivateSetting, parsePrivateSelectors } from '../shared/privateSelectors.ts';
import { parseSnapshotInfo, type SnapshotInfo } from '../shared/snapshots.ts';

/** How long a screen whose app came back keeps its snapshot while its live page loads. */
export const LIVE_GRACE = 8000;
/** The least time between two snapshots of one screen sent to the server, whatever its page says. */
export const SAVE_GAP = 20_000;

export interface ShowInput {
  snapshot: SnapshotInfo | null;
  path: string;
  /** Whether the app answers; null until the canvas knows. */
  appUp: boolean | null;
  /** When the app was last seen coming back, if it was down this session. */
  upAt: number | null;
  /** The live page has loaded and its inspector said hello. */
  connected: boolean;
  now: number;
  /** The screen is resting, or waking back to a live page: it stands as its snapshot until the page is there. */
  resting?: boolean;
}

/**
 * Whether a screen shows its snapshot rather than its live page: when the app is down, and for a little while after it
 * comes back, until the live page has loaded. Drafts don't need the app, and a screen without one shows what it always did.
 */
export function showsSnapshot(s: ShowInput): boolean {
  if (!s.snapshot || draftSlug(s.path)) return false;
  if (s.resting || s.appUp === false) return true;
  if (s.appUp === null || s.upAt === null || s.connected) return false;
  return s.now - s.upAt < LIVE_GRACE;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function ago(ms: number): string {
  if (ms < MINUTE) return 'just now';
  const [n, unit] = ms < HOUR ? [ms / MINUTE, 'minute'] : ms < DAY ? [ms / HOUR, 'hour'] : [ms / DAY, 'day'];
  const whole = Math.floor(n);
  return `${whole} ${unit}${whole === 1 ? '' : 's'} ago`;
}

/** The tag on a screen showing its snapshot: "Last seen 3 hours ago, app not running". */
export function lastSeenLabel(takenAt: number, now: number, appUp: boolean | null): string {
  const when = ago(Math.max(0, now - takenAt));
  return `Last seen ${when}, ${appUp ? 'loading the live page' : 'app not running'}`;
}

/** What the project leaves out, from the server's list. One that doesn't read right is none, and the server still refuses. */
export function parseLeaveOut(v: unknown): PrivateSetting {
  if (!isObject(v)) return NO_PRIVATE_SETTING;
  return {
    selectors: parsePrivateSelectors(v.selectors) ?? [],
    problem: typeof v.problem === 'string' ? v.problem : null,
  };
}

/** The server's list, keeping only entries that read right: anything in `.canvas/` could have been put there. */
export function parseSnapshotList(v: unknown): { on: boolean; snapshots: SnapshotInfo[]; leaveOut: PrivateSetting } {
  const body = v as { on?: unknown; snapshots?: unknown; leaveOut?: unknown } | null;
  const list = Array.isArray(body?.snapshots) ? body.snapshots : [];
  const snapshots = list.map(parseSnapshotInfo).filter((s): s is SnapshotInfo => s !== null);
  return { on: body?.on === true, snapshots, leaveOut: parseLeaveOut(body?.leaveOut) };
}

/** How long until a screen may send another snapshot (0 for now): a page can post as many as it likes. */
export function saveWait(lastSaved: number | undefined, now: number): number {
  return lastSaved === undefined ? 0 : Math.max(0, lastSaved + SAVE_GAP - now);
}
