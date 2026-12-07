// What one screen's page does when its window is changed, and what the screen does about it.
//
// A screen is as tall as its page. A page that sizes itself to its window (`height: 100%`, a script reading
// `innerHeight`) answers to that with a height of its own, so following it grows the screen for ever; one that doesn't
// is followed. Told apart by asking: the screen's page is given a window a little taller than its screen, for a moment,
// and what it does is seen. The screen itself is drawn as it was (the extra is clipped away, FrameView.tsx), so the
// question can be asked of any page, at any time, without anyone seeing it.
//
//   - A page whose content moved with the extra, and moved back when it was taken away, is tied to its window.
//   - A page whose content stayed where it was while the window was taller is not, however it moved before.
//   - Anything else (no answer, a dialog opening, the window changed by someone else) decides nothing, and it is asked
//     again later.
//
// Nothing here is decided by a pair of readings alone: a page growing by itself looks like one that follows its window
// whenever the numbers happen to fit. A pair only makes the question worth asking.

import { clampFrameHeight } from './board.ts';
import { MAX_FOLLOWED_HEIGHT, type Reading } from './fit.ts';

/** How much taller than its screen a page's window is made, in px. */
export const NUDGE = 128;
/** The least a page is given to answer, in ms, after the taller window was reported. */
export const PROBE_WAIT = 1000;
/** How long to wait for the taller window to be reported at all, in ms. */
export const PROBE_GIVE_UP = 5000;
/** The same once the taller window was reported by a page that has drawn no frame since, in ms. */
export const PROBE_UNDRAWN = 1500;
/** The time before a page is asked again, and the longest it comes to when the answer is the same each time, in ms. */
export const FIRST_GAP = 2000;
export const MAX_GAP = 5 * 60 * 1000;
/** What the gap is multiplied by each time the answer is the same. */
const GAP_GROWTH = 3;
// Content that moves by more or less than this per pixel the window moved is something else changing.
const MIN_RATIO = 0.2;
const MAX_RATIO = 3;
const TOLERANCE = 1;
// How long a page that has been measured is left alone before it is asked, in ms.
const QUIET = 1200;
// A page that grew again after each of this many of the screen's own moves is climbing a staircase: following it climbs
// for ever if its window is what it follows, and it is held still to see which it does.
const STAIRS = 2;
// The longest a growth is taken to be the answer to a move of the screen's own, and the longest a hold or a question
// waits for one, in ms; the least either waits, and how many times the period of the staircase it waits.
export const PROBE_MAX = 9000;
const STAIR_WITHIN = PROBE_MAX;
const HOLD_FACTOR = 1.5;
// A second growth this soon after the first is the same answer, in ms.
const SAME_ANSWER = 500;
// How far a page found to grow by itself is followed before a staircase is looked at again, in px, and how it grows.
const CLIMB_FIRST = 2000;
// How often a screen that is being used is looked at for being let go, in ms.
const IN_USE_POLL = 500;
// How often in a row a question may find a page's content jumped, and leave it alone again, before it is followed.
const MAX_AGAIN = 3;
// How much of what the content moved by has to be given back when the window is.
const GIVEN_BACK = 0.5;

export type Verdict = 'tied' | 'untied' | 'unknown';

/** What to do about a screen. */
export type Action =
  /** Make its window taller (true) or as its screen (false). */
  | { nudge: boolean }
  /** Size the screen to this reading of its page. */
  | { follow: Reading }
  /** The page sizes itself to its window: the screen is the device's height. */
  | { window: true };

/** What the board knows around a reading. */
export interface Context {
  now: number;
  /** The screen's fit: its page's height, null for a page tied to its window, undefined for none yet. */
  fit: number | null | undefined;
  /** How tall the screen is drawn, with no dialog's height in it. */
  drawn: number;
  /** Nothing keeps the page from being asked: no dialog open, no snapshot over it. */
  free: boolean;
  /** The page is held still because nobody is using it: not asked for its own sake, only when it seems to follow its window. */
  held?: boolean;
  /** Someone is working in the page (it is chosen in Interact mode): a question resizes its window, so it waits. */
  inUse?: boolean;
}

