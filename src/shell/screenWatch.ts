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
import { MAX_FOLLOWED_HEIGHT, type Reading, tiedToWindow } from './fit.ts';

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
// How long a page that has been measured is left alone before it is asked, and the least a page is given to answer a
// window it was shown (a debounced resize handler, a transition), in ms.
const QUIET = 1200;
const ANSWER_WITHIN = 1500;
// The least time between questions a page's readings made worth asking, which doubles while the answer is no.
const SUSPECT_GAP = 1500;
// How much of what the content moved by has to be given back when the window is.
const GIVEN_BACK = 0.5;
// A page just loaded has one pair of readings to be suspected from; later, two in a row.
const EARLY_READINGS = 3;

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
}

interface Probe {
  base: Reading;
  at: number;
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

export class ScreenWatch {
  private last?: Reading;
  private readings = 0;
  private chase = 0;
  private probe?: Probe;
  /** The page hasn't been asked since it loaded. */
  private unasked = true;
  private gap = FIRST_GAP;
  private not?: number;
  private verdict?: Verdict;
  private jumps = 0;
  private suspectAt = 0;
  private suspectGap = SUSPECT_GAP;
  /** The page should have been asked and wasn't (it was too soon, or something was open): when to try again. */
  private owed?: { at: number; wait: number; look?: boolean; weak?: boolean; quiet?: boolean };
  /** When the screen was last told to follow its page, and how long its page then took to be measured at the new height. */
  private followedAt?: number;
  private latency = 0;
  /** The reading before the last window change that left the content as it was, and when the page showed it. */
  private stale?: { anchor: Reading; at: number };

  /** Whether the page is being asked now. */
  get asking(): boolean {
    return !!this.probe;
  }

  /** When `again` is to be called if nothing else is heard first. */
  wake(): number | undefined {
    const p = this.probe;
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
    this.readings = 0;
    this.chase = 0;
    this.unasked = true;
    this.gap = FIRST_GAP;
    this.verdict = undefined;
    this.not = undefined;
    this.owed = undefined;
    this.followedAt = undefined;
    this.latency = 0;
    this.stale = undefined;
    this.suspectAt = 0;
    this.suspectGap = SUSPECT_GAP;
    this.jumps = 0;
    return out;
  }

  /** The screen is gone, or has a height of its own: a window made taller is put back. */
  release(): Action[] {
    if (!this.probe) return [];
    this.probe = undefined;
    return [{ nudge: false }];
  }

  /** The page measured itself. */
  hear(reading: Reading, ctx: Context): Action[] {
    if (this.probe) return this.hearProbe(reading, ctx);
    const prev = this.last;
    this.last = reading;
    this.readings++;
    const answered = this.answering(prev, reading, ctx.now);
    const suspected = this.suspect(prev, reading) || answered;
    const own = this.wantsAsking(prev, reading, ctx);
    const ask = own || (suspected && !reading.layer);
    if (ask && suspected && this.mayAsk(reading, ctx, true)) return this.start(reading, ctx);
    if (ask) this.owed = this.owedFor(ctx, !own);
    else if (!this.owed?.look) this.owed = undefined;
    this.stayQuiet(ctx);
    if (ctx.fit === null) return [];
    // A page that seems to follow its window can't be asked now (something is open over it, or it is held still): it
    // is not followed further meanwhile, or following it would grow its screen for ever if it does.
    if (ask && suspected && !ctx.free) return [];
    if (!same(reading.height, ctx.drawn)) this.followedAt = ctx.now;
    return [{ follow: reading }];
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

  /** A question owed once the page has been quiet; one only suspicion asks for isn't owed while the gap since the last holds. */
  private owedFor(ctx: Context, weak: boolean) {
    const wait = Math.max(QUIET, 2 * this.latency);
    if (weak && this.not !== undefined && ctx.now + wait < this.not) return this.owed?.look ? this.owed : undefined;
    return { ...this.owe(ctx, wait), weak };
  }

  private askOwed(ctx: Context): Action[] {
    const last = this.last;
    if (!this.owed || !last || ctx.now < this.owed.at) return [];
    if (this.mayAsk(last, ctx)) return this.start(last, ctx);
    // A page that only seemed to follow its window, and that is let off by the gap since its last question, isn't owed.
    if (this.owed.weak && ctx.free && this.not !== undefined && ctx.now < this.not) this.owed = undefined;
    else
      this.owed = {
        ...this.owe(ctx, Math.min(this.owed.wait * GAP_GROWTH, MAX_GAP)),
        look: this.owed.look,
        weak: this.owed.weak,
      };
    return [];
  }

  /** How long a page is given to answer a window, with what it took to be measured. */
  private settle(): number {
    return Math.max(ANSWER_WITHIN, 2 * this.latency);
  }

  /**
   * Whether this reading is the page answering the window it was shown before: the one before had the content as it
   * was, at a new window, and this one has it moved with the window, soon enough for the page to be the cause. A slow
   * machine answers a reading late; a page that grows on its own does it when it likes.
   */
  private answering(prev: Reading | undefined, next: Reading, now: number): boolean {
    if (!prev || prev.layer || next.layer) return false;
    if (prev.viewport !== next.viewport) {
      if (this.followedAt !== undefined) this.latency = now - this.followedAt;
      this.stale = same(prev.height, next.height) ? { anchor: prev, at: now } : undefined;
      return false;
    }
    const stale = this.stale;
    this.stale = undefined;
    return !!stale && now - stale.at <= this.settle() && tiedToWindow(stale.anchor, next);
  }

  /** How long a page is given after it answered, with what it took to be heard. */
  private wait(p: Probe): number {
    return Math.max(PROBE_WAIT, 2 * ((p.movedAt ?? p.at) - p.at));
  }

  /** Whether a pair of readings makes asking worth it: a page that moved with our last resize, and again. */
  private suspect(prev: Reading | undefined, next: Reading): boolean {
    const pair = !!prev && !prev.layer && !next.layer && tiedToWindow(prev, next);
    if (pair) this.chase++;
    else if (!prev || prev.viewport !== next.viewport || !same(prev.height, next.height)) this.chase = 0;
    return this.chase >= (this.readings <= EARLY_READINGS ? 1 : 2);
  }

  /** Whether this reading is a reason of its own to ask the page: it is the first, or a page taken as tied changed. */
  private wantsAsking(prev: Reading | undefined, next: Reading, ctx: Context): boolean {
    if (next.layer) return false;
    // A page taken to follow its window whose content changes with the window as it was: that was a guess.
    if (ctx.fit === null)
      return this.unasked || (!!prev && prev.viewport === next.viewport && !same(prev.height, next.height));
    // A page that fits its screen has nothing to lose by being asked once.
    return this.unasked && same(followedHeight(next), ctx.drawn);
  }

  private mayAsk(next: Reading, ctx: Context, suspected = false): boolean {
    if (!ctx.free || !same(next.viewport, ctx.drawn)) return false;
    if (ctx.held && !suspected) return false;
    // A page that follows its window after all is asked again however lately it was taken for one that doesn't, but not
    // more and more often if that is wrong, as it is for a feed adding a line a second.
    if (suspected) return ctx.now >= this.suspectAt;
    return this.not === undefined || ctx.now >= this.not;
  }

  /** When to try again: after the gap that has to pass, or a little later each time something else was in the way. */
  private owe(ctx: Context, wait: number): { at: number; wait: number; look?: boolean } {
    return { at: Math.max(ctx.now + wait, this.not ?? 0), wait };
  }

  private start(base: Reading, ctx: Context): Action[] {
    this.probe = { base, at: ctx.now };
    this.unasked = false;
    this.owed = undefined;
    this.chase = 0;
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
      if (!same(reading.height, p.base.height)) this.probe = { base: reading, at: ctx.now };
      return [];
    }
    p.back = reading;
    if (givenBack(p, reading)) return this.end('tied', ctx);
    // Content that went on the way it had moved, past where the taller window put it, wasn't the window's doing.
    return wentFurther(p, reading) ? this.end('unknown', ctx) : [];
  }

