// Whether a held page changes from outside its animation loops (lateFrames.ts): a change to its document made from a
// timer, an event or data arriving, a chain of frames started outside any frame, as a library waking its ticker
// does, or a `setTimeout` callback having run (timerWrap.ts), as one starting a tween on a held ticker changes nothing
// until the ticker's next frame. What a loop's own frame changes is no such change, or a loop that redraws the page every frame would never be
// held: right after each of a loop's callbacks (told by the frame hold, `FrameEvent`), what it changed is taken off
// the observer unread. Changes reach the observer's callback only after the script that made them, so this is the
// only way to tell whose they were. It watches only while frames are held: a screen in use costs nothing here.
//
// Only news counts (routine.ts): a timer function, a chain's first function or an element that has come a third time
// at a steady period of a few seconds or less (a clock, a poll that re-renders, a timer re-arming itself) is the page's
// routine, and neither opens a window nor keeps the page from being quiet. `setInterval` isn't heard at all; what its
// callback changes in the document is, as any change is.

import type { FrameEvent } from './frameHold.ts';
import { pageChanged } from './pageStir.ts';
import { Routine } from './routine.ts';

const EVERYTHING: MutationObserverInit = { subtree: true, childList: true, attributes: true, characterData: true };

export class PageChanges {
  private observer: MutationObserver | null = null;
  private readonly routine = new Routine();

  constructor(
    /** The page changed from outside its loops, in a way it doesn't every few seconds anyway. */
    private readonly changed: () => void,
    private readonly now: () => number = () => performance.now(),
  ) {}

  watch(on: boolean): void {
    if (on && !this.observer) {
      this.observer = new MutationObserver((records) => this.heard(records));
      this.observer.observe(document.documentElement, EVERYTHING);
    } else if (!on && this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
  }

  /** A page frame or timer, as the frame hold tells it (`FrameHold.onFrame`), with where it came from. */
  readonly frame = (event: FrameEvent, source?: object): void => {
    if (!this.observer) return;
    if (event === 'start' || event === 'timer') {
      if (!source || !this.routine.seen(source, this.now())) this.changed();
      return;
    }
    const records = this.observer.takeRecords();
    // What a chain that isn't a loop changes, frame by frame, is the animation the window is for: always news.
    if (event === 'other' && pageChanged(records)) this.changed();
  };

  /** Changes made outside any frame: news unless every element they landed on changes every few seconds anyway. */
  private heard(records: MutationRecord[]): void {
    const now = this.now();
    let news = false;
    for (const target of new Set(records.filter((r) => pageChanged([r])).map((r) => r.target))) {
      if (!this.routine.seen(target, now)) news = true;
    }
    if (news) this.changed();
  }
}