interface Probe {
  base: Reading;
  at: number;
  /** How long the page is given to answer, in ms. */
  patience: number;
  /** The window is back to the screen's: the page is being watched for giving the content back. */
  off?: number;
  /** The newest reading made in the taller window, and when the first one came. */
  moved?: Reading;
  movedAt?: number;
  /** When the first reading in the taller window came, drawn or not. */
  heardAt?: number;
  /** The newest reading made in the screen's window since it went back to it. */
  back?: Reading;
}

const same = (a: number, b: number) => Math.abs(a - b) <= TOLERANCE;

/** Whether `next`, made in a window `grown` px taller than the one `base` was, has content that moved with it. */
function movedWithWindow(base: Reading, next: Reading, grown: number): boolean {
  const change = next.height - base.height;
  if (Math.abs(change) <= TOLERANCE) return false;
  const ratio = change / grown;
  return ratio >= MIN_RATIO && ratio <= MAX_RATIO;
}

/** Whether the content went most of the way back from `moved` to `base` by `now`. */
function givenBack(probe: Probe, now: Reading): boolean {
  const { base, moved } = probe;
  if (!moved) return false;
  const was = moved.height - base.height;
  return (moved.height - now.height) / was >= GIVEN_BACK;
}

/** Whether the content at the screen's window went further than the taller window had taken it, the way it went. */
function wentFurther(probe: Probe, now: Reading): boolean {
  const { base, moved } = probe;
  if (!moved) return false;
  const was = moved.height - base.height;
  const since = now.height - moved.height;
  return Math.abs(since) > TOLERANCE && was * since > 0;
}

/** A page that seems to follow its window is left as it is, to see whether it grows by itself. */
interface Hold {
  /** The reading that was held at, the newest one, and when the last growth came. */
  base: Reading;
  last: Reading;
  at: number;
  /** When the page is asked if it has not grown again. */
  until: number;
}

export class ScreenWatch {
  private last?: Reading;
  private probe?: Probe;
  private hold?: Hold;
  /** The page hasn't been asked since it loaded, and the screen was kept as the device's height when it did. */
  private unasked = true;
  private keptAsk = false;
  private gap = FIRST_GAP;
  private not?: number;
  private verdict?: Verdict;
  private jumps = 0;
  /** The page should have been asked and wasn't (it was too soon, or something was open): when to try again. */
  private owed?: { at: number; wait: number; look?: boolean; quiet?: boolean };
  /** When the screen was last told to follow its page, and by how much. */
  private followedAt?: number;
  private step = 0;
  /** How long the page took to be measured at the new height of the screen. */
  private latency = 0;
  /** How many of the screen's own moves in a row were followed by the page growing by as much, and the longest that took. */
  private stairs = 0;
  private period = 0;
  /** The page grows by itself: not held again until the screen has climbed this far from where it was. */
  private climb?: { from: number; step: number };
  private climbStep = 0;
  /** How many times in a row a question found the page's content jumped, and it was left alone again. */
  private reholds = 0;

  /** Whether the page is being asked now. */
  get asking(): boolean {
    return !!this.probe;
  }

  /** When `again` is to be called if nothing else is heard first. */
  wake(): number | undefined {
    const p = this.probe;
    if (!p && this.hold) return this.hold.until;
    if (!p) return this.owed?.at;
    if (p.off !== undefined) return p.off + this.wait(p);
    if (p.movedAt !== undefined) return p.movedAt + this.wait(p);
    // A page whose window grew but that has drawn no frame (out of view) isn't waited for as long as one that said nothing.
    return p.heardAt === undefined ? p.at + PROBE_GIVE_UP : p.heardAt + PROBE_UNDRAWN;
  }

  /** A new page, or the screen changed size on the board: nothing is known of it yet. */
  reset(): Action[] {
    const out = this.release();
    this.last = undefined;
    this.unasked = true;
    this.keptAsk = false;
    this.gap = FIRST_GAP;
    this.verdict = undefined;
    this.not = undefined;
    this.owed = undefined;
    this.followedAt = undefined;
    this.step = 0;
    this.latency = 0;
    this.jumps = 0;
    this.stairs = 0;
    this.period = 0;
    this.climb = undefined;
    this.climbStep = 0;
    this.reholds = 0;
    return out;
  }

