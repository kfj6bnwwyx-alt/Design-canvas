import { describe, expect, it } from 'vitest';
import {
  BUDGET_MS,
  Leeway,
  MAX_RUN_MS,
  MIN_OPEN_MS,
  QUIET_MS,
  REFILL_PER_MINUTE,
  RESERVE_MS,
  WINDOW_MS,
} from './leeway.ts';

function setUp() {
  const clock = { now: 0 };
  const leeway = new Leeway(() => clock.now);
  return { clock, leeway };
}

/** The page changing every `every` ms until `until`. */
function changing(clock: { now: number }, leeway: Leeway, every: number, until: number) {
  for (; clock.now < until; clock.now += every) leeway.stir();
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

  it('carries on while the page keeps changing, but not past a run of `MAX_RUN_MS`', () => {
    const { clock, leeway } = setUp();
    leeway.stir();
    clock.now = 1000;
    expect(leeway.stir()).toBe(1000 + WINDOW_MS);
    changing(clock, leeway, 100, 20_000);
    expect(leeway.openFor).toBe(MAX_RUN_MS);
    expect(leeway.open).toBe(false);
  });

  it('opens again only once the page has been quiet, so a clock is held for good after its first run', () => {
    const { clock, leeway } = setUp();
    changing(clock, leeway, 1000, 600_000);
    expect(leeway.openFor).toBe(MAX_RUN_MS);
    clock.now += QUIET_MS;
    expect(leeway.stir()).not.toBeNull();
  });

  it('lets each change of a page that changes now and then run, out of a budget that fills up again', () => {
    const { clock, leeway } = setUp();
    // A toast every five seconds, for a minute: each one gets a window.
    let opened = 0;
    for (; clock.now < 60_000; clock.now += 5000) if (leeway.stir() !== null) opened++;
    expect(opened).toBe(12);
    expect(leeway.openFor).toBeLessThanOrEqual(BUDGET_MS + REFILL_PER_MINUTE + 1);
  });

  it('keeps a page that changes every few seconds to a share of the time', () => {
    const { clock, leeway } = setUp();
    changing(clock, leeway, QUIET_MS, 600_000);
    expect(leeway.openFor).toBeLessThanOrEqual(BUDGET_MS + 10 * REFILL_PER_MINUTE + 1);
  });

  it('opens only with enough in hand to be worth it', () => {
    const { clock, leeway } = setUp();
    // Spend it all on changes far apart.
    for (; leeway.budgetLeft >= MIN_OPEN_MS; clock.now += QUIET_MS) leeway.stir();
    const before = leeway.budgetLeft;
    expect(before).toBeLessThan(MIN_OPEN_MS);
    expect(leeway.stir()).toBeNull();
    clock.now += (MIN_OPEN_MS / REFILL_PER_MINUTE) * 60_000;
    expect(leeway.stir()).not.toBeNull();
  });

  it('opens shorter windows as the budget runs low, so changes that come often each still get one', () => {
    const { clock, leeway } = setUp();
    // A chat's messages, every three seconds for a minute.
    const lengths: number[] = [];
    for (; clock.now < 60_000; clock.now += 3000) {
      const closes = leeway.stir();
      lengths.push(closes === null ? 0 : closes - clock.now);
    }
    expect(lengths[0]).toBe(WINDOW_MS);
    expect(Math.min(...lengths)).toBeGreaterThanOrEqual(MIN_OPEN_MS);
    expect(lengths.at(-1)).toBeLessThan(WINDOW_MS);
    expect(leeway.openFor).toBeLessThanOrEqual(BUDGET_MS + REFILL_PER_MINUTE + 1);
  });

  it('opens a full window while there is `RESERVE_MS` more than that in hand, and a shorter one after', () => {
    const { clock, leeway } = setUp();
    expect(BUDGET_MS - WINDOW_MS).toBeGreaterThanOrEqual(RESERVE_MS);
    expect(leeway.stir()).toBe(WINDOW_MS);
    clock.now = WINDOW_MS + 100;
    const inHand = leeway.budgetLeft;
    expect(leeway.stir()).toBe(clock.now + inHand - RESERVE_MS);
    // Filled up again, a full one.
    clock.now += 60_000;
    expect(leeway.stir()).toBe(clock.now + WINDOW_MS);
  });

  it('carries a short window on only as far as it opened, so two signs of one change take no more', () => {
    const { clock, leeway } = setUp();
    // Spend it down to where a window opens short.
    leeway.stir();
    clock.now = WINDOW_MS + 100;
    const closes = leeway.stir() as number;
    expect(closes - clock.now).toBeLessThan(WINDOW_MS);
    const left = leeway.budgetLeft;
    // The timer that changed the page, then the change it made: heard twice, at once.
    expect(leeway.stir()).toBe(closes);
    expect(leeway.budgetLeft).toBe(left);
  });

  it('gives back what was left when closed early', () => {
    const { clock, leeway } = setUp();
    leeway.stir();
    clock.now = 100;
    leeway.close();
    expect(leeway.open).toBe(false);
    expect(leeway.openFor).toBe(100);
  });
});
