// Holding a page's animation loops while its screen isn't in use. A page that redraws from `requestAnimationFrame`
// keeps the browser drawing every screen. Only real loops are held: every frame a page asks for belongs to a chain,
// started by a request made outside any frame callback (depth 0) and carried on by a request made inside one of its
// own frames (depth + 1). A chain that has gone on, frame after frame, for at least `LOOP_MS` and `LOOP_FRAMES` is a
// loop, and only its frames are kept while held. Everything else runs as it would: a one-off frame, the two frames
// of an enter or leave transition, `await new Promise(requestAnimationFrame)` in the app's logic, an animation that
// finishes within the second. The page is visible and someone is looking at the board, so what the app does must not
// change; only a loop that would never stop by itself is held.
//
// A page may slow its loop with a timer: `setTimeout(() => requestAnimationFrame(step), 1000 / 30)`, set in `step`
// itself. The frame such a timer asks for carries the chain on, when it is for the very function whose frame set the
// timer and the timer is a short one (`LOOP_TIMER_MS`): another function's frame is a one-off, and a clock or a rotating
// card that draws once a second is content the page changes on a timer. The timer always fires; what's kept is the frame.
//
// A loop may also ask for its next frame after an `await`, or in a promise's callback: frameContinuations.ts says which
// frames are certainly that. Only frames that all went on that way make such a loop: an animation that asks from inside
// its frames and at its end settles a promise the app awaits is over, and the frame the app asks for next is its own.
//
// Released, everything kept runs on the next real frame, with that frame's time, in the order it was asked for, as
// after a tab in the background. A chain keeps its depth across a release, so a loop is held again at once when the
// pointer only brushes past, and runs freely while the screen is in use.
//
// The page is given the browser's own ids, so a frame stays cancellable whether it's kept or not, and no id is ever
// given twice. Not touched: `performance.now`, nor when a timer fires. Everything it uses from the page's realm was taken when the
// early script loaded (realm.ts), so a page replacing built-ins can't stop its frames or keep them held.

import { FrameContinuations } from './frameContinuations.ts';
import { callWith, finite, numberOf, SafeMap, SafeSet, trunc } from './realm.ts';

type Request = (cb: FrameRequestCallback) => number;
type Cancel = (handle: number) => void;

/**
 * How long a chain must have run to count as a loop. A second: enter and leave transitions, and most UI animations,
 * finish well within it (they're usually under half a second), while a spinner, a chart or a game loop is still going.
 */
export const LOOP_MS = 1000;
/** And how many frames: a short chain stretched out by slow frames (a tab in the background) isn't a loop. */
export const LOOP_FRAMES = 30;
/** The longest timer between two frames of one loop, in ms: ten frames a second. Slower than that isn't an animation. */
export const LOOP_TIMER_MS = 100;
/** At most this many frames kept; past it, the oldest is let run, so a page asking without end can't grow the set. */
export const MAX_KEPT = 300;
/**
 * The most one frame counts for in how long the page's frames have run (`ranFor`): a frame that comes long after the
 * one before it (the screen wasn't drawn, the machine was busy or asleep) is one frame of a page that is arriving, not
 * all the time that passed.
 */
export const FRAME_CAP_MS = 100;

/**
 * What the inspector hears of the page's frames, to tell a change from outside a loop from one the loop made
 * (lateFrames.ts): a chain started outside any frame, just after each callback whether it was a loop's, and a page
 * timer having run (timerWrap.ts).
 */
export type FrameEvent = 'start' | 'loop' | 'other' | 'timer';

/** One frame asked for: its callback and the chain it belongs to. */
interface Asked {
  cb: FrameRequestCallback;
  depth: number;
  /** When the chain's first frame was asked for. */
  since: number;
  /** The chain goes on through promises, not from inside its frames (frameContinuations.ts). */
  promised?: boolean;
}

/**
 * An id as the browser reads it (WebIDL `unsigned long`), so a page cancelling with `'5'` cancels 5 here too; null for
 * what can't be read as a number (a symbol), which the browser throws at.
 */
function handleOf(value: unknown): number | null {
  const n = numberOf(value);
  if (n === null) return null;
  if (!finite(n)) return 0;
  return trunc(n) >>> 0;
}

const nothing = () => {};

/** Whether a timer's delay, as the browser reads it (nothing, or what isn't a number, is 0), is short enough for a loop. */
function isShort(delay: unknown): boolean {
  const ms = delay === undefined ? 0 : numberOf(delay);
  return ms !== null && !(ms > LOOP_TIMER_MS);
}