  /** The screen is gone, or has a height of its own: a window made taller is put back. */
  release(): Action[] {
    this.hold = undefined;
    if (!this.probe) return [];
    this.probe = undefined;
    return [{ nudge: false }];
  }

  /** The page measured itself. */
  hear(reading: Reading, ctx: Context): Action[] {
    if (this.probe) return this.hearProbe(reading, ctx);
    if (this.hold) return this.hearHold(reading, ctx);
    const prev = this.last;
    this.last = reading;
    this.measured(prev, reading, ctx.now);
    this.stairStep(prev, reading, ctx.now);
    const suspected = this.suspected(reading, ctx);
    if (suspected && this.holdable(reading, ctx)) return this.leaveAlone(reading, ctx);
    const own = this.wantsAsking(prev, reading, ctx);
    if (own && !reading.layer) this.owed = this.owedFor(ctx);
    else if (!this.owed?.look) this.owed = undefined;
    this.stayQuiet(ctx);
    if (ctx.fit === null) return [];
    // A page that seems to follow its window can't be held (something is open over it): it is not followed further
    // meanwhile, or following it would grow its screen for ever if it does.
    if (suspected) return [];
    return this.follow(reading, ctx);
  }

  private follow(reading: Reading, ctx: Context): Action[] {
    this.followed(reading, ctx);
    return [{ follow: reading }];
  }

  /** The screen is made as tall as its page: when, by how much, and from how tall. */
  private followed(reading: Reading, ctx: Context): void {
    const to = followedHeight(reading);
    if (same(to, ctx.drawn)) return;
    this.followedAt = ctx.now;
    this.step = to - ctx.drawn;
  }

  /** How long the page took to be measured after the screen's last move. */
  private measured(prev: Reading | undefined, next: Reading, now: number): void {
    if (prev && prev.viewport !== next.viewport && this.followedAt !== undefined) this.latency = now - this.followedAt;
  }

  /**
   * Whether this reading is the page growing by as much as the screen was moved, soon after it was: a page that
   * follows its window does that every time, and one growing by itself in equal steps does it by chance, so one such
   * reading is nothing and each one after another is a staircase. Nothing is decided by it but a question.
   */
  private stairStep(prev: Reading | undefined, next: Reading, now: number): void {
    const at = this.followedAt;
    if (!prev || prev.layer || next.layer || at === undefined) return;
    const grew = next.height - prev.height;
    // The page measured itself at the screen's new height and found nothing yet: it may still answer.
    if (prev.viewport !== next.viewport && same(grew, 0)) return;
    if (!answersMove(grew, this.step) || now - at > STAIR_WITHIN) {
      this.stairs = 0;
      return;
    }
    this.stairs++;
    this.period = Math.max(this.period, now - at);
    this.followedAt = undefined;
  }

  /** Whether the page is climbing a staircase of the screen's own moves, and isn't known to grow by itself. */
  private suspected(reading: Reading, ctx: Context): boolean {
    if (this.stairs < STAIRS || reading.layer || ctx.fit === null) return false;
    return !this.climb || followedHeight(reading) - this.climb.from >= this.climb.step;
  }

  /** A staircase is held still where the screen stands, which asks nothing of the page: it needs only to be seen. */
  private holdable(reading: Reading, ctx: Context): boolean {
    return ctx.free && same(reading.viewport, ctx.drawn);
  }

  /** How long a page is given after it answered, with what it took to be heard. */
  private wait(p: Probe): number {
    return Math.max(p.patience, 2 * ((p.off ?? p.movedAt ?? p.at) - p.at));
  }

  /** How long a page is waited for, from the time it took to answer last. */
  private patience(): number {
    return Math.min(PROBE_MAX, Math.max(PROBE_WAIT, HOLD_FACTOR * this.period));
  }

