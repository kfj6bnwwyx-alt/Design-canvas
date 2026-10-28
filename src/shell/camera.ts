import type { View } from './viewport.ts';

export interface Size {
  width: number;
  height: number;
}

export interface Shot {
  view: View;
  size: Size;
}

/** What a frame applies: `view` is null once the user has taken the camera. */
export interface Step {
  view: View | null;
  size: Size;
}

// A critically damped spring: no overshoot, most of the move in ~350ms,
// settled by ~550ms; a new target mid-flight keeps the current velocity.
const STIFFNESS = 280;
const DAMPING = 2 * Math.sqrt(STIFFNESS);
// Settle thresholds per channel: centre x/y (world px), log zoom, width, height.
// Half a pixel: the frame snaps to its exact size (breakpoint edges sit on
// device widths) instead of creeping the last fraction of a pixel.
const EPS = [0.5, 0.5, 0.001, 0.5, 0.5];
const VIEW = [0, 1, 2];

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Animates the canvas camera and the device frame size together. The camera
 * is sprung as "world point at the viewport centre" plus log zoom, so zooming
 * feels even and the frame's centre travels in a straight line.
 */
export class CameraSpring {
  private raf = 0;
  private last = 0;
  private pos: number[] = [];
  private vel: number[] = [];
  private target: number[] = [];
  private vw = 0;
  private vh = 0;
  /** The user grabbed the camera mid-flight; only the frame size keeps animating. */
  private viewReleased = false;

  constructor(private readonly apply: (step: Step) => void) {}

  get running(): boolean {
    return this.raf !== 0;
  }

  /** Spring from `from` (ignored when already moving) to `to` in a vw×vh viewport. */
  animate(from: Shot, to: Shot, vw: number, vh: number): void {
    this.vw = vw;
    this.vh = vh;
    if (reducedMotion()) {
      this.cancel();
      this.apply(to);
      return;
    }
    const start = this.encode(from);
    if (!this.raf) {
      this.pos = start;
      this.vel = this.pos.map(() => 0);
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    } else if (this.viewReleased) {
      // Pick the camera back up from wherever the user left it.
      for (const i of VIEW) [this.pos[i], this.vel[i]] = [start[i], 0];
    }
    this.viewReleased = false;
    this.target = this.encode(to);
  }

  /** User input (wheel, drag, pinch) takes the camera; a frame resize carries on. */
  releaseView(): void {
    this.viewReleased = true;
  }

  /** Stop everything where it is. */
  cancel(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.viewReleased = false;
  }

  private tick = (now: number) => {
    const dt = Math.min((now - this.last) / 1000, 1 / 30);
    this.last = now;
    let settled = true;
    for (let i = 0; i < this.pos.length; i++) {
      if (this.viewReleased && VIEW.includes(i)) continue;
      const a = -STIFFNESS * (this.pos[i] - this.target[i]) - DAMPING * this.vel[i];
      this.vel[i] += a * dt;
      this.pos[i] += this.vel[i] * dt;
      if (Math.abs(this.pos[i] - this.target[i]) > EPS[i] || Math.abs(this.vel[i]) > EPS[i] * 10) settled = false;
    }
    const released = this.viewReleased;
    if (settled) {
      this.pos = this.pos.map((p, i) => (released && VIEW.includes(i) ? p : this.target[i]));
      this.raf = 0;
      this.viewReleased = false;
    } else {
      this.raf = requestAnimationFrame(this.tick);
    }
    const shot = this.decode(this.pos);
    this.apply({ view: released ? null : shot.view, size: shot.size });
  };

  private encode({ view, size }: Shot): number[] {
    return [(this.vw / 2 - view.x) / view.z, (this.vh / 2 - view.y) / view.z, Math.log(view.z), size.width, size.height];
  }

  private decode([cx, cy, lz, width, height]: number[]): Shot {
    const z = Math.exp(lz);
    return { view: { x: this.vw / 2 - cx * z, y: this.vh / 2 - cy * z, z }, size: { width, height } };
  }
}
