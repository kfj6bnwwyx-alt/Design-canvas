import { describe, expect, it } from 'vitest';
import type { Candidate } from './resting.ts';
import { RESHARPEN_GAP, SHARPEN_AFTER, Sharpener, SOFT_AFTER, sharpKey, zoomStep } from './restingSharpen.ts';

const screen = (id: string, over: Partial<Candidate> = {}): Candidate => ({
  id,
  resting: true,
  using: false,
  lastUsed: 0,
  needsPage: false,
  atStart: true,
  snapshotAt: 1,
  loadedAt: 1,
  inView: true,
  ...over,
});
const calm = { moving: () => false, visible: () => true };
const samePage = () => 'page|390';

const looking = (s: Sharpener, cands: Candidate[], zoom: number, at: number, key: (id: string) => string = samePage) =>
  s.plan(cands, { zoom, density: 1, now: at, calm, keyOf: (c) => key(c.id) });

describe('zoomStep', () => {
  it('is 1 up to about 100%, then the step that covers the zoom, no more than pictures are drawn at', () => {
    expect([0.4, 1, 1.05].map((z) => zoomStep(z, 1))).toEqual([1, 1, 1]);
    expect([1.2, 1.5, 1.8, 2.5, 8].map((z) => zoomStep(z, 1))).toEqual([1.5, 1.5, 2, 3, 3]);
    // Pictures are drawn at 3 px for one at most, so a 2x screen has nothing to gain past 1.5.
    expect(zoomStep(4, 2)).toBe(1.5);
    expect(zoomStep(4, 3)).toBe(1);
  });
});

describe('Sharpener', () => {
  it('wakes a screen looked at above 100% for a while, and not before', () => {
    const s = new Sharpener();
    expect(looking(s, [screen('a')], 2, 0)).toEqual([]);
    expect(looking(s, [screen('a')], 2, SHARPEN_AFTER - 1)).toEqual([]);
    expect(looking(s, [screen('a')], 2, SHARPEN_AFTER)).toEqual(['a']);
    expect(s.zoomFor('a')).toBe(2);
  });

  it('asks once per page for a step, and again only for a higher one', () => {
    const s = new Sharpener();
    const cands = [screen('a'), screen('b')];
    looking(s, cands, 2, 0);
    expect(looking(s, cands, 2, SHARPEN_AFTER)).toEqual(['a']);
    // Both show the one snapshot, so both take it that way.
    expect([s.zoomFor('a'), s.zoomFor('b')]).toEqual([2, 2]);
    expect(looking(s, cands, 2, SHARPEN_AFTER * 9)).toEqual([]);
    expect(looking(s, cands, 1.5, SHARPEN_AFTER * 10)).toEqual([]);
    expect(looking(s, cands, 3, SHARPEN_AFTER * 11)).toEqual([]);
    expect(looking(s, cands, 3, SHARPEN_AFTER * 12)).toEqual(['a']);
    expect(s.zoomFor('a')).toBe(3);
  });

  it('starts waiting again when the zoom step changes, and retakes nothing back at 100%', () => {
    const s = new Sharpener();
    looking(s, [screen('a')], 2, 0);
    expect(looking(s, [screen('a')], 1, SHARPEN_AFTER)).toEqual([]);
    expect(looking(s, [screen('a')], 2, SHARPEN_AFTER + 1)).toEqual([]);
    expect(looking(s, [screen('a')], 1, SHARPEN_AFTER * 5)).toEqual([]);
    expect(s.zoomFor('a')).toBe(1);
  });

  it('leaves screens out of view, live, in use or with nothing to stand as, and never while the board moves', () => {
    const s = new Sharpener();
    const cands = [
      screen('far', { inView: false }),
      screen('live', { resting: false }),
      screen('used', { using: true }),
      screen('bare', { snapshotAt: null }),
    ];
    looking(s, cands, 2, 0, (id) => id);
    expect(looking(s, cands, 2, SHARPEN_AFTER, (id) => id)).toEqual([]);
    const moving = { moving: () => true, visible: () => true };
    looking(s, [screen('a')], 2, 0);
    expect(s.plan([screen('a')], { zoom: 2, density: 1, now: SHARPEN_AFTER, calm: moving, keyOf: samePage })).toEqual(
      [],
    );
  });

  it('wakes no more at once than a refresh does, counting those already loading', () => {
    const s = new Sharpener();
    const cands = ['a', 'b', 'c'].map((id) => screen(id));
    looking(s, cands, 2, 0, (id) => id);
    expect(looking(s, cands, 2, SHARPEN_AFTER, (id) => id)).toEqual(['a', 'b']);
    const loading = [screen('a', { waking: true }), screen('b', { waking: true }), screen('c')];
    expect(looking(s, loading, 2, SHARPEN_AFTER + 1, (id) => id)).toEqual([]);
    expect(looking(s, [screen('c')], 2, SHARPEN_AFTER + 2, (id) => id)).toEqual(['c']);
  });
});

