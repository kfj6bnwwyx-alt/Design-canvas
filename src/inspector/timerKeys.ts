// What a page timer is, as far as telling a poll from news goes (routine.ts): the same key for each round of a poll
// however it's written, so a poll that comes at a steady period is taken as routine after a few rounds.
//
// The function a timer runs isn't enough: `setTimeout(() => poll(), 2500)` and `await new Promise((r) =>
// setTimeout(r, 2500))` make a new one each round. So a timer is named for its function's source text
// (`sourceHash`), the same for each closure the same code makes (and for every promise's `resolve`, which is the
// browser's own), and its delay: each round of a poll has one key, and a one-off with another delay (a toast's
// dismissal) has its own. A family passed down from the timer that set it was tried and left out: in each of these
// ways of writing a poll the source already names it, and keeping a family through the microtasks after a timer cost
// most of a microsecond a timer.
//
// Keys are short strings, so what's kept of them is bounded by routine.ts, not by how many timers a page sets.

import { SafeWeakMap, sourceHash } from './realm.ts';

export class TimerKeys {
  private readonly bySource = new SafeWeakMap<object, string>();

  /** The key of a timer set to run `fn` after `delay`. */
  keyOf(fn: object, delay: unknown): string {
    let name = this.bySource.get(fn);
    if (name === undefined) {
      name = `s${sourceHash(fn)}`;
      this.bySource.set(fn, name);
    }
    return `${name}@${typeof delay === 'number' ? delay : 0}`;
  }
}
