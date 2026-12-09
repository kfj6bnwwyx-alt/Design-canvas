import { describe, expect, it } from 'vitest';
import { BUDGET_MS, Leeway, MAX_RUN_MS, MIN_OPEN_MS, QUIET_MS, REFILL_PER_MINUTE, WINDOW_MS } from './leeway.ts';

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

  it('says how long until a change turned away could open a window', () => {
    const { clock, leeway } = setUp();
    expect(leeway.wait).toBe(0);
    changing(clock, leeway, 1000, 10_000);
    // A clock's run spent: the page has to go quiet first.
    expect(leeway.stir()).toBeNull();
    expect(leeway.wait).toBe(QUIET_MS);
    clock.now += QUIET_MS;
    expect(leeway.stir()).not.toBeNull();
  });

  it('lets one change turned away after a run open once the run’s own quiet is up, not a quiet of its own', () => {
    const { clock, leeway } = setUp();
    // A clock's first ticks, news until it's routine, spend a run, the last at 4 s; a toast at 6.5 s is turned away.
    changing(clock, leeway, 1000, 5000);
    clock.now = 6500;
    expect(leeway.stir()).toBeNull();
    expect(leeway.wait).toBe(4000 + QUIET_MS - 6500);
    clock.now += leeway.wait;
    // Tried again, it's no change of its own.
    expect(leeway.stir(true)).not.toBeNull();
  });

  it('takes a second change turned away as the page going on changing, which puts the quiet off', () => {
    const { clock, leeway } = setUp();
    changing(clock, leeway, 1000, 5000);
    clock.now = 6500;
    expect(leeway.stir()).toBeNull();
    // Another before the first is let in, at 6.8 s: the first, tried again at 7 s, still waits.
    clock.now = 6800;
    expect(leeway.stir()).toBeNull();
    expect(leeway.wait).toBe(QUIET_MS);
    clock.now = 7000;
    expect(leeway.stir(true)).toBeNull();
  });

  it('lets a list growing open a window after a run without waiting for the quiet, out of the budget', () => {
    const { clock, leeway } = setUp();
    changing(clock, leeway, 1000, 5000);
    clock.now = 5500;
    expect(leeway.stir()).toBeNull();
    // A row added: new content, let in at once while there's budget.
    expect(leeway.stir(false, true)).not.toBeNull();
  });

  it('says how long until there is enough in hand', () => {
    const { clock, leeway } = setUp();
    for (; leeway.budgetLeft >= MIN_OPEN_MS; clock.now += QUIET_MS) leeway.stir();
    const wait = leeway.wait;
    expect(wait).toBeGreaterThan(0);
    clock.now += wait;
    expect(leeway.stir()).not.toBeNull();
  });

  it('gives back what was left when closed early', () => {
    const { clock, leeway } = setUp();
    leeway.stir();
    clock.now = 100;
    leeway.close();
    expect(leeway.open).toBe(false);
    expect(leeway.openFor).toBe(100);
  });

  it('opens a short look no further than asked, paid for, without counting as a change', () => {
    const { clock, leeway } = setUp();
    expect(leeway.look(100, 1000)).toBe(true);
    expect(leeway.left).toBe(100);
    expect(leeway.openFor).toBe(100);
    clock.now = 950;
    expect(leeway.look(100, 1000)).toBe(true);
    expect(leeway.left).toBe(50);
    clock.now = 1000;
    expect(leeway.look(100, 1000)).toBe(false);
    // Not a change: a run of changes still goes by when the page last changed.
    expect(leeway.wait).toBe(0);
  });

  it('carries a window on by a look, paying only for what it adds', () => {
    const { clock, leeway } = setUp();
    leeway.stir();
    clock.now = WINDOW_MS - 50;
    expect(leeway.look(250, 10_000)).toBe(true);
    expect(leeway.left).toBe(250);
    expect(leeway.openFor).toBe(WINDOW_MS + 200);
  });

  it('opens no look with too little in hand', () => {
    const { leeway } = setUp();
    expect(leeway.look(BUDGET_MS + 1, Number.POSITIVE_INFINITY)).toBe(false);
    expect(leeway.open).toBe(false);
  });

  it('takes back time it was paid for but not used, no more than was spent', () => {
    const { clock, leeway } = setUp();
    leeway.look(100, 1000);
    clock.now = 100;
    leeway.giveBack(100);
    expect(leeway.openFor).toBe(0);
    expect(leeway.budgetLeft).toBe(BUDGET_MS);
    leeway.giveBack(100);
    expect(leeway.openFor).toBe(0);
    expect(leeway.budgetLeft).toBe(BUDGET_MS);
  });

  it('counts a change that lands in a look as starting a run there, not carrying on the window before it', () => {
    const { clock, leeway } = setUp();
    leeway.stir();
    clock.now = 1500;
    leeway.stir();
    // Closed early once its frames stood still, then looked in on before it would have ended.
    clock.now = 1900;
    leeway.close();
    clock.now = 3300;
    expect(leeway.look(50, 3500)).toBe(true);
    clock.now = 3320;
    leeway.stir();
    // A change two seconds on is a page changing now and then, not one changing without end.
    clock.now = 5500;
    expect(leeway.stir()).not.toBeNull();
  });
});
