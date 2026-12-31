import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Size, View } from '../model/viewport.ts';
import { CameraSpring, SizeSpring } from './camera.ts';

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
    for (const cb of due) cb(now);
  }
}

const size = (width: number): Size => ({ width, height: 800 });

describe('SizeSpring', () => {
  it('settles exactly on the target without overshoot, in well under a second', () => {
    const seen: Size[] = [];
    const spring = new SizeSpring((s) => seen.push(s));
    spring.animate(size(1280), size(768));
    run(1000);
    expect(frames.length).toBe(0);
    expect(seen.at(-1)!.width).toBe(768);
    expect(Math.min(...seen.map((s) => s.width))).toBeGreaterThanOrEqual(768);
    expect(seen.length * (1000 / 60)).toBeLessThan(700);
    // Most of the move happens early.
    expect(seen[Math.round(350 / (1000 / 60))].width).toBeLessThan(800);
  });

  it('retargets mid-flight from where it is, without jumping', () => {
    const seen: Size[] = [];
    const spring = new SizeSpring((s) => seen.push(s));
    spring.animate(size(1280), size(390));
    run(100);
    const mid = seen.at(-1)!.width;
    spring.animate(size(9999), size(1440)); // `from` ignored while moving
    run(16);
    expect(Math.abs(seen.at(-1)!.width - mid)).toBeLessThan(60);
    run(1000);
    expect(seen.at(-1)!.width).toBe(1440);
  });

  it('stops dead on cancel, and jumps when reduced motion is on', () => {
    const seen: Size[] = [];
    const spring = new SizeSpring((s) => seen.push(s));
    spring.animate(size(1280), size(768));
    run(50);
    spring.cancel();
    const count = seen.length;
    run(500);
    expect(seen.length).toBe(count);

    reduced = true;
    spring.animate(size(1280), size(390));
    expect(seen.at(-1)!.width).toBe(390);
  });
});

describe('CameraSpring', () => {
  it('zooms evenly and keeps the viewport centre on the same world point', () => {
    const seen: View[] = [];
    const camera = new CameraSpring((v) => seen.push(v));
    // World point 500 sits at the viewport centre (x=500 at z=1, x=-500 at z=2).
    camera.animate({ x: 0, y: 0, z: 1 }, { x: -500, y: 0, z: 2 }, 1000, 800);
    expect(camera.target).toEqual({ x: -500, y: 0, z: 2 });
    run(1000);
    for (const v of seen) expect((500 - v.x) / v.z).toBeCloseTo(500);
    expect(seen.at(-1)!.z).toBeCloseTo(2);
    expect(camera.target).toBeNull();
  });
});
