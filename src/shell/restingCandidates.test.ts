import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { candidate, candidates, type Facts } from './restingCandidates.ts';

const frame = (id: string, over: Partial<FrameModel> = {}): FrameModel => ({
  id,
  path: '/shop',
  device: 'Laptop',
  x: 0,
  y: 0,
  ...over,
});

function facts(frames: FrameModel[], over: Partial<Facts> = {}): Facts {
  return {
    frames,
    sizes: {},
    view: { x: 0, y: 0, z: 1 },
    stage: { width: 1000, height: 800 },
    using: new Set(),
    needsPage: new Set(),
    lastUsed: new Map(),
    resting: () => false,
    waking: () => false,
    touched: () => false,
    loadedAt: () => null,
    wokeAt: () => null,
    snapshotAt: () => null,
    ...over,
  };
}

describe('a screen as the plan takes it', () => {
  it('carries what the board knows of it', () => {
    const f = frame('a');
    const c = candidate(
      f,
      facts([f], {
        using: new Set(['a']),
        needsPage: new Set(['a']),
        lastUsed: new Map([['a', 500]]),
        resting: () => true,
        waking: () => true,
        touched: () => true,
        loadedAt: () => 100,
        snapshotAt: () => 300,
      }),
    );
    expect(c).toEqual({
      id: 'a',
      resting: true,
      waking: true,
      using: true,
      lastUsed: 500,
      needsPage: true,
      atStart: false,
      snapshotAt: 300,
      loadedAt: 100,
      inView: true,
    });
  });

  it('looks for its snapshot by its page and its device’s width', () => {
    const f = frame('a', { path: '/cart', device: 'Mobile' });
    const asked: unknown[] = [];
    candidate(
      f,
      facts([f], {
        snapshotAt: (path, width) => {
          asked.push([path, width]);
          return null;
        },
      }),
    );
    expect(asked).toEqual([['/cart', 390]]);
  });

  it('counts waking it as using it', () => {
    const f = frame('a');
    const c = candidate(f, facts([f], { lastUsed: new Map([['a', 500]]), wokeAt: () => 900 }));
    expect(c.lastUsed).toBe(900);
    expect(candidate(f, facts([f], { lastUsed: new Map([['a', 1500]]), wokeAt: () => 900 })).lastUsed).toBe(1500);
  });

  it('is out of view when its box is off the stage, whatever the zoom', () => {
    const far = frame('far', { x: 5000 });
    expect(candidate(far, facts([far])).inView).toBe(false);
    expect(candidate(far, facts([far], { view: { x: 0, y: 0, z: 0.1 } })).inView).toBe(true);
  });

  it('is made for every screen, in the board’s order', () => {
    const list = [frame('a'), frame('b'), frame('c')];
    expect(candidates(facts(list)).map((c) => c.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('a screen whose page changed in another screen', () => {
  it('carries when, so it is woken to take a new snapshot', () => {
    const f = frame('a');
    expect(candidate(f, facts([f], { staleSince: () => 77 })).staleSince).toBe(77);
    expect(candidate(f, facts([f])).staleSince).toBeUndefined();
  });
});
