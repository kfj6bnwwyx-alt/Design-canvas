// What one screen's page does when its window is changed, and what the screen does about it.
//
// A screen is as tall as its page, always: whatever the page grows to is drawn at its next reading, whether the screen
// is asked about or not. Only one kind of page can't be followed: one that sizes itself to its window (`height: 100%`, a
// script reading `innerHeight`) answers a taller screen with a taller page, so following it grows the screen for ever.
// Finding one only ever pulls its screen back, to the device's height; nothing is held back on a suspicion.
//
// It is found by asking: the page is given a window a little taller than its screen, for a moment (the screen itself is
// drawn as it was, the extra is clipped away, FrameView.tsx), and what it does is seen.
//
//   - A page whose content moved with the extra (the ON edge) and gave it back when the window went back (the OFF edge)
//     is tied to its window. The two edges are what tell it from a page growing by itself, which gives nothing back.
//   - A page whose content stayed where it was while the window was taller is not tied.
//   - Content that did something else meanwhile was no answer: the question is voided and the screen goes to the newest
//     content at once.
//   - Anything else (no answer, a dialog opening, someone using the screen) decides nothing, and it is asked again later.
//
// A page is worth asking after it loads, when it climbs a staircase (stairs.ts), and when a page found tied changes while
// its window stands still. A screen someone is using is never asked, since a window change closes a menu: it follows its
// page as ever, and is held where it stands only when it has never been asked and climbs a staircase with no one
// pressing a key or a button, until it is let go.

import { clampFrameHeight } from './board.ts';
import { MAX_FOLLOWED_HEIGHT, type Reading } from './fit.ts';
import { Stairs } from './stairs.ts';
import { answersWindow, FOLLOWED_RANGE, givenBack, HELD_RANGE, type Probe, TOLERANCE } from './windowQuestion.ts';

/** How much taller than its screen a page's window is made, in px. */
export const NUDGE = 128;
/** The window a question put again is made taller by: a block that looked like the answer to the first doesn't to this. */
export const NUDGE_RETRY = 192;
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
// How long a page that has been measured is left alone before it is asked, in ms.
const QUIET = 1200;
// How long a page whose window was not given back in time is left to give it back before it is asked again, in ms: the
// answer may be on its way, and a question put now would be answered by that.
const SUSPECT_QUIET = 3500;
// A page that grew again after each of this many of the screen's own moves is climbing a staircase and is asked; one that
// someone is using is held where it stands after this many.
const STAIRS = 2;
const STAIRS_IN_USE = 3;
// The longest a question waits for an answer, in ms, and how many times the period of the staircase it waits.
export const PROBE_MAX = 9000;
const WAIT_FACTOR = 1.5;
// The least the window going back is waited for after the page answered it going out, in ms, and how many times as long
// as that answer took.
const GIVE_BACK_MIN = 500;
const GIVE_BACK_FACTOR = 1.5;
// The least waited, in ms, from the last frame drawn with the window back and the content on the move (or the first).
const GIVE_BACK_OFF = 300;
// How long a page at the cap is given to answer the taller window going out, in ms: past it nothing is told. Once it has
// answered, the window going back is waited for as long as a question ever is.
export const CAP_ANSWER = 3000;
// The wait before a page at the cap is asked again after a question there was voided, in ms; it triples each time.
const CAP_GAP = 10_000;
// How far a page found to grow by itself is followed before a staircase is asked about again, in px; doubled each time.
const CLIMB_FIRST = 2000;
// How much shorter a page has to come to be forgotten as one that grows by itself, in px.
const RESTRUCTURED = 300;
// How often a screen that is being used is looked at for being let go, in ms.
const IN_USE_POLL = 500;

export type Verdict = 'tied' | 'untied' | 'unknown';

/** What to do about a screen. */
export type Action =
  /** Make its window `by` (`NUDGE`) taller than its screen (true), or as its screen (false). */
  | { nudge: boolean; by?: number }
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
  /** The page is held still because nobody is using it: not asked for its own sake, only when it climbs a staircase. */
  held?: boolean;
  /** Someone is working in the page (it is chosen in Interact mode): a question resizes its window, so it never comes. */
  inUse?: boolean;
  /** When someone last pressed in this screen, by the clock of `now`. */
  inputAt?: number;
}

