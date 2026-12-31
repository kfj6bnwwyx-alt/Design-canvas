import { describe, expect, it, vi } from 'vitest';
import { MOST_STEPS, SnapshotTrail } from './snapshotTrail.ts';

describe('the way back after links followed on snapshots', () => {
  it('goes back a page at a time, to where the first link was', () => {
    const trail = new SnapshotTrail();
    trail.followed('a', '/', '/orders');
    trail.followed('a', '/orders', '/orders/1');
    expect(trail.backTo('a', '/orders/1')).toBe('/orders');
    expect(trail.back('a', '/orders/1')).toBe('/orders');
    expect(trail.back('a', '/orders')).toBe('/');
    expect(trail.back('a', '/')).toBeNull();
    expect(trail.backTo('b', '/orders')).toBeNull();
  });

  it('has none while the screen is not where the last link took it, nor once it was sent elsewhere', () => {
    const trail = new SnapshotTrail();
    trail.followed('a', '/', '/orders');
    expect(trail.backTo('a', '/team')).toBeNull();
    trail.forget('a');
    expect(trail.backTo('a', '/orders')).toBeNull();
    expect(trail.settle('a')).toBeNull();
  });

  it('knows where the live page was left, until it is owed nothing', () => {
    const trail = new SnapshotTrail();
    trail.followed('a', '/app#/', '/app#/orders');
    trail.followed('a', '/app#/orders', '/team');
    trail.back('a', '/team');
    trail.back('a', '/app#/orders');
    expect(trail.liveAt('a')).toBe('/app#/');
    trail.settle('a');
    expect(trail.liveAt('a')).toBeUndefined();
  });

  it('gives the live page the page the screen shows, once, and ends the way back', () => {
    const trail = new SnapshotTrail();
    trail.followed('a', '/', '/orders');
    trail.followed('a', '/orders', '/team');
    trail.back('a', '/team');
    expect(trail.settle('a')).toBe('/orders');
    expect(trail.settle('a')).toBeNull();
    expect(trail.backTo('a', '/orders')).toBeNull();
  });

  it('remembers so many, and tells who listens', () => {
    const trail = new SnapshotTrail();
    const told = vi.fn();
    trail.subscribe(told);
    for (let i = 0; i < MOST_STEPS + 5; i++) trail.followed('a', `/${i}`, `/${i + 1}`);
    expect(told).toHaveBeenCalledTimes(MOST_STEPS + 5);
    let at = `/${MOST_STEPS + 5}`;
    let count = 0;
    for (let to = trail.back('a', at); to !== null; to = trail.back('a', at)) {
      at = to;
      count++;
    }
    expect(count).toBe(MOST_STEPS);
  });
});
