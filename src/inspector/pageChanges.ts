// Whether a held page changes from outside its animation loops (lateFrames.ts): a change to its document made from a
// timer, an event or data arriving, a chain of frames started outside any frame, as a library waking its ticker
// does, or a page timer having run at all (timerWrap.ts), as one starting a tween on a held ticker changes nothing
// until the ticker's next frame. What a loop's own frame changes is no such change, or a loop that redraws the page every frame would never be
// held: right after each of a loop's callbacks (told by the frame hold, `FrameEvent`), what it changed is taken off
// the observer unread. Changes reach the observer's callback only after the script that made them, so this is the
// only way to tell whose they were. It watches only while frames are held: a screen in use costs nothing here.

import type { FrameEvent } from './frameHold.ts';
import { pageChanged } from './pageStir.ts';

const EVERYTHING: MutationObserverInit = { subtree: true, childList: true, attributes: true, characterData: true };

export class PageChanges {
  private observer: MutationObserver | null = null;

  constructor(
    /** The page changed from outside its loops. */
    private readonly changed: () => void,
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

  /** A page frame, as the frame hold tells it (`FrameHold.onFrame`). */
  readonly frame = (event: FrameEvent): void => {
    if (!this.observer) return;
    if (event === 'start' || event === 'timer') {
      this.changed();
      return;
    }
    const records = this.observer.takeRecords();
    if (event === 'other') this.heard(records);
  };

  private heard(records: MutationRecord[]): void {
    if (pageChanged(records)) this.changed();
  }
}
