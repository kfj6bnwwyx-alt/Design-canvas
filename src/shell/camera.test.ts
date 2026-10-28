import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CameraSpring, type Shot, type Step } from './camera.ts';

// A fake 60fps clock driving requestAnimationFrame by hand.
let frames: ((t: number) => void)[] = [];
let now = 0;
let reduced = false;

beforeEach(() => {
  frames = [];
  now = 0;
  reduced = false;
  Object.assign(globalThis, {
    requestAnimationFrame: (cb: (t: number) => void) => frames.push(cb),
    cancelAnimationFrame: () => (frames = []),
    matchMedia: () => ({ matches: reduced }),
  });
  globalThis.performance.now = () => now;
});
afterEach(() => {
  frames = [];
});

/** Advance the fake clock by up to `ms`, running due frames. */
function run(ms: number): void {
  const end = now + ms;
  while (frames.length && now < end) {
    now += 1000 / 60;
    const due = frames;
    frames = [];
    due.forEach((cb) => cb(now));
  }
}

const shot = (x: number, z: number, width: number): Shot => ({ view: { x, y: 0, z }, size: { width, height: 800 } });

describe('CameraSpring', () => {
  it('settles exactly on the target without overshoot, in well under a second', () => {
    const seen: Step[] = [];
    const spring = new CameraSpring((s) => seen.push(s));
    spring.animate(shot(0, 1, 1280), shot(0, 1, 768), 1000, 800);
    run(1000);
    expect(spring.running).toBe(false);
    expect(seen.at(-1)!.size.width).toBe(768);
    expect(Math.min(...seen.map((s) => s.size.width))).toBeGreaterThanOrEqual(768);
    expect(seen.length * (1000 / 60)).toBeLessThan(700);
    // Most of the move happens early.
    expect(seen[Math.round(350 / (1000 / 60))].size.width).toBeLessThan(800);
  });

  it('retargets mid-flight from where it is, without jumping', () => {
    const seen: Step[] = [];
    const spring = new CameraSpring((s) => seen.push(s));
    spring.animate(shot(0, 1, 1280), shot(0, 1, 390), 1000, 800);
    run(100);
    const mid = seen.at(-1)!.size.width;
    spring.animate(shot(0, 1, 9999), shot(0, 1, 1440), 1000, 800); // `from` ignored while moving
    run(16);
    expect(Math.abs(seen.at(-1)!.size.width - mid)).toBeLessThan(60);
    run(1000);
    expect(seen.at(-1)!.size.width).toBe(1440);
  });

  it('zooms evenly and keeps the viewport centre on the same world point', () => {
    const seen: Step[] = [];
    const spring = new CameraSpring((s) => seen.push(s));
    // World point 500 sits at the viewport centre (x=500 at z=1, x=-500 at z=2).
    spring.animate(shot(0, 1, 100), shot(-500, 2, 100), 1000, 800);
    run(1000);
    for (const s of seen) expect((500 - s.view!.x) / s.view!.z).toBeCloseTo(500);
    expect(seen.at(-1)!.view!.z).toBeCloseTo(2);
  });

  it('stops dead on cancel, and jumps when reduced motion is on', () => {
    const seen: Step[] = [];
    const spring = new CameraSpring((s) => seen.push(s));
    spring.animate(shot(0, 1, 1280), shot(0, 1, 768), 1000, 800);
    run(50);
    spring.cancel();
    const count = seen.length;
    run(500);
    expect(seen.length).toBe(count);

    reduced = true;
    spring.animate(shot(0, 1, 1280), shot(0, 1, 390), 1000, 800);
    expect(seen.at(-1)!.size.width).toBe(390);
    expect(spring.running).toBe(false);
  });

  it('lets the user take the camera while the frame keeps resizing', () => {
    const seen: Step[] = [];
    const spring = new CameraSpring((s) => seen.push(s));
    spring.animate(shot(0, 1, 1280), shot(200, 0.5, 768), 1000, 800);
    run(50);
    spring.releaseView();
    run(1000);
    expect(seen.at(-1)).toEqual({ view: null, size: { width: 768, height: 800 } });
    expect(spring.running).toBe(false);
  });
});
