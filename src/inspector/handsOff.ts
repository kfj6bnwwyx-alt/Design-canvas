// Whether a screen that is in use has been left still (SPEC.md, "Last-seen snapshots"): someone who stays in Interact
// never stops using it, so its snapshot is taken in a pause instead, when nothing has been pressed, typed, moved or
// scrolled in the page for a few seconds. Only the time of the last input is kept.

/** How long nothing has been done in the page for it to count as left still. */
export const STILL = 5000;

/** What a person does in a page. A page can make these events too, but not trusted ones, which are left out. */
const INPUTS = ['pointermove', 'pointerdown', 'pointerup', 'keydown', 'keyup', 'input', 'wheel', 'touchmove'] as const;

export class HandsOff {
  private last: number;

  constructor(private readonly now: () => number = Date.now) {
    this.last = now();
  }

  /** Follow what is done in the page. */
  follow(target: EventTarget): void {
    for (const type of INPUTS) target.addEventListener(type, this.heard, { capture: true, passive: true });
  }

  /** Nothing has been done in the page for `STILL`. */
  still(): boolean {
    return this.now() - this.last >= STILL;
  }

  private heard = (e: Event): void => {
    if (e.isTrusted) this.last = this.now();
  };
}
