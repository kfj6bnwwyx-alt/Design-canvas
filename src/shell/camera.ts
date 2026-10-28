import type { View } from './viewport.ts';

export interface Size {
  width: number;
  height: number;
}

// A critically damped spring: no overshoot, most of the move in ~350ms,
// settled by ~550ms; a new target mid-flight keeps the current velocity.
const STIFFNESS = 280;
const DAMPING = 2 * Math.sqrt(STIFFNESS);

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Springs a vector of numbers towards a target. `eps` is the settle threshold
 * per channel; on settling the values snap exactly to the target.
 */
export class Spring {
  private raf = 0;
  private last = 0;
  private pos: number[] = [];
  private vel: number[] = [];
  private target: number[] = [];

  constructor(
    private readonly apply: (values: number[]) => void,
    private readonly eps: number[],
  ) {}

  get running(): boolean {
    return this.raf !== 0;
  }

  /** Spring from `from` (ignored when already moving) to `target`. */
  to(from: number[], target: number[]): void {
    this.target = target;
    if (reducedMotion()) {
      this.cancel();
      this.apply(target);
      return;
    }
    if (!this.raf) {
      this.pos = [...from];
      this.vel = from.map(() => 0);
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    }
  }

  /** Stop where it is. */
  cancel(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private tick = (now: number) => {
    const dt = Math.min((now - this.last) / 1000, 1 / 30);
    this.last = now;
    let settled = true;
    for (let i = 0; i < this.pos.length; i++) {
      const a = -STIFFNESS * (this.pos[i] - this.target[i]) - DAMPING * this.vel[i];
      this.vel[i] += a * dt;
      this.pos[i] += this.vel[i] * dt;
      if (Math.abs(this.pos[i] - this.target[i]) > this.eps[i] || Math.abs(this.vel[i]) > this.eps[i] * 10)
        settled = false;
    }
    if (settled) {
      this.pos = [...this.target];
      this.raf = 0;
    } else {
      this.raf = requestAnimationFrame(this.tick);
    }
    this.apply(this.pos);
  };
}

/**
 * The canvas camera, sprung as "world point at the viewport centre" plus log
 * zoom, so zooming feels even and the centre travels in a straight line.
 */
export class CameraSpring {
  private readonly spring: Spring;
  private vw = 0;
  private vh = 0;
  private aim: View | null = null;

  constructor(apply: (view: View) => void) {
    this.spring = new Spring((v) => apply(this.decode(v)), [0.5, 0.5, 0.001]);
  }

  get running(): boolean {
    return this.spring.running;
  }

  /** Where a running animation is heading, so repeated zoom steps build on it. */
  get target(): View | null {
    return this.spring.running ? this.aim : null;
  }

  animate(from: View, to: View, vw: number, vh: number): void {
    this.vw = vw;
    this.vh = vh;
    this.aim = to;
    this.spring.to(this.encode(from), this.encode(to));
  }

  /** User input (wheel, drag, pinch) takes the camera immediately. */
  cancel(): void {
    this.spring.cancel();
  }

  private encode(v: View): number[] {
    return [(this.vw / 2 - v.x) / v.z, (this.vh / 2 - v.y) / v.z, Math.log(v.z)];
  }

  private decode([cx, cy, lz]: number[]): View {
    const z = Math.exp(lz);
    return { x: this.vw / 2 - cx * z, y: this.vh / 2 - cy * z, z };
  }
}

/**
 * A frame's drawn size. Half-pixel settling snaps it to its exact size
 * (breakpoint edges sit on device widths) instead of creeping.
 */
export class SizeSpring {
  private readonly spring: Spring;

  constructor(apply: (size: Size) => void) {
    this.spring = new Spring(([width, height]) => apply({ width, height }), [0.5, 0.5]);
  }

  animate(from: Size, to: Size): void {
    this.spring.to([from.width, from.height], [to.width, to.height]);
  }

  cancel(): void {
    this.spring.cancel();
  }
}