  /**
   * The page grew as the screen was moved, twice running: the screen stands as it is and the page is watched. A page
   * that follows its window answers the last move once and is quiet; one that grows by itself grows again.
   */
  private leaveAlone(reading: Reading, ctx: Context): Action[] {
    this.stairs = 0;
    this.hold = { base: reading, last: reading, at: ctx.now, until: ctx.now + this.patience() };
    return [];
  }

  private hearHold(reading: Reading, ctx: Context): Action[] {
    const h = this.hold as Hold;
    if (reading.layer || !ctx.free || !same(reading.viewport, h.last.viewport)) {
      this.hold = undefined;
      return this.hear(reading, ctx);
    }
    this.last = reading;
    this.hold = { ...h, last: reading };
    // Content that moved by less than the screen was moved by is something else changing, and no answer to anything.
    if (!answersMove(reading.height - h.base.height, this.step)) return [];
    // The same answer, still arriving: the question is put when it has been quiet.
    if (ctx.now - h.at < SAME_ANSWER) {
      this.hold = { ...h, last: reading, at: ctx.now, until: ctx.now + this.patience() };
      return [];
    }
    // Content that grew again at a window that didn't change: the page grows by itself, and is followed from now on.
    this.hold = undefined;
    this.grows(reading);
    return this.follow(reading, ctx);
  }

  /** The page was found to grow by itself: it is not held again before it has climbed a good way. */
  private grows(reading: Reading): void {
    this.reholds = 0;
    this.climbStep = this.climbStep ? this.climbStep * 2 : CLIMB_FIRST;
    this.climb = { from: followedHeight(reading), step: this.climbStep };
    this.stairs = 0;
  }

  /** A page left alone has been quiet: it is asked what it does with its window, unless someone is using it. */
  private holdOver(ctx: Context): Action[] {
    const h = this.hold as Hold;
    if (ctx.now < h.until) return [];
    if (ctx.inUse) {
      this.hold = { ...h, until: ctx.now + IN_USE_POLL };
      return [];
    }
    this.hold = undefined;
    if (this.mayAsk(h.last, ctx, true)) return this.start(h.last, ctx);
    this.owed = this.owedFor(ctx);
    return [];
  }

  /** A question put off until the page is quiet is put off again by every reading. */
  private stayQuiet(ctx: Context): void {
    if (!this.owed?.quiet) return;
    const at = ctx.now + Math.max(QUIET, 2 * this.latency);
    this.owed = { ...this.owed, at };
    this.not = at;
  }

  /** Time has passed with no reading. */
  again(ctx: Context): Action[] {
    const p = this.probe;
    if (!p && this.hold) return this.holdOver(ctx);
    if (!p) return this.askOwed(ctx);
    const wake = this.wake();
    if (wake === undefined || ctx.now < wake) return [];
    // The content moved with the window and then didn't come back (or it isn't known whether it did): that is a page
    // growing by itself or a reading in the wrong place, and no proof either way.
    if (p.off !== undefined) return this.end('unknown', ctx);
    if (p.movedAt === undefined || !p.moved) return this.end('unknown', ctx);
    // Content that is somewhere else but not where the window would have put it changed by itself: asked again soon.
    return same(p.moved.height, p.base.height) ? this.end('untied', ctx) : this.end('unknown', ctx, true);
  }

  /** A question owed once the page has been quiet. */
  private owedFor(ctx: Context) {
    return this.owe(ctx, Math.max(QUIET, 2 * this.latency));
  }

  private askOwed(ctx: Context): Action[] {
    const last = this.last;
    if (!this.owed || !last || ctx.now < this.owed.at) return [];
    if (this.mayAsk(last, ctx)) return this.start(last, ctx);
    // Someone working in the page is let be, and looked at again soon, not less and less often.
    if (ctx.inUse) this.owed = { ...this.owed, at: ctx.now + IN_USE_POLL };
    else this.owed = { ...this.owe(ctx, Math.min(this.owed.wait * GAP_GROWTH, MAX_GAP)), look: this.owed.look };
    return [];
  }