export class FrameHold {
  private on = false;
  /** Loop frames kept while held, by the id the page was given, in the order they were asked for. */
  private readonly kept = new SafeMap<number, Asked>();
  /** Kept frames let run past the cap: the id the page has, to the browser's id they run under. */
  private readonly passed = new SafeMap<number, number>();
  /** The real frame asked for to run what was kept, once released. */
  private flushing: number | null = null;
  /**
   * The browser's ids for frames of the hold's own (the release's, those let past the cap), which the page was never
   * given: a page cancelling every id it can count to mustn't cancel these, or what's kept would never run.
   */
  private readonly inner = new SafeSet<number>();
  /** The chain whose callback is running now, if any. */
  private running: Asked | null = null;
  /** The chain whose frame set the timer that is running now, if any (`carried`). */
  private timedBy: Asked | null = null;
  /** The time of the last frame the browser delivered to the page, and how long the page's frames have run, by `FRAME_CAP_MS`. */
  private lastFrame: number | null = null;
  private ran = 0;
  private told = false;
  /** Whether the callback running now has asked for a frame itself. */
  private asking = false;
  /** Frames asked for in the microtasks a frame left; null where there's no way to follow them. */
  private readonly after: FrameContinuations<Asked> | null;
  /** Told when something starts or stops being held. */
  onChange: (held: boolean) => void = nothing;
  /** Told of each chain started and each callback run; what it throws is ignored. */
  onFrame: (event: FrameEvent, source?: object | string) => void = nothing;

  constructor(
    private readonly browserRequest: Request,
    private readonly browserCancel: Cancel,
    /** A callback threw while running what was kept: reported as the browser would, and the rest still run. */
    private readonly report: (error: unknown) => void,
    private readonly now: () => number = () => performance.now(),
    /** The browser's own `queueMicrotask`, to follow a loop through its promises. */
    microtask?: (fn: () => void) => void,
  ) {
    this.after = microtask ? new FrameContinuations<Asked>(microtask, (ran) => this.wentOn(ran)) : null;
  }

  /** Whether frames are being held now. */
  get holding(): boolean {
    return this.on;
  }

  /** Whether any frame the page asked for is being kept. */
  get held(): boolean {
    return this.kept.size > 0;
  }

  /**
   * How long the page's frames have been running, from the frames the browser delivered, each counted for the time
   * since the one before it but no more than `FRAME_CAP_MS`: a screen the browser doesn't draw (out of view, loading), a
   * busy machine or a sleeping one gets few frames, so the time that passed is not the time the page has had to arrive.
   * Null before the first.
   */
  ranFor(): number | null {
    return this.lastFrame === null ? null : this.ran;
  }

  /** A callback is being run for the frame at `time`: the first of a frame counts for the time since the last. */
  private counted(time: number): void {
    if (this.lastFrame === null) this.ran = 0;
    else if (time !== this.lastFrame) this.ran += Math.min(Math.max(time - this.lastFrame, 0), FRAME_CAP_MS);
    this.lastFrame = time;
  }

  /** The page's `requestAnimationFrame`, given a function. */
  request(cb: FrameRequestCallback): number {
    const asked = this.chained(cb);
    if (this.on && this.isLoop(asked, this.now())) {
      // An id from the browser, for a frame it's then told it needn't draw.
      const id = this.browserRequest(nothing);
      this.browserCancel(id);
      this.keep(id, asked);
      return id;
    }
    const id = this.browserRequest((time) => this.arrive(id, asked, time));
    return id;
  }

  /** The frame for `cb` as part of the chain it carries on, or the first of its own. */
  private chained(cb: FrameRequestCallback): Asked {
    const parent = this.running ?? this.timedFor(cb);
    if (this.running) this.asking = true;
    if (parent && !parent.promised) return { cb, depth: parent.depth + 1, since: parent.since };
    // The other way of going on from the chain's: counted from here, as nothing says it's the same loop.
    if (parent) return { cb, depth: 1, since: this.now() };
    const by = this.after?.from(cb);
    if (by && (by.promised || by.depth === 0)) return { cb, depth: by.depth + 1, since: by.since, promised: true };
    this.hear('start', cb);
    return { cb, depth: 0, since: this.now() };
  }

  /**
   * Microtasks a frame left have run: what a loop that goes on through them changed there is its own frame's doing, and
   * is said to be before the page's observers hear of it.
   */
  private wentOn(ran: Asked): void {
    if (ran.promised) this.hearRan(ran, this.now());
  }

  /** The page's `cancelAnimationFrame`: the browser takes the handle first, and throws at a bad one as it would. */
  cancel(handle: unknown): void {
    const id = handleOf(handle);
    if (id === null || !this.inner.has(id)) this.browserCancel(handle as number);
    if (id === null) return;
    this.cancelPassed(id);
    if (!this.kept.delete(id)) return;
    if (!this.kept.size) this.stopFlush();
    this.tell();
  }

  hold(): void {
    this.on = true;
  }

  /** Whether a loop's frame is running now: a timer it sets is the loop's own doing. */
  get inLoop(): boolean {
    return this.running !== null && this.isLoop(this.running, this.now());
  }

