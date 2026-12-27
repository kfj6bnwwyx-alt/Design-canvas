import { createElement, type RefObject } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CameraHold, type Keep } from './cameraHold.ts';
import { type CameraApi, useCamera } from './useCamera.ts';

describe('CameraHold', () => {
  it('passes moves through what holds it, and leaves them alone when let go', () => {
    const hold = new CameraHold();
    const now = { x: 0, y: 0, z: 1 };
    const want = { x: 9, y: 9, z: 3 };
    expect(hold.apply(want, now)).toBe(want);
    hold.set((w, n) => ({ ...n, y: w.y }));
    expect(hold.apply(want, now)).toEqual({ x: 0, y: 9, z: 1 });
    hold.set(null);
    expect(hold.apply(want, now)).toBe(want);
  });
});

/** The camera over a 1000×800 viewport; rendered to a string, so no effect runs. */
function camera(): CameraApi {
  const viewport = {
    current: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 800 }) },
  } as unknown as RefObject<HTMLElement>;
  const made: CameraApi[] = [];
  renderToStaticMarkup(
    createElement(() => {
      made.push(useCamera(viewport, () => 0));
      return null;
    }),
  );
  return made[0];
}

describe('a held camera', () => {
  /** Only ever lets the view move up and down. */
  const upAndDown: Keep = (want, now) => ({ ...now, y: want.y });

  beforeEach(() => {
    // An animation that never gets a frame, so it stays on its way.
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('keeps every move through what holds it, until let go', () => {
    const cam = camera();
    cam.hold(upAndDown);
    cam.setView((v) => ({ ...v, x: 5, y: 7 }));
    expect(cam.getView()).toEqual({ x: 0, y: 7, z: 1 });
    cam.jumpTo({ x: 9, y: 9, z: 3 });
    expect(cam.getView()).toEqual({ x: 0, y: 9, z: 1 });
    cam.hold(null);
    cam.jumpTo({ x: 9, y: 9, z: 3 });
    expect(cam.getView()).toEqual({ x: 9, y: 9, z: 3 });
  });

  it('moves from where an animation is heading, not from the view it has got to', () => {
    const cam = camera();
    cam.animateTo({ x: 100, y: 50, z: 2 });
    cam.hold(upAndDown);
    cam.setView((v) => ({ ...v, y: v.y + 10 }));
    expect(cam.getView()).toEqual({ x: 100, y: 60, z: 2 });
  });

  it('holds where animations and zoom steps are heading', () => {
    const cam = camera();
    cam.hold(upAndDown);
    cam.animateTo({ x: 100, y: 50, z: 2 });
    cam.zoomTo(() => 4);
    cam.setView((v) => v);
    expect(cam.getView()).toMatchObject({ x: 0, z: 1 });
  });

  it('tells what holds it where the camera is heading, for a jump and for an animation', () => {
    const cam = camera();
    cam.animateTo({ x: 100, y: 50, z: 2 });
    cam.hold(upAndDown);
    cam.jumpTo({ x: 9, y: 60, z: 3 });
    expect(cam.getView()).toEqual({ x: 100, y: 60, z: 2 });

    cam.hold(null);
    cam.animateTo({ x: 300, y: 70, z: 4 });
    cam.hold(upAndDown);
    cam.animateTo({ x: 9, y: 80, z: 3 });
    // Where that second animation is heading, as a move made on the way reads it.
    cam.setView((v) => v);
    expect(cam.getView()).toEqual({ x: 300, y: 80, z: 4 });
  });

  it('applies a move to the view itself when not held', () => {
    const cam = camera();
    cam.animateTo({ x: 100, y: 50, z: 2 });
    cam.setView((v) => ({ ...v, y: v.y + 10 }));
    expect(cam.getView()).toEqual({ x: 0, y: 10, z: 1 });
  });
});