/** How a question ended. */
type Result =
  | { kind: 'tied' }
  | { kind: 'untied'; content?: Reading }
  /** The page changed by itself, or didn't give back what it grew by: no answer to the window, and followed. */
  | { kind: 'void'; content?: Reading; suspect?: boolean }
  | { kind: 'unknown' };

/** How tall a screen is drawn for a page this tall. */
const followedHeight = (reading: Reading) => Math.min(clampFrameHeight(reading.height), MAX_FOLLOWED_HEIGHT);

const same = (a: number, b: number) => Math.abs(a - b) <= TOLERANCE;

export class ScreenWatch {
  private last?: Reading;
  private probe?: Probe;
  readonly stairs = new Stairs();
  /** The page hasn't been asked since it loaded, and the screen was kept as the device's height when it did. */
  private unasked = true;
  private keptAsk = false;
  /** How long a staircase was when it was asked about. */
  private askedAt = 0;
  private gap = FIRST_GAP;
  private not?: number;
  private verdict?: Verdict;
  /** The page should have been asked and wasn't (it was too soon, or something was open): when to try again. */
  private owed?: { at: number; wait: number; look?: boolean; quiet?: boolean };
  /** A page someone is using climbs a staircase: its screen stands where it is until it is let go. */
  private holding = false;
  /** A question has ended with an answer of some kind since the page loaded: tied, not tied, or voided by the page. */
  private answered = false;
  /** The page grows by itself: not asked about a staircase before the screen has climbed this far from where it was. */
  private climb?: { from: number; step: number };
  private climbStep = 0;
  /** How many questions in a row were voided: the page changed by itself each time. */
  private voids = 0;
  /** A screen that was used climbed a staircase while it was followed: it is asked once it is let go. */
  private climbedInUse = false;
  /** The next question waits the whole of the longest time for the window to be given back. */
  private patientNext = false;
  /** The screen stands at the cap with its page's content beyond it. */
  private atCap = false;
  /** Not before this is a page at the cap asked, and how long it is put off again by a void; settled when found not tied. */
  private capNot = 0;
  private capGap = CAP_GAP;
  private capSettled = false;
  /** The last reading at the cap came from a page that had drawn no frame: its screen is out of view. */
  private capUnseen = false;
  /** How tall the page was when a question at the cap found it not tied. */
  private capSeen = 0;
  /** The screen was in use when it was last heard from. */
  private wasInUse = false;
  /** The newest time the board said, for what a wake-up is owed before anyone says more. */
  private seen = 0;

  /** Whether the page is being asked now. */
  get asking(): boolean {
    return !!this.probe;
  }

  /** When `again` is to be called if nothing else is heard first. */
  wake(): number | undefined {
    const p = this.probe;
    if (p) return Math.min(this.due(p), this.seen + IN_USE_POLL);
    const waits = [
      this.owed?.at,
      this.holding || this.climbedInUse || this.wasInUse ? this.seen + IN_USE_POLL : undefined,
      this.capWake(),
    ];
    const times = waits.filter((t): t is number => t !== undefined);
    return times.length ? Math.min(...times) : undefined;
  }

  /** When a page at the cap is looked at for being asked. */
  private capWake(): number | undefined {
    if (!this.atCap || this.capSettled) return undefined;
    return this.seen >= this.capNot ? this.seen + IN_USE_POLL : this.capNot;
  }

  /** When a question that has had no answer is given up. */
  private due(p: Probe): number {
    if (p.onAt !== undefined) return this.giveBackDue(p, p.onAt);
    if (p.movedAt !== undefined) return this.movedDue(p, p.movedAt);
    // At the cap a page that does not answer in a while is left alone: it is asked again after a longer wait.
    if (p.cap) return (p.heardAt ?? p.at) + CAP_ANSWER;
    // A page whose window grew but that has drawn no frame (out of view) isn't waited for as long as one that said nothing.
    return p.heardAt === undefined ? p.at + PROBE_GIVE_UP : p.heardAt + PROBE_UNDRAWN;
  }

