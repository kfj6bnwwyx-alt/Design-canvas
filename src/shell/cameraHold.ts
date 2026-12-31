import type { View } from '../model/viewport.ts';

/** What a held camera makes of a move: the view to take when asked for `want`, where the camera is at `now`. */
export type Keep = (want: View, now: View) => View;

/** What the camera's moves pass through while something holds it to a place. */
export class CameraHold {
  private keep: Keep | null = null;

  get held(): boolean {
    return this.keep !== null;
  }

  set(keep: Keep | null): void {
    this.keep = keep;
  }

  apply(want: View, now: View): View {
    return this.keep ? this.keep(want, now) : want;
  }
}