  /** When a page is looked at again with nobody to say so: a page just taken as tied, and a question that decided nothing. */
  private looking(verdict: Verdict, repeated: boolean) {
    if (verdict === 'untied' || this.not === undefined || (verdict === 'tied' && repeated)) return undefined;
    return { at: this.not, wait: this.gap, look: true };
  }

  /**
   * Whether the page's content changed by itself while it was asked: it is followed now, not whenever it next says so.
   * A page tied to its window shows the same content at the screen's window as before, so nothing is followed for it.
   */
  private grewMeanwhile(p: Probe | undefined, ctx: Context): boolean {
    return !!p?.back && ctx.fit !== null && !same(p.back.height, p.base.height);
  }

  /** The question is over: what it showed, and when the page is asked again. */
  private end(verdict: Verdict, ctx: Context, jumped = false): Action[] {
    const p = this.probe;
    this.probe = undefined;
    const repeated = verdict === this.verdict;
    // A page that jumped is asked again as soon as it has settled, a little later each time it does.
    this.jumps = jumped ? this.jumps + 1 : 0;
    if (!jumped) this.gap = repeated ? Math.min(this.gap * GAP_GROWTH, MAX_GAP) : FIRST_GAP;
    this.verdict = verdict;
    this.suspectGap = verdict === 'tied' ? SUSPECT_GAP : Math.min(this.suspectGap * 2, MAX_GAP);
    this.suspectAt = ctx.now + this.suspectGap;
    this.not = ctx.now + (jumped ? Math.min(QUIET * 2 ** this.jumps, MAX_GAP) : this.gap);
    const out: Action[] = [{ nudge: false }];
    const seen = p?.back ?? p?.moved ?? p?.base;
    if (p) this.last = p.back ?? p.base;
    // A page just taken to size itself to its window is looked at once more at the device's height: whatever it did
    // while the question was asked, a page that stopped following its window then, say, shows when it is left alone.
    this.owed = this.looking(verdict, repeated);
    // A page that changed by itself while it was asked is asked again once it has been quiet for a while.
    if (jumped) {
      this.owed = { at: ctx.now + QUIET, wait: QUIET, look: true, quiet: true };
      this.not = this.owed.at;
    }
    if (verdict === 'tied') out.push({ window: true });
    else if (verdict === 'untied' && seen) out.push({ follow: seen });
    else if (this.grewMeanwhile(p, ctx)) out.push({ follow: p?.back as Reading });
    return out;
  }
}

/** How tall a screen is drawn for a page this tall. */
const followedHeight = (reading: Reading) => Math.min(clampFrameHeight(reading.height), MAX_FOLLOWED_HEIGHT);