describe('Sharpener, when a soft copy takes a sharp one’s place', () => {
  const soft = { sharp: false, wasSharp: true };
  /** A screen already sharpened at 2, at this time. */
  const sharpened = () => {
    const s = new Sharpener();
    looking(s, [screen('a')], 2, 0);
    looking(s, [screen('a')], 2, SHARPEN_AFTER);
    s.kept(samePage(), { sharp: true, wasSharp: false, now: SHARPEN_AFTER });
    return s;
  };
  const at = (s: Sharpener, now: number, zoom = 2) => looking(s, [screen('a')], zoom, now);

  it('asks again once it has stood a while', () => {
    const s = sharpened();
    s.kept(samePage(), { ...soft, now: 10_000 });
    expect(at(s, 10_000 + SOFT_AFTER - 1)).toEqual([]);
    expect(at(s, 10_000 + SOFT_AFTER)).toEqual(['a']);
    expect(at(s, 10_000 + SOFT_AFTER * 9)).toEqual([]);
  });

  it('does not ask where a sharp one came back by itself, or none was ever sharp', () => {
    const s = sharpened();
    s.kept(samePage(), { ...soft, now: 10_000 });
    s.kept(samePage(), { sharp: true, wasSharp: false, now: 12_000 });
    expect(at(s, 10_000 + SOFT_AFTER)).toEqual([]);
    s.kept(samePage(), { sharp: false, wasSharp: false, now: 50_000 });
    expect(at(s, 50_000 + SOFT_AFTER)).toEqual([]);
  });

  it('keeps it in mind through more plain copies and while the board is at 100%', () => {
    const s = sharpened();
    s.kept(samePage(), { ...soft, now: 10_000 });
    s.kept(samePage(), { sharp: false, wasSharp: false, now: 11_000 });
    expect(at(s, 10_000 + SOFT_AFTER, 1)).toEqual([]);
    expect(at(s, 60_000)).toEqual([]);
    expect(at(s, 60_000 + SHARPEN_AFTER)).toEqual(['a']);
  });

  it('asks at most once in a while for a page that changes every time it loads', () => {
    const s = sharpened();
    const woken: number[] = [];
    for (let now = 10_000; now <= 10_000 + RESHARPEN_GAP * 2; now += 1000) {
      s.kept(samePage(), { ...soft, now: now - SOFT_AFTER });
      if (at(s, now).length) woken.push(now);
    }
    expect(woken).toEqual([10_000, 10_000 + RESHARPEN_GAP, 10_000 + RESHARPEN_GAP * 2]);
  });

  it('matches screens by page and width, an anchor aside', () => {
    expect(sharpKey('/a#top', 390)).toBe(sharpKey('/a', 390));
    expect(sharpKey('/a', 390)).not.toBe(sharpKey('/a', 1440));
  });
});
