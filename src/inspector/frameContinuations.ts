// Following a loop from one frame to the next through a promise: `while (on) { draw(); await new Promise(requestAnimationFrame); }`.
// The next frame is asked for after the callback has returned, in the microtasks it left, so nothing is running to say
// whose it is. The browser empties the microtask queue after each frame callback, before the next callback, a timer or
// anything else, so what asks there was set going by that frame and nothing else. Two askings are certain enough to be
// the same loop's:
//
// - In the first reactions, those of what the callback itself settled (the code right after the `await`, or in the
//   `then`), for a callback of the same source text as the last. They run before a microtask queued as the callback
//   returned, so it tells where they end. Code further on (whoever awaited the whole function, once the loop has ended)
//   comes after it, and its frames are its own.
// - Anywhere in the first `HOPS` microtasks, for the very function whose frame it was (`async function step() { await
//   update(); requestAnimationFrame(step); }`).
//
// What waits for anything longer, a `fetch`, a worker, the GPU, asks in another task: a page drawing once for each
// message that comes looks just the same, so that is never followed.

import { SafeMap, sourceHash } from './realm.ts';

/** How many microtasks after a callback the very same function asking again is still taken as its own doing. */
export const HOPS = 8;

interface Ran {
  cb: FrameRequestCallback;
}

export class FrameContinuations<A extends Ran> {
  /**
   * Frames whose first reactions have still to run, in the order they ran: kept frames let go together run in one
   * callback, and their reactions follow in the same order, each ended by its own microtask.
   */
  private readonly reacting = new SafeMap<number, A>();
  private readonly recent = new SafeMap<FrameRequestCallback, A>();
  private count = 0;

  constructor(
    /** The browser's own `queueMicrotask`. */
    private readonly queue: (fn: () => void) => void,
    /** Some of the microtasks `ran` left have run, before anyone hears what they changed. */
    private readonly went: (ran: A) => void,
  ) {}

  /** A callback has just returned without asking for another frame. */
  after(ran: A): void {
    const id = this.count++;
    this.reacting.set(id, ran);
    this.recent.set(ran.cb, ran);
    this.queue(() => {
      this.reacting.delete(id);
      this.hop(ran, 1);
    });
  }

  private hop(ran: A, hops: number): void {
    this.went(ran);
    if (hops < HOPS) this.queue(() => this.hop(ran, hops + 1));
    else if (this.recent.get(ran.cb) === ran) this.recent.delete(ran.cb);
  }

  /** The frame a request for `cb`, made in no callback, carries on from, or null for one of its own. */
  from(cb: FrameRequestCallback): A | null {
    const first = this.reacting.firstKey();
    const ran = first === undefined ? undefined : this.reacting.get(first);
    if (ran && sourceHash(ran.cb) === sourceHash(cb)) return ran;
    return this.recent.get(cb) ?? null;
  }
}
