import { describe, expect, it } from 'vitest';
import { BUDGET_MS, Leeway, MIN_OPEN_MS, REFILL_PER_MINUTE, WINDOW_MS } from './leeway.ts';

function setUp() {
  const clock = { now: 0 };
  const leeway = new Leeway(() => clock.now);
  return { clock, leeway };
}

describe('Leeway', () => {
  it('is closed until the page changes, then open for a while', () => {
    const { clock, leeway } = setUp();
    expect(leeway.open).toBe(false);
    expect(leeway.stir()).toBe(WINDOW_MS);
    clock.now = WINDOW_MS - 1;
    expect(leeway.open).toBe(true);
    clock.now = WINDOW_MS;
    expect(leeway.open).toBe(false);
  });

  it('stays open while the page keeps changing, up to its budget', () => {
    const { clock, leeway } = setUp();
    leeway.stir();
    clock.now = 1000;
    expect(leeway.stir()).toBe(1000 + WINDOW_MS);
    // Changing every 100 ms for 20 s: open only as long as the budget lasts.
    for (; clock.now <= 20_000; clock.now += 100) leeway.stir();
    expect(leeway.openFor).toBeLessThanOrEqual(BUDGET_MS + (20 / 60) * REFILL_PER_MINUTE + MIN_OPEN_MS);
    expect(leeway.openFor).toBeGreaterThanOrEqual(BUDGET_MS);
  });

  it('fills up again over time, and opens only with enough to be worth it', () => {
    const { clock, leeway } = setUp();
    for (; clock.now <= 20_000; clock.now += 100) leeway.stir();
    clock.now += WINDOW_MS;
    expect(leeway.open).toBe(false);
    expect(leeway.stir()).toBeNull();
    clock.now += (MIN_OPEN_MS / REFILL_PER_MINUTE) * 60_000;
    expect(leeway.stir()).not.toBeNull();
    expect(leeway.open).toBe(true);
  });

  it('gives back what was left when closed early', () => {
    const { clock, leeway } = setUp();
    leeway.stir();
    clock.now = 100;
    leeway.close();
    expect(leeway.open).toBe(false);
    // Nearly all of it is left: a long run of changes stays open nearly the whole budget again.
    leeway.stir();
    for (; clock.now < 20_000; clock.now += 100) leeway.stir();
    expect(leeway.openFor).toBeGreaterThan(BUDGET_MS - 200 + 100);
  });

  it('keeps a page that changes every second, as a clock does, from running for long', () => {
    const { clock, leeway } = setUp();
    for (; clock.now < 600_000; clock.now += 1000) leeway.stir();
    // Ten minutes: the first budget, then a little each minute.
    expect(leeway.openFor).toBeLessThanOrEqual(BUDGET_MS + 10 * REFILL_PER_MINUTE);
    expect(leeway.openFor / 600_000).toBeLessThan(0.08);
  });
});
