// Whether someone is dragging or panning the board right now (SPEC.md, "Last-seen snapshots", resting screens): the
// board wakes resting screens whose snapshots are of old code, and loading pages while the board is being moved would
// make it stutter, so that waits for a pause. A button held down is a drag or a pan in the making, and a wheel turned
// lately is one in progress. Fed by the page's own events, which a screen's page has no say in.

/** How long after the last turn of the wheel a pan is taken as going on, in ms. */
export const WHEEL_QUIET = 600;

interface Source {
  addEventListener(type: string, fn: (e: Event) => void, options?: boolean | AddEventListenerOptions): void;
  removeEventListener(type: string, fn: (e: Event) => void, options?: boolean | EventListenerOptions): void;
}

export class GestureQuiet {
  private pressed = new Set<number>();
  private wheeledAt = Number.NEGATIVE_INFINITY;

  constructor(private readonly now: () => number = Date.now) {}

  /** A button is down, or the wheel was turned in the last `WHEEL_QUIET`. */
  busy(): boolean {
    return this.pressed.size > 0 || this.now() - this.wheeledAt < WHEEL_QUIET;
  }

  private down = (e: Event): void => {
    this.pressed.add((e as PointerEvent).pointerId ?? 0);
  };
  private up = (e: Event): void => {
    this.pressed.delete((e as PointerEvent).pointerId ?? 0);
  };
  private wheel = (): void => {
    this.wheeledAt = this.now();
  };

  /** Listen on `source` (the window); returns how to stop. Capturing, so nothing in the page can hide a press from it. */
  watch(source: Source = window): () => void {
    const on = { capture: true, passive: true } as const;
    source.addEventListener('pointerdown', this.down, on);
    source.addEventListener('pointerup', this.up, on);
    source.addEventListener('pointercancel', this.up, on);
    source.addEventListener('wheel', this.wheel, on);
    return () => {
      source.removeEventListener('pointerdown', this.down, true);
      source.removeEventListener('pointerup', this.up, true);
      source.removeEventListener('pointercancel', this.up, true);
      source.removeEventListener('wheel', this.wheel, true);
    };
  }
}