  /** Whether this reading is a reason of its own to ask the page: it is the first, or a page taken as tied changed. */
  private wantsAsking(prev: Reading | undefined, next: Reading, ctx: Context): boolean {
    if (next.layer) return false;
    // A page kept as tied is asked once after it loads, so one that has stopped being so is let go; after that, a page
    // taken to follow its window whose content changes with the window as it was: that was a guess.
    if (ctx.fit === null)
      return this.unasked || (!!prev && prev.viewport === next.viewport && !same(prev.height, next.height));
    // A page that fits its screen has nothing to lose by being asked once.
    return this.unasked && same(followedHeight(next), ctx.drawn);
  }

  /** Whether a question may be put to the page now: it isn't being used, which a question's window would disturb. */
  private mayAsk(next: Reading, ctx: Context, held = false): boolean {
    return !ctx.inUse && this.askable(next, ctx, held);
  }

  private askable(next: Reading, ctx: Context, held = false): boolean {
    if (!ctx.free || !same(next.viewport, ctx.drawn)) return false;
    if (ctx.held && !held) return false;
    return held || this.not === undefined || ctx.now >= this.not;
  }

  /** When to try again: after the gap that has to pass, or a little later each time something else was in the way. */
  private owe(ctx: Context, wait: number): { at: number; wait: number; look?: boolean } {
    return { at: Math.max(ctx.now + wait, this.not ?? 0), wait };
  }

  private start(base: Reading, ctx: Context): Action[] {
    this.probe = { base, at: ctx.now, patience: this.patience() };
    this.keptAsk = this.unasked && ctx.fit === null;
    this.unasked = false;
    this.owed = undefined;
    this.stairs = 0;
    return [{ nudge: true }];
  }

  private hearProbe(reading: Reading, ctx: Context): Action[] {
    const p = this.probe;
    if (!p) return [];
    if (reading.layer || !ctx.free) return this.end('unknown', ctx);
    const grown = reading.viewport - p.base.viewport;
    if (same(grown, NUDGE)) return this.heardTaller(p, reading, ctx);
    if (grown === 0 || same(grown, 0)) return this.heardAsBefore(p, reading, ctx);
    return this.end('unknown', ctx);
  }

  private heardTaller(p: Probe, reading: Reading, ctx: Context): Action[] {
    p.moved = reading;
    p.heardAt ??= ctx.now;
    // Content that no frame has drawn since the window changed says nothing of what the page does about it.
    if (reading.rendered !== false) p.movedAt ??= ctx.now;
    if (p.off !== undefined) return [];
    // Content that jumped by more than the window did changed by itself: the question is asked again once it has settled.
    if (Math.abs(reading.height - p.base.height) > MAX_RATIO * NUDGE) return this.end('unknown', ctx, true);
    if (!movedWithWindow(p.base, reading, NUDGE)) return [];
    p.off = ctx.now;
    return [{ nudge: false }];
  }

  private heardAsBefore(p: Probe, reading: Reading, ctx: Context): Action[] {
    if (p.off === undefined) {
      // A reading made before the window grew, or the page changing by itself: the page it is asked about.
      if (!same(reading.height, p.base.height)) this.probe = { base: reading, at: ctx.now, patience: p.patience };
      return [];
    }
    p.back = reading;
    if (givenBack(p, reading)) return this.end('tied', ctx);
    // Content that went on the way it had moved, past where the taller window put it, wasn't the window's doing.
    return wentFurther(p, reading) ? this.end('untied', ctx) : [];
  }

  /** When a page is looked at again with nobody to say so: a page just taken as tied, and a question that decided nothing. */
  private looking(verdict: Verdict, repeated: boolean) {
    if (verdict === 'untied' || this.not === undefined || (verdict === 'tied' && repeated)) return undefined;
    return { at: this.not, wait: this.gap, look: true };
  }

  /** What the page showed that is to be followed when a question decided nothing: where it went by itself. */
  private learned(p: Probe | undefined, ctx: Context, jumped: boolean): Reading | undefined {
    if (ctx.fit === null) return undefined;
    if (jumped) return p?.moved;
    return this.grewMeanwhile(p, ctx) ? p?.back : undefined;
  }