  /**
   * When the window going back is given up on: the wait from the answer going out, or the least wait from the page last
   * showing the window back and its content on the move, whichever is later, so a page that is slow to draw, or eases
   * to its size, isn't let go for the time its frames took. Until a frame has shown the window back, as long as a taller
   * window is waited for to be reported at all: the machine may be too slow to have drawn one.
   */
  private giveBackDue(p: Probe, onAt: number): number {
    const own = onAt + this.giveBackWithin(p, onAt);
    if (p.offAt === undefined) return Math.max(own, onAt + PROBE_GIVE_UP);
    return Math.max(own, p.offAt + Math.max(GIVE_BACK_OFF, onAt - (p.heardAt ?? p.at)));
  }

  /**
   * How long the window going back is waited for once the page has answered it going out: as long as it took to answer
   * that from the first report of the taller window, and a bit more, since a page that grew by itself by about the same gives nothing back and is followed then.
   */
  private giveBackWithin(p: Probe, onAt: number): number {
    if (p.patient) return PROBE_MAX;
    return Math.max(GIVE_BACK_MIN, GIVE_BACK_FACTOR * (onAt - (p.heardAt ?? p.at)));
  }

  /** When content that stayed where it was in a taller window is taken for the page's answer; at the cap, when what it is given is up. */
  private movedDue(p: Probe, movedAt: number): number {
    return p.cap ? Math.max(movedAt, p.at + CAP_ANSWER) : movedAt + this.wait(p);
  }

  /** How long a page is given after it answered, with what it took to be heard. */
  private wait(p: Probe): number {
    return Math.max(p.patience, 2 * ((p.onAt ?? p.movedAt ?? p.at) - p.at));
  }

  /** How long a page is waited for, from the time it took to answer last. */
  private patience(): number {
    return Math.min(PROBE_MAX, Math.max(PROBE_WAIT, WAIT_FACTOR * this.stairs.period));
  }

  /** A new page, or the screen changed size on the board: nothing is known of it yet. */
  reset(): Action[] {
    const out = this.release();
    this.last = undefined;
    this.unasked = true;
    this.keptAsk = false;
    this.gap = FIRST_GAP;
    this.verdict = undefined;
    this.answered = false;
    this.climbedInUse = false;
    this.patientNext = false;
    this.atCap = false;
    this.capNot = 0;
    this.capGap = CAP_GAP;
    this.capSettled = false;
    this.capSeen = 0;
    this.wasInUse = false;
    this.not = undefined;
    this.owed = undefined;
    this.climb = undefined;
    this.climbStep = 0;
    this.voids = 0;
    this.stairs.reset();
    return out;
  }

  /** The screen is gone, or has a height of its own: a window made taller is put back. */
  release(): Action[] {
    this.holding = false;
    if (!this.probe) return [];
    this.probe = undefined;
    return [{ nudge: false }];
  }

  /** The page measured itself. */
  hear(reading: Reading, ctx: Context): Action[] {
    this.seen = ctx.now;
    if (this.probe) return this.hearProbe(reading, ctx);
    const prev = this.last;
    this.last = reading;
    this.stairs.measure(prev, reading, ctx.now);
    this.stairs.read(prev, reading, { ...ctx, holding: this.holding });
    this.schedule(prev, reading, ctx);
    this.watchCap(ctx);
    if (ctx.fit === null) return [];
    return this.decide(reading, ctx);
  }

  /** What to do about a page that is followed: ask about its staircase, stand still for a person, or follow it. */
  private decide(reading: Reading, ctx: Context): Action[] {
    if (this.climbing(reading, ctx)) {
      const wasHolding = this.holding;
      this.holding = false;
      return wasHolding ? this.askHeld(reading, ctx) : this.askStairs(reading, ctx);
    }
    this.holding = this.standsStill(reading, ctx);
    if (ctx.inUse && this.stairs.count >= STAIRS_IN_USE) this.climbedInUse = true;
    return this.holding ? [] : this.follow(reading, ctx);
  }

  /** Whether the page is climbing a staircase of the screen's own moves, and isn't known to grow by itself. */
  private staircase(reading: Reading): boolean {
    if (reading.layer) return false;
    const climb = this.climb;
    return !climb || followedHeight(reading) - climb.from >= climb.step;
  }

