import { nextFrame } from './frames.ts';

/**
 * The inspector's per-frame work, run only while there is something on the
 * page to follow. A board holds many screens and most of them show nothing of
 * ours, so a loop that never stopped would keep every one of them busy.
 */
export class FrameLoop {
  private running = false;

  constructor(
    private readonly tick: () => void,
    /** Whether anything still needs following; asked after each tick. */
    private readonly busy: () => boolean,
    /** The browser's own frames: the page's may be held, and this loop is what lets them go. */
    private readonly request: (fn: () => void) => void = nextFrame,
  ) {}

  /** Something may have changed: tick on the next frame, and keep going while busy. */
  wake(): void {
    if (this.running) return;
    this.running = true;
    this.request(this.step);
  }

  /** A tick that throws (the page's code, reached while measuring) is reported as it would be, and the loop goes on. */
  private readonly step = (): void => {
    try {
      this.tick();
    } finally {
      this.next();
    }
  };

  private next(): void {
    this.running = false;
    if (!this.busy()) return;
    this.running = true;
    this.request(this.step);
  }
}
