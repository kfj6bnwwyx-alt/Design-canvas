// Which screens may rest: stand as their last-seen snapshot instead of as a live page (SPEC.md, "Last-seen
// snapshots"), so a board of many screens costs little. Plain functions; what feeds them is useResting.ts, and where
// the answer is kept is restingScreens.ts. The conservative side wins throughout: a screen stays live when any
// reason to is unclear.

/** How many of the most recently used screens always stay live, so a small board never changes how it behaves. */
export const KEEP_LIVE = 6;
/** How long a screen out of view must have gone unused before it rests, in ms. */
export const REST_AFTER = 30_000;
/** The same for one in view: it rests later, since its snapshot is looked at. */
export const REST_AFTER_IN_VIEW = 90_000;
/** The oldest a snapshot may be and still stand for its page, in ms. */
export const SNAPSHOT_MAX_AGE = 24 * 60 * 60 * 1000;

/** What the board knows about one screen when it decides. */
export interface Candidate {
  id: string;
  /** Whether its page is out of its live page now (resting, or waking back). */
  resting: boolean;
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
}

export interface RestingOptions {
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

export interface RestingPlan {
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