  /**
   * What a page timer set now should run: `fn` itself, or, set for a short `delay` from a frame, `fn` run as part of
   * that frame's chain. Given the same `this` and arguments, and what it throws goes on.
   */
  carried<F extends (...args: never[]) => unknown>(fn: F, delay: unknown): F {
    const by = this.running;
    if (!by || !isShort(delay)) return fn;
    const within = (self: unknown, args: unknown[]) => this.runTimer(by, fn, self, args);
    return function (this: unknown, ...args: unknown[]) {
      return within(this, args);
    } as unknown as F;
  }

  private runTimer(by: Asked, fn: (...args: never[]) => unknown, self: unknown, args: unknown[]): unknown {
    this.timedBy = by;
    try {
      return callWith(fn, self, args);
    } finally {
      this.timedBy = null;
    }
  }

  /** The chain a frame for `cb` carries on from the timer running now: only one that runs the same function again. */
  private timedFor(cb: FrameRequestCallback): Asked | null {
    return this.timedBy?.cb === cb ? this.timedBy : null;
  }

  /** A page timer set outside any loop's frame has run (timerWrap.ts): `key`, which timer it was (timerKeys.ts). */
  timerRan(key: string): void {
    this.hear('timer', key);
  }

  /**
   * Run what's kept on the next frame. A frame asked for at an earlier release is asked for again: it may never come
   * (cancelled through a `cancelAnimationFrame` the hold doesn't stand in for), and there's never more than one.
   */
  release(): void {
    this.on = false;
    if (!this.kept.size) return;
    this.stopFlush();
    const id = this.browserRequest((time) => this.flush(id, time));
    this.flushing = id;
    this.inner.add(id);
  }

  private stopFlush(): void {
    if (this.flushing === null) return;
    this.browserCancel(this.flushing);
    this.inner.delete(this.flushing);
    this.flushing = null;
  }

  private cancelPassed(id: number): void {
    const as = this.passed.get(id);
    if (as === undefined) return;
    this.passed.delete(id);
    this.inner.delete(as);
    this.browserCancel(as);
  }

  private isLoop(asked: Asked, time: number): boolean {
    return asked.depth >= LOOP_FRAMES && time - asked.since >= LOOP_MS;
  }

  private arrive(id: number, asked: Asked, time: number): void {
    if (this.on && this.isLoop(asked, time)) this.keep(id, asked);
    else this.run(asked, time);
  }

  /** Run a callback as the browser would, as part of its chain: frames it asks for carry the chain on. */
  private run(asked: Asked, time: number): void {
    this.counted(time);
    this.running = asked;
    this.asking = false;
    try {
      callWith(asked.cb, undefined, [time]);
    } finally {
      this.running = null;
      if (!this.asking) this.after?.after(asked);
      this.hearRan(asked, time);
    }
  }

  private hearRan(asked: Asked, time: number): void {
    this.hear(this.isLoop(asked, time) ? 'loop' : 'other');
  }

  private hear(event: FrameEvent, source?: object | string): void {
    try {
      this.onFrame(event, source);
    } catch {
      // The inspector's own: not the page's error to report.
    }
  }

  private keep(id: number, asked: Asked): void {
    this.kept.set(id, asked);
    if (this.kept.size > MAX_KEPT) this.passOldest();
    this.tell();
  }

  /** Past the cap: the oldest kept frame goes to the browser, to run on its next frame, still cancellable. */
  private passOldest(): void {
    const oldest = this.kept.firstKey() as number;
    const asked = this.kept.get(oldest) as Asked;
    this.kept.delete(oldest);
    const as = this.browserRequest((time) => {
      this.passed.delete(oldest);
      this.inner.delete(as);
      this.runReporting(asked, time);
    });
    this.passed.set(oldest, as);
    this.inner.add(as);
  }

  /**
   * Frames let past the cap before the release's frame was asked for (the browser's ids count up) ran before it, or
   * never will: cancelled behind the hold's back. Forgotten, so they can't pile up.
   */
  private forgetPassed(before: number): void {
    this.passed.forEach((as, id) => {
      if (as > before) return;
      this.passed.delete(id);
      this.inner.delete(as);
    });
  }

  private runReporting(asked: Asked, time: number): void {
    try {
      this.run(asked, time);
    } catch (error) {
      this.report(error);
    }
  }

  /** Everything kept, on one real frame. A frame asked for meanwhile goes to the next one, as in the browser. */
  private flush(id: number, time: number): void {
    this.inner.delete(id);
    if (id !== this.flushing) return;
    this.flushing = null;
    this.forgetPassed(id);
    // Visits each entry still there when it's reached: one cancelled by a frame before it in this batch isn't run.
    this.kept.forEach((asked, kept) => {
      if (this.on) return;
      this.kept.delete(kept);
      this.runReporting(asked, time);
    });
    this.tell();
  }

  private tell(): void {
    const held = this.held;
    if (held === this.told) return;
    this.told = held;
    this.onChange(held);
  }
}