  private climbing(reading: Reading, ctx: Context): boolean {
    if (this.stairs.count < STAIRS || ctx.inUse || !ctx.free || !this.staircase(reading)) return false;
    return same(reading.viewport, ctx.drawn);
  }

  /**
   * A page someone is using that climbs a staircase on its own is left where it stands until it is let go, if it has
   * never been asked: a page that has been is followed (or held at the device's height, if it is tied).
   */
  private standsStill(reading: Reading, ctx: Context): boolean {
    return !!ctx.inUse && !this.answered && this.stairs.count >= STAIRS_IN_USE && this.staircase(reading);
  }

  private follow(reading: Reading, ctx: Context): Action[] {
    const to = followedHeight(reading);
    const climb = this.climb;
    if (climb && to < climb.from - RESTRUCTURED) this.climb = undefined;
    if (!same(to, ctx.drawn)) this.stairs.moved(ctx.now, to - ctx.drawn);
    return [{ follow: reading }];
  }

  /**
   * The page grew as the screen was moved, twice running: it is followed as ever, and asked at once, with the window kept
   * taller for as long as a page that answers late takes. One that follows its window answers the taller window too; one
   * that grows by itself doesn't.
   */
  private askStairs(reading: Reading, ctx: Context): Action[] {
    const out = this.follow(reading, ctx);
    const by = this.nudgeSize();
    const window = followedHeight(reading) + by;
    this.begin(
      {
        base: reading,
        window,
        at: ctx.now,
        patience: this.patience(),
        expect: this.stairs.ratio,
        range: FOLLOWED_RANGE,
      },
      ctx,
    );
    return [...out, { nudge: true, by }];
  }

  /**
   * A page left where it stood for a person is asked as it stands, with no step taken first: following it would draw the
   * very climb the person was spared, for as long as the question takes.
   */
  private askHeld(reading: Reading, ctx: Context): Action[] {
    const by = this.nudgeSize();
    const window = ctx.drawn + by;
    this.begin(
      {
        base: reading,
        window,
        at: ctx.now,
        patience: this.patience(),
        expect: this.stairs.ratio,
        range: FOLLOWED_RANGE,
      },
      ctx,
    );
    return [{ nudge: true, by }];
  }

  /** How much taller a window is made: more when the question follows one that a block may have been taken for the answer to. */
  private nudgeSize(): number {
    return this.patientNext ? NUDGE_RETRY : NUDGE;
  }

  /** The window is made taller. */
  private begin(probe: Probe, ctx: Context): void {
    this.probe = probe;
    probe.patient ||= this.patientNext;
    this.patientNext = false;
    this.keptAsk = this.unasked && ctx.fit === null;
    this.unasked = false;
    this.owed = undefined;
    this.askedAt = this.stairs.count;
    this.stairs.clear();
  }

  private start(base: Reading, ctx: Context, extra: Partial<Probe> = {}): Action[] {
    const by = this.nudgeSize();
    const window = ctx.drawn + by;
    const range = ctx.fit === null ? HELD_RANGE : FOLLOWED_RANGE;
    this.begin({ base, window, at: ctx.now, patience: this.patience(), range, ...extra }, ctx);
    return [{ nudge: true, by }];
  }

  /** Time has passed with no reading. */
  again(ctx: Context): Action[] {
    this.seen = ctx.now;
    const p = this.probe;
    if (p) return this.againProbe(p, ctx);
    if (this.holding) return this.holdOver(ctx);
    this.watchCap(ctx);
    return this.askAfterUse(ctx) ?? this.askAtCap(ctx) ?? this.askOwed(ctx);
  }

  /** A screen that climbed a staircase while it was used is asked as soon as it is let go: it may follow its window. */
  private askAfterUse(ctx: Context): Action[] | undefined {
    const last = this.last;
    if (!this.climbedInUse || !last || !this.mayAsk(last, ctx, 0, true)) return undefined;
    this.climbedInUse = false;
    return this.start(last, ctx);
  }