  /**
   * Whether the page's content changed by itself while it was asked: it is followed now, not whenever it next says so.
   * A page tied to its window shows the same content at the screen's window as before, so nothing is followed for it.
   */
  private grewMeanwhile(p: Probe | undefined, ctx: Context): boolean {
    return !!p?.back && ctx.fit !== null && !same(p.back.height, p.base.height);
  }

  /** What a question settled about the page. */
  private learn(verdict: Verdict): void {
    this.stairs = 0;
    if (verdict !== 'unknown') this.reholds = 0;
    if (verdict === 'tied') {
      this.climb = undefined;
      this.climbStep = 0;
    }
  }

  /** What the screen does when a question ends: held at the device's height, or taken to the page's content. */
  private after(
    verdict: Verdict,
    p: Probe | undefined,
    seen: Reading | undefined,
    ctx: Context,
    jumped: boolean,
  ): Action[] {
    if (verdict === 'tied') {
      // The screen goes to the device's height: a move of its own, answered by the page like any other.
      this.followedAt = ctx.now;
      this.step = 0;
      return [{ window: true }];
    }
    const content = verdict === 'untied' ? seen : this.learned(p, ctx, jumped);
    if (!content) return [];
    return this.follow(content, ctx);
  }

  /**
   * The page's content jumped while it was asked, after it was left alone: it was still answering something older than
   * the question (a page that answers each move after a time of its own). The window is put back and the page left alone
   * again, to be asked once what it was doing has settled.
   */
  private holdAgain(jumped: Reading, ctx: Context): Action[] {
    this.probe = undefined;
    this.reholds++;
    const reading = { height: jumped.height, viewport: ctx.drawn };
    this.last = reading;
    this.hold = {
      base: reading,
      last: reading,
      at: ctx.now,
      until: ctx.now + this.patience(),
    };
    return [{ nudge: false }];
  }

  /** The question is over: what it showed, and when the page is asked again. */
  private end(verdict: Verdict, ctx: Context, jumped = false): Action[] {
    const p = this.probe;
    if (jumped && p?.moved && this.reholds < MAX_AGAIN) return this.holdAgain(p.moved, ctx);
    this.probe = undefined;
    // A page kept as tied and found to be so is not looked at again for that.
    const repeated = verdict === this.verdict || (verdict === 'tied' && this.keptAsk);
    this.keptAsk = false;
    // A page that jumped is asked again as soon as it has settled, a little later each time it does.
    this.jumps = jumped ? this.jumps + 1 : 0;
    if (!jumped) this.gap = repeated ? Math.min(this.gap * GAP_GROWTH, MAX_GAP) : FIRST_GAP;
    this.verdict = verdict;
    const seen = p?.back ?? p?.moved ?? p?.base;
    this.learn(verdict);
    // The page is let answer what it was last asked before it is asked again, as late as it did.
    this.not = ctx.now + (jumped ? Math.min(QUIET * 2 ** this.jumps, MAX_GAP) : Math.max(this.gap, this.patience()));
    const out: Action[] = [{ nudge: false }];
    if (p) this.last = p.back ?? p.base;
    // A page just taken to size itself to its window is looked at once more at the device's height: whatever it did
    // while the question was asked, a page that stopped following its window then, say, shows when it is left alone.
    this.owed = this.looking(verdict, repeated);
    // A page that changed by itself while it was asked is asked again once it has been quiet for a while.
    if (jumped) {
      this.owed = { at: ctx.now + QUIET, wait: QUIET, look: true, quiet: true };
      this.not = this.owed.at;
    }
    out.push(...this.after(verdict, p, seen, ctx, jumped));
    return out;
  }
}

/** Whether a page grew by about as much as the screen was moved. */
function answersMove(grew: number, step: number): boolean {
  if (step <= 0 || grew <= TOLERANCE) return false;
  const ratio = grew / step;
  return ratio >= MIN_RATIO && ratio <= MAX_RATIO;
}

/** How tall a screen is drawn for a page this tall. */
const followedHeight = (reading: Reading) => Math.min(clampFrameHeight(reading.height), MAX_FOLLOWED_HEIGHT);
