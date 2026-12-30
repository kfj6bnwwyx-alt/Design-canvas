// When the project's code last changed, as the server hears it from the files (server/codeWatch.ts). Two things go by
// it: resting screens whose snapshots are older are refreshed (useResting.ts), with no live screen needed, and
// verification tells a page that took a hot update from one drawing by itself (reloadForCheck.ts). One for the page.

import type { CodeChange } from '../shared/codeChange.ts';

/** How long the code must have been still before screens are refreshed, in ms: a server that builds has built by then. */
export const QUIET = 15_000;
/** A change this soon after screens were woken for one may be the app's own doing: loading a page wrote a file. */
const OWN_DOING = 5000;
/** After so many of those in a row, the code must have been still for `LOOP_QUIET`: pages mustn't load for ever. */
const LOOPS = 3;
export const LOOP_QUIET = 60_000;
/** Two clocks of one machine, a file's and a page's, agree this closely, in ms. */
const CLOCK_SLACK = 50;
/** How many changes are remembered; one let go counts as a change of any file. */
const KEPT = 500;

/**
 * How long the code must be still, which the page's address may shorten (`?code-still=2000`, in ms) as `?rest-after`
 * does for resting, so a test needn't wait for it: nothing in the interface says so.
 */
export function quietOf(search: string): number {
  const raw = new URLSearchParams(search).get('code-still');
  const ms = raw ? Number(raw) : Number.NaN;
  return Number.isFinite(ms) && ms >= 0 ? ms : QUIET;
}

export class CodeChanges {
  private last: CodeChange | null = null;
  private wokenAt = Number.NEGATIVE_INFINITY;
  private counted = false;
  private loops = 0;
  /** The changes since the board opened, newest last; what was let go or missed is `unknownAt`, the last of those. */
  private readonly changes: CodeChange[] = [];
  /** The last change heard, as the server counts them. */
  private count = 0;
  private unknownAt = Number.NEGATIVE_INFINITY;

  constructor(private readonly quiet = QUIET) {}

  /** The code changed. The server tells the last change again when a tab connects. */
  note(change: CodeChange): void {
    this.remember(change);
    if (this.last && change.at <= this.last.at) return;
    this.last = change;
    const sinceWoken = change.at - this.wokenAt;
    if (sinceWoken < 0 || sinceWoken >= OWN_DOING) this.loops = 0;
    else if (!this.counted) {
      this.loops++;
      this.counted = true;
    }
  }

  /** Keep a change with its files, each once, noticing any this tab missed: they may have been of any file. */
  private remember(change: CodeChange): void {
    const { count } = change;
    // Told again on connecting; a lower count with a later time is a canvas that was started again.
    if (count !== undefined && count <= this.count && change.at <= (this.last?.at ?? 0)) return;
    if (count !== undefined && count !== this.count + 1) this.unknownAt = Math.max(this.unknownAt, change.at);
    this.count = count ?? this.count;
    this.changes.push(change);
    if (this.changes.length > KEPT) this.unknownAt = Math.max(this.unknownAt, this.changes.shift()?.at ?? 0);
  }

  /** When the code was last changed, as far as has been heard. */
  lastAt(): number | null {
    return this.last?.at ?? null;
  }

  /** Screens were woken to take new snapshots. */
  woke(now: number): void {
    this.wokenAt = now;
    this.counted = false;
  }

  /** When the code last changed, once it has been still long enough to look at what came of it; else null. */
  settled(now: number): number | null {
    if (!this.last) return null;
    return now - this.last.at >= (this.loops >= LOOPS ? LOOP_QUIET : this.quiet) ? this.last.at : null;
  }

  /** Whether the code changed after `since` and by `until`: what a page did at `until` came after that change. */
  changedBetween(since: number, until: number): boolean {
    return this.changes.some((c) => c.at >= since && c.from <= until + CLOCK_SLACK);
  }

  /** The files written after `since`, each once; null where any change since then may have been of others. */
  filesSince(since: number): string[] | null {
    if (this.unknownAt >= since) return null;
    const files = this.changes.filter((c) => c.at >= since).map((c) => c.files);
    return files.some((f) => f === undefined) ? null : [...new Set(files.flatMap((f) => f ?? []))];
  }

  /**
   * `settled`, of the changes that may show in one page: `mayShow` says of the files of each, undefined when they aren't
   * known (pageModules.ts).
   */
  settledIn(now: number, mayShow: (files: string[] | undefined) => boolean): number | null {
    if (this.settled(now) === null) return null;
    const at = Math.max(this.unknownAt, ...this.changes.filter((c) => mayShow(c.files)).map((c) => c.at));
    return at === Number.NEGATIVE_INFINITY ? null : at;
  }

  /**
   * Whether a page that last loaded a script of its own at `scriptAt` took the code's last change as a hot update: the
   * code changed after `since`, and the page loaded a script after that without loading again itself.
   */
  tookUpdate(scriptAt: number | null, since: number): boolean {
    if (!this.last || scriptAt === null || this.last.at < since) return false;
    return scriptAt >= this.last.from - CLOCK_SLACK;
  }
}

/** The shell's own. (A unit test has no address.) */
export const codeChanges = new CodeChanges(quietOf(globalThis.location?.search ?? ''));