  /**
   * A screen at the cap with its page beyond it is asked, whatever else is known of the page: stuck there it never
   * shows a staircase to ask about. A page found not to be tied stays, and is asked again only if it was let go after
   * use or its page changed a good deal; one whose question was voided is asked again after a wait that triples. Nothing
   * more can be drawn there, so it is waited for as long as there is, on both edges.
   */
  private askAtCap(ctx: Context): Action[] | undefined {
    const last = this.last;
    if (!this.atCap || this.capSettled || ctx.now < this.capNot || !last || !this.mayAsk(last, ctx, 0, true))
      return undefined;
    // A page that draws no frame (its screen is out of view) can't answer: it is asked once it is seen again.
    if (last.rendered === false) return undefined;
    return this.start(last, ctx, {
      patient: true,
      cap: true,
      patience: PROBE_MAX,
      range: HELD_RANGE,
    });
  }

  /** Whether the screen stands at the cap with its page beyond it; when it doesn't, what was learned there is forgotten. */
  private watchCap(ctx: Context): void {
    const last = this.last;
    const letGo = this.wasInUse && !ctx.inUse;
    this.wasInUse = !!ctx.inUse;
    this.atCap = !!last && ctx.fit !== null && ctx.drawn >= MAX_FOLLOWED_HEIGHT && last.height > ctx.drawn + TOLERANCE;
    if (!this.atCap) {
      this.forgetCap();
      return;
    }
    const seenAgain = this.capUnseen && last?.rendered !== false;
    this.capUnseen = last?.rendered === false;
    // What was found of a page at the cap is looked at again when it was used and let go, when it changed a good deal,
    // or when its screen comes back into view: what was asked out of view decided nothing, and its waits don't count.
    if (seenAgain) this.seenAtCap();
    if (letGo) this.reopenCap(0);
    else if (this.capSettled && last) this.followCap(last.height);
  }

  /** A page found not tied at the cap is asked again when it changes by a good deal from one reading to the next. */
  private followCap(height: number): void {
    if (Math.abs(height - this.capSeen) > RESTRUCTURED) this.reopenCap(this.capNot);
    this.capSeen = height;
  }

  private seenAtCap(): void {
    this.capGap = CAP_GAP;
    this.capNot = 0;
  }

  private forgetCap(): void {
    this.capSettled = false;
    this.capNot = 0;
    this.capGap = CAP_GAP;
  }

  private reopenCap(notBefore: number): void {
    if (this.capSettled) this.capSettled = false;
    this.capNot = Math.min(this.capNot, notBefore);
  }

  /** What a question at the cap showed, for when it is asked again. */
  private capEnded(result: Result, ctx: Context): void {
    if (result.kind === 'untied') {
      this.capSettled = true;
      this.capSeen = this.last?.height ?? 0;
    }
    if (result.kind === 'tied') return;
    if (result.kind === 'unknown' && ctx.inUse) return;
    this.capNot = ctx.now + this.capGap;
    this.capGap = Math.min(this.capGap * GAP_GROWTH, MAX_GAP);
  }

  /** A page left where it stood for a person is asked as soon as the person lets go. */
  private holdOver(ctx: Context): Action[] {
    const last = this.last;
    if (ctx.inUse || !last) return [];
    return this.decide(last, ctx);
  }

  private againProbe(p: Probe, ctx: Context): Action[] {
    if (ctx.inUse) return this.end({ kind: 'unknown' }, ctx);
    if (ctx.now < this.due(p)) return [];
    // The content stayed where it was, in a window that had been taller: it doesn't follow it.
    if (p.on === undefined && p.movedAt !== undefined) return this.end(this.unchanged(p), ctx);
    // The content moved and didn't come back, or no frame was drawn to say: a page growing by itself, or no answer.
    // A page that answered the window going out and not its going back may be one that was merely slow to: a block of content
    // that arrived meanwhile is no different. That is not evidence of anything until it has been given all the time.
    if (p.on !== undefined) return this.end({ kind: 'void', content: p.back ?? p.on, suspect: !p.patient }, ctx);
    return this.end({ kind: 'unknown' }, ctx);
  }

  /** What a page whose content stayed where it was in a taller window showed. */
  private unchanged(p: Probe): Result {
    return { kind: 'untied', content: p.moved };
  }

  private hearProbe(reading: Reading, ctx: Context): Action[] {
    const p = this.probe as Probe;
    if (reading.layer || !ctx.free || ctx.inUse) return this.end({ kind: 'unknown' }, ctx);
    return p.on === undefined ? this.hearOn(p, reading, ctx) : this.hearOff(p, reading, ctx);
  }

