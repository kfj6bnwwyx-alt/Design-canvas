// Which screens may rest: stand as their last-seen snapshot instead of as a live page (SPEC.md, "Last-seen
// snapshots"), so a board of many screens costs little. Plain functions; what feeds them is useResting.ts, and where
// the answer is kept is restingScreens.ts. The conservative side wins throughout: a screen stays live when any
// reason to is unclear.

/** How many of the most recently used screens always stay live, so a small board never changes how it behaves. */
const KEEP_LIVE = 6;
/** How long a screen out of view must have gone unused before it rests, in ms. */
export const REST_AFTER = 30_000;
/** The same for one in view: it rests later, since its snapshot is looked at. */
export const REST_AFTER_IN_VIEW = 90_000;
/** The oldest a snapshot may be and still stand for its page, in ms. */
const SNAPSHOT_MAX_AGE = 24 * 60 * 60 * 1000;

/** What the board knows about one screen when it decides. */
export interface Candidate {
  id: string;
  /** Whether its page is out of its live page now (resting, or waking back). */
  resting: boolean;
  /** Its live page is loading under the snapshot (a resting screen woken). */
  waking?: boolean;
  /** Someone is using it now: the pointer on it, a selection or focus in it, chosen, a comment open on it. */
  using: boolean;
  /** When it was last in use, in ms. */
  lastUsed: number;
  /** Something needs its live page: edits, a variant, Claude at work in it, a check of an edit. See `staysLive`. */
  needsPage: boolean;
  /** Nothing has changed its page since it loaded: no navigation or interaction in it. */
  atStart: boolean;
  /** When its page's last snapshot at this width was taken, if there is one. */
  snapshotAt: number | null;
  /** When its live page last loaded here. */
  loadedAt: number | null;
  /** Any of it is in the part of the board being looked at. */
  inView: boolean;
  /** When its own page changed in another screen of the board (a hot update), so its snapshot at this width is of old code. */
  staleSince?: number | null;
}

interface RestingOptions {
  keepLive?: number;
  restAfter?: number;
  restAfterInView?: number;
}

/** Whether a snapshot stands for the screen's page as it is now: taken after the page loaded, and not long ago. */
export function snapshotStands(c: Pick<Candidate, 'snapshotAt' | 'loadedAt'>, now: number): boolean {
  if (c.snapshotAt === null || c.loadedAt === null) return false;
  return c.snapshotAt >= c.loadedAt && now - c.snapshotAt <= SNAPSHOT_MAX_AGE;
}

/** Whether a screen could rest now, leaving aside how many others are live. */
export function mayRest(c: Candidate, now: number, o: RestingOptions = {}): boolean {
  if (c.using || c.needsPage || !c.atStart || !snapshotStands(c, now)) return false;
  const after = c.inView ? (o.restAfterInView ?? REST_AFTER_IN_VIEW) : (o.restAfter ?? REST_AFTER);
  return now - c.lastUsed >= after;
}

/** Whether a screen resting (or waking) must have its live page: someone is using it, or it can't stand as a snapshot any more. */
export function mustWake(c: Candidate, now: number): boolean {
  return c.using || c.needsPage || !c.atStart || !snapshotStands(c, now);
}

/** The most recently used screens, which never rest: those in view win a tie, then the board's order. */
function recent(cands: Candidate[], keepLive: number): Set<string> {
  const ranked = cands
    .map((c, i) => ({ c, i }))
    .sort((a, b) => b.c.lastUsed - a.c.lastUsed || Number(b.c.inView) - Number(a.c.inView) || a.i - b.i);
  return new Set(ranked.slice(0, keepLive).map(({ c }) => c.id));
}

interface RestingPlan {
  /** Screens to put to rest. */
  rest: string[];
  /** Screens resting that must come back. */
  wake: string[];
}

/** What to change on the board now. */
export function planResting(cands: Candidate[], now: number, o: RestingOptions = {}): RestingPlan {
  const keep = recent(cands, o.keepLive ?? KEEP_LIVE);
  const rest = cands.filter((c) => !c.resting && !keep.has(c.id) && mayRest(c, now, o));
  // Out of view first, then the longest unused, so a plan cut short leaves the best ones.
  rest.sort((a, b) => Number(a.inView) - Number(b.inView) || a.lastUsed - b.lastUsed);
  return {
    rest: rest.map((c) => c.id),
    wake: cands.filter((c) => c.resting && mustWake(c, now)).map((c) => c.id),
  };
}

/** How many resting screens are woken at once to take a new snapshot (`planRefresh`), the pages loading together. */
export const REFRESH_AT_ONCE = 2;

/**
 * The resting screens to wake so their pages take a new snapshot, because the app's code changed since the snapshot they
 * stand as was taken (`staleSince`: when a live screen's page was reloaded by the dev server). At most `REFRESH_AT_ONCE`
 * are loading together, those in view first, then the oldest snapshot; the rest wait for a later look.
 */
export function planRefresh(cands: Candidate[], staleSince: number | null, loading = REFRESH_AT_ONCE): string[] {
  const room = loading - cands.filter((c) => c.waking).length;
  if (room <= 0) return [];
  const stale = cands.filter(
    (c) => c.resting && !c.waking && !c.using && c.snapshotAt !== null && c.snapshotAt < staleAfter(c, staleSince),
  );
  stale.sort((a, b) => Number(b.inView) - Number(a.inView) || (a.snapshotAt ?? 0) - (b.snapshotAt ?? 0));
  return stale.slice(0, room).map((c) => c.id);
}

/** The latest moment its snapshot is older than: the app's code changing anywhere, or its own page changing in another screen. */
function staleAfter(c: Candidate, staleSince: number | null): number {
  return Math.max(staleSince ?? Number.NEGATIVE_INFINITY, c.staleSince ?? Number.NEGATIVE_INFINITY);
}