  /** A reading while the window is taller. */
  private hearOn(p: Probe, reading: Reading, ctx: Context): Action[] {
    if (same(reading.viewport, p.window)) return this.heardTaller(p, reading, ctx);
    if (!same(reading.viewport, p.base.viewport)) return this.end({ kind: 'unknown' }, ctx);
    // A reading made before the window grew: nothing is learned from it, unless the page changed by itself meanwhile.
    return same(reading.height, p.base.height) ? [] : this.end({ kind: 'void', content: reading }, ctx);
  }

  private heardTaller(p: Probe, reading: Reading, ctx: Context): Action[] {
    p.heardAt ??= ctx.now;
    // Content that no frame has drawn since the window changed says nothing of what the page does about it.
    if (reading.rendered === false) return [];
    if (same(reading.height, p.base.height)) {
      p.moved = reading;
      p.movedAt ??= ctx.now;
      return [];
    }
    // Content that changed by another amount than a page answering the window would show changed by itself: it is
    // followed now, and no answer was seen. The screen is not behind its page for the question's sake.
    if (!answersWindow(p, reading.height)) return this.end({ kind: 'void', content: reading }, ctx);
    p.on = reading;
    p.onAt = ctx.now;
    p.offWindow = ctx.drawn;
    return [{ nudge: false }];
  }

  /** A reading after the window went back (the OFF edge). */
  private hearOff(p: Probe, reading: Reading, ctx: Context): Action[] {
    if (same(reading.viewport, p.window)) return [];
    if (p.offWindow === undefined || !same(reading.viewport, p.offWindow)) return this.end({ kind: 'unknown' }, ctx);
    if (reading.rendered === false) return [];
    if (p.back === undefined || Math.abs(reading.height - p.back.height) > TOLERANCE) p.offAt = ctx.now;
    p.back = reading;
    if (givenBack(p, reading.height)) return this.end({ kind: 'tied' }, ctx);
    // Content that went on growing past where the window had taken it isn't the window's doing.
    const on = p.on as Reading;
    return reading.height - on.height > TOLERANCE ? this.end({ kind: 'void', content: reading }, ctx) : [];
  }

  /** What a question settled about the page. */
  private learn(result: Result, ctx: Context, p: Probe | undefined): void {
    if (result.kind === 'tied') {
      this.climb = undefined;
      this.climbStep = 0;
      this.voids = 0;
      return;
    }
    // A page that climbed a staircase and was then found to grow by itself (its content stayed where it was, or changed
    // by something else than the window did, twice running) is followed up a good way before a staircase is asked about
    // again. A question put to a page that hadn't climbed shows nothing of that: a late answer looks like no answer.
    if (result.kind === 'unknown' || p?.expect === undefined) return;
    if (result.kind === 'void' && result.suspect) return;
    this.voids = result.kind === 'void' ? this.voids + 1 : 0;
    if (result.kind === 'untied' || this.voids >= 2) this.growsByItself(result.content ?? p?.base, ctx);
  }

  private growsByItself(at: Reading | undefined, ctx: Context): void {
    this.voids = 0;
    this.climbStep = this.climbStep ? this.climbStep * 2 : CLIMB_FIRST;
    this.climb = { from: followedHeight(at ?? { height: ctx.drawn, viewport: ctx.drawn }), step: this.climbStep };
  }

  /** The question is over: what it showed, and when the page is asked again. */
  private end(result: Result, ctx: Context): Action[] {
    const p = this.probe;
    this.probe = undefined;
    if (result.kind !== 'unknown') this.answered = true;
    if (result.kind === 'void' && result.suspect) this.patientNext = true;
    this.learn(result, ctx, p);
    if (p) this.last = p.back ?? p.moved ?? p.base;
    if (result.kind === 'unknown' && ctx.inUse && p?.expect !== undefined) this.stairs.carry(this.askedAt);
    if (p?.cap) this.capEnded(result, ctx);
    if (result.kind === 'void') this.quietThenAsk(ctx, !!result.suspect);
    else this.remember(result.kind, ctx);
    return [{ nudge: false }, ...this.after(result, ctx)];
  }

  /** What the screen does when a question ends: held at the device's height, or taken to the page's content. */
  private after(result: Result, ctx: Context): Action[] {
    if (result.kind === 'tied') {
      // The screen goes to the device's height: a move of its own, answered by the page like any other.
      this.stairs.moved(ctx.now, 0);
      return [{ window: true }];
    }
    if (result.kind === 'unknown' || !result.content) return [];
    // A page held as tied whose content changed by itself is not freed by that: it is asked about it once it is quiet.
    if (result.kind === 'void' && ctx.fit === null) return [];
    return this.follow(result.content, ctx);
  }

  /**
   * A page whose content changed by itself while it was asked is asked again once it has been quiet, not at the end of a
   * long gap, if it is held as tied: whatever it does now shows when it is left alone. A page that is followed has shown
   * its content already, and is asked again when it climbs.
   */
  private quietThenAsk(ctx: Context, suspect: boolean): void {
    const wait = suspect ? SUSPECT_QUIET : QUIET;
    this.not = ctx.now + wait;
    if (ctx.fit === null || suspect) this.owed = { at: this.not, wait, look: true, quiet: true };
  }

  /** The page is asked again after a gap that grows while the answer is the same, and a page just found tied is looked at once more. */
  private remember(verdict: Verdict, ctx: Context): void {
    // A page kept as tied and found to be so is not looked at again for that.
    const repeated = verdict === this.verdict || (verdict === 'tied' && this.keptAsk);
    this.keptAsk = false;
    this.gap = repeated ? Math.min(this.gap * GAP_GROWTH, MAX_GAP) : FIRST_GAP;
    this.verdict = verdict;
    // The page is let answer what it was last asked before it is asked again, as late as it did.
    this.not = ctx.now + Math.max(this.gap, this.patience());
    this.owed = this.looking(verdict, repeated);
  }

  /** When a page is looked at again with nobody to say so: a page just taken as tied, and a question that decided nothing. */
  private looking(verdict: Verdict, repeated: boolean) {
    if (verdict === 'untied' || this.not === undefined || (verdict === 'tied' && repeated)) return undefined;
    return { at: this.not, wait: this.gap, look: true };
  }

  // What makes a page worth asking by itself, and when it is.

  /** Where a question owed, and the quiet it waits for, are decided after each reading. */
  private schedule(prev: Reading | undefined, reading: Reading, ctx: Context): void {
    const own = this.wantsAsking(prev, reading, ctx);
    if (own && !reading.layer) this.owed = this.owe(ctx, Math.max(QUIET, 2 * this.stairs.latency));
    else if (!this.owed?.look) this.owed = undefined;
    this.stayQuiet(ctx);
  }

  /** A question put off until the page is quiet is put off again by every reading. */
  private stayQuiet(ctx: Context): void {
    if (!this.owed?.quiet) return;
    const at = ctx.now + Math.max(QUIET, this.owed.wait, 2 * this.stairs.latency);
    this.owed = { ...this.owed, at };
    this.not = at;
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

  private askOwed(ctx: Context): Action[] {
    const last = this.last;
    if (!this.owed || !last || ctx.now < this.owed.at) return [];
    if (this.mayAsk(last, ctx)) return this.start(last, ctx);
    // Someone working in the page is let be, and looked at again soon, not less and less often.
    if (ctx.inUse) this.owed = { ...this.owed, at: ctx.now + IN_USE_POLL };
    else this.owed = { ...this.owe(ctx, Math.min(this.owed.wait * GAP_GROWTH, MAX_GAP)), look: this.owed.look };
    return [];
  }

  /** Whether a question may be put to the page now: it isn't being used, which a question's window would disturb. */
  private mayAsk(next: Reading, ctx: Context, until = this.not, allowHeld = false): boolean {
    if (ctx.inUse || !ctx.free || (ctx.held && !allowHeld) || !same(next.viewport, ctx.drawn)) return false;
    return until === undefined || ctx.now >= until;
  }

  /** When to try again: after the gap that has to pass, or a little later each time something else was in the way. */
  private owe(ctx: Context, wait: number): { at: number; wait: number; look?: boolean } {
    return { at: Math.max(ctx.now + wait, this.not ?? 0), wait };
  }
}
