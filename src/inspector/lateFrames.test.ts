import { describe, expect, it, vi } from 'vitest';
import type { FrameControl } from './frameWrap.ts';
import { BARE_MS, EMPTY_LOOKS, LateFrames, LONG_WINDOW_MS, LOOK_GAP_MS, LOOK_MS, STILL_MS } from './lateFrames.ts';
import { BUDGET_MS, Leeway, MIN_OPEN_MS, QUIET_MS, REFILL_PER_MINUTE, WINDOW_MS } from './leeway.ts';

function setUp() {
  const clock = { now: 0 };
  const state = {
    keeping: false,
    tell: (_held: boolean) => {},
    /** The frame hold keeping something, or not, and saying so. */
    keep(on: boolean) {
      state.keeping = on;
      state.tell(on);
    },
  };
  const frames = {
    hold: vi.fn(),
    release: vi.fn(),
    held: vi.fn(() => state.keeping),
    onChange: vi.fn((fn: (held: boolean) => void) => {
      state.tell = fn;
    }),
    onFrame: vi.fn(),
    frame: vi.fn(),
  } satisfies FrameControl;
  const watch = vi.fn();
  const timers: { at: number; fn: () => void }[] = [];
  const later = (fn: () => void, ms: number) => {
    const timer = { at: clock.now + ms, fn };
    timers.push(timer);
    return () => timers.splice(timers.indexOf(timer), 1);
  };
  /** Time passing, with what was due run on the way. */
  const pass = (ms: number) => {
    const end = clock.now + ms;
    for (;;) {
      const due = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      timers.splice(timers.indexOf(due), 1);
      clock.now = due.at;
      due.fn();
    }
    clock.now = end;
  };
  const leeway = new Leeway(() => clock.now);
  const late = new LateFrames(frames, leeway, { watch }, later, () => clock.now);
  /** Time passing with the page's frames changing it all the while, as an animation in the window does. */
  const passMoving = (ms: number) => {
    for (let left = ms; left > 0; left -= 50) {
      late.moved();
      pass(Math.min(50, left));
    }
  };
  return { clock, frames, watch, late, pass, passMoving, state, later, leeway };
}

describe('LateFrames', () => {
  it('holds and lets go as asked, watching for changes only while held', () => {
    const { frames, watch, late } = setUp();
    late.hold();
    expect(frames.hold).toHaveBeenCalledOnce();
    expect(watch).toHaveBeenLastCalledWith(true);
    late.release();
    expect(frames.release).toHaveBeenCalledOnce();
    expect(watch).toHaveBeenLastCalledWith(false);
  });

  it('lets held frames run for a while when the page changes, then holds them again', () => {
    const { frames, late, pass, passMoving } = setUp();
    late.hold();
    late.stir();
    expect(frames.release).toHaveBeenCalledOnce();
    passMoving(WINDOW_MS - 10);
    expect(frames.hold).toHaveBeenCalledOnce();
    pass(20);
    expect(frames.hold).toHaveBeenCalledTimes(2);
  });

  it('stays open while changes keep coming, and goes by the last of them', () => {
    const { frames, late, passMoving } = setUp();
    late.hold();
    late.stir();
    passMoving(1500);
    late.stir();
    passMoving(1000);
    expect(frames.hold).toHaveBeenCalledOnce();
    expect(frames.release).toHaveBeenCalledOnce();
    passMoving(1000);
    expect(frames.hold).toHaveBeenCalledTimes(2);
  });

  it('closes a window early once the page’s frames stop changing it, giving back what was left', () => {
    const { frames, late, pass, passMoving, leeway } = setUp();
    late.hold();
    late.stir();
    // A fade of 400 ms, its last frame at 350.
    passMoving(400);
    pass(STILL_MS - 60);
    expect(frames.hold).toHaveBeenCalledOnce();
    pass(20);
    expect(frames.hold).toHaveBeenCalledTimes(2);
    expect(leeway.open).toBe(false);
    expect(leeway.openFor).toBeLessThanOrEqual(400 + STILL_MS + 50);
  });

  it('closes a window the page’s frames don’t use at all after a while', () => {
    const { frames, late, pass, leeway } = setUp();
    late.hold();
    late.stir();
    pass(BARE_MS - 10);
    expect(frames.hold).toHaveBeenCalledOnce();
    pass(20);
    expect(frames.hold).toHaveBeenCalledTimes(2);
    expect(leeway.openFor).toBe(BARE_MS);
  });

  it('looks in now and then after closing early, so the next step of a sequence still plays', () => {
    const { frames, late, pass, passMoving, leeway } = setUp();
    late.hold();
    late.stir();
    // A step of 150 ms, then the page stands still: closed early.
    passMoving(150);
    pass(STILL_MS + 10);
    expect(frames.hold).toHaveBeenCalledTimes(2);
    // A look comes before the window would have ended, and the next step moving in it keeps it open.
    for (let waited = 0; frames.release.mock.calls.length < 2 && waited <= LOOK_GAP_MS; waited += 10) pass(10);
    expect(frames.release).toHaveBeenCalledTimes(2);
    passMoving(150);
    expect(leeway.open).toBe(true);
    expect(frames.hold).toHaveBeenCalledTimes(2);
    pass(STILL_MS + 10);
    expect(frames.hold).toHaveBeenCalledTimes(3);
    // Looks stop where the window would have: never past `WINDOW_MS` after the change.
    pass(WINDOW_MS);
    const releases = frames.release.mock.calls.length;
    pass(WINDOW_MS * 2);
    expect(frames.release).toHaveBeenCalledTimes(releases);
    expect(leeway.open).toBe(false);
    expect(leeway.openFor).toBeLessThan(150 + STILL_MS + 150 + STILL_MS + 4 * LOOK_MS + 100);
  });

  it('looks one last time just before the window would have ended, however soon that is', () => {
    const { frames, late, pass, passMoving } = setUp();
    late.hold();
    late.stir();
    passMoving(WINDOW_MS - 550);
    pass(STILL_MS + 10);
    expect(frames.hold).toHaveBeenCalledTimes(2);
    pass(LOOK_GAP_MS - 10);
    expect(frames.release).toHaveBeenCalledTimes(2);
  });

  it('stops looking once looks in a row have seen nothing', () => {
    const { frames, late, pass, passMoving } = setUp();
    late.hold();
    late.stir();
    passMoving(150);
    pass(STILL_MS + 10);
    const releases = frames.release.mock.calls.length;
    pass(WINDOW_MS);
    expect(frames.release).toHaveBeenCalledTimes(releases + EMPTY_LOOKS);
  });

  it('gives back a look that saw nothing, as what was left of a window closed early', () => {
    const { frames, late, pass, passMoving, leeway } = setUp();
    late.hold();
    late.stir();
    passMoving(150);
    pass(STILL_MS + 10);
    const spent = leeway.openFor;
    pass(LOOK_GAP_MS + LOOK_MS + 10);
    expect(frames.release).toHaveBeenCalledTimes(2);
    expect(leeway.open).toBe(false);
    expect(leeway.openFor).toBe(spent);
  });

  it('spends little more than a fade itself: its window closes an eighth of a second after its last frame', () => {
    const { late, pass, passMoving, leeway } = setUp();
    late.hold();
    late.stir();
    passMoving(400);
    pass(200);
    expect(leeway.open).toBe(false);
    expect(leeway.openFor).toBeLessThanOrEqual(400 + 150);
  });

  it('still sees the next step of a sequence that stands still for most of a second', () => {
    const { clock, frames, late, pass, passMoving } = setUp();
    late.hold();
    late.stir();
    passMoving(150);
    // The next step is due 0.9 s after the last frame of this one; held, it starts on the first frame let run after.
    const due = clock.now + 900;
    pass(due - clock.now);
    const releases = frames.release.mock.calls.length;
    pass(LOOK_GAP_MS + LOOK_MS);
    expect(frames.release.mock.calls.length).toBeGreaterThan(releases);
  });

  it('charges a look that saw nothing once the budget runs low, so the page runs no more than it refills', () => {
    const { clock, frames, late, pass, passMoving, leeway } = setUp();
    for (; leeway.budgetLeft > BUDGET_MS / 3; clock.now += 100) leeway.look(100, clock.now + 100);
    late.hold();
    late.stir();
    passMoving(150);
    pass(STILL_MS + 10);
    const spent = leeway.openFor;
    pass(WINDOW_MS);
    expect(frames.release.mock.calls.length).toBeGreaterThan(1);
    expect(leeway.openFor).toBe(spent + (frames.release.mock.calls.length - 1) * LOOK_MS);
  });

  it('runs a page that changes at random without end for no more than the refill, once the budget is spent', () => {
    const { clock, frames, late, pass, passMoving, leeway } = setUp();
    let running = 0;
    let from: number | null = null;
    frames.release.mockImplementation(() => {
      from ??= clock.now;
    });
    frames.hold.mockImplementation(() => {
      if (from !== null) running += clock.now - from;
      from = null;
    });
    late.hold();
    // Messages 0.6–2.6 s apart, each a 0.2 s fade, for ten minutes; what runs in the last five is counted.
    let seed = 7;
    const random = () => {
      seed = (seed * 16_807) % 2_147_483_647;
      return seed / 2_147_483_647;
    };
    /** Time run so far, a window open now included. */
    const ranSoFar = () => running + (from === null ? 0 : clock.now - from);
    let start: { at: number; ran: number; budget: number } | null = null;
    while (clock.now < 600_000) {
      if (clock.now >= 300_000 && !start)
        start = { at: clock.now, ran: ranSoFar(), budget: leeway.budgetLeft + leeway.left };
      pass(600 + random() * 2000);
      late.stir();
      passMoving(200);
    }
    if (!start) throw new Error('never counted');
    const refilled = ((clock.now - start.at) * REFILL_PER_MINUTE) / 60_000;
    // What it ran is what came in, and what it had in hand, or paid for and not yet run, when counting began.
    expect(ranSoFar() - start.ran).toBeLessThanOrEqual(refilled + start.budget + 1);
  });

  it('doesn’t look in when that would leave too little for the next change to open', () => {
    const { clock, frames, late, pass, passMoving, leeway } = setUp();
    // Spent down, as by a clock's first ticks and a run of messages.
    for (; leeway.budgetLeft > 700; clock.now += 100) leeway.look(100, clock.now + 100);
    late.hold();
    late.stir();
    expect(frames.release).toHaveBeenCalledOnce();
    passMoving(150);
    pass(STILL_MS + 10);
    expect(leeway.budgetLeft).toBeLessThan(MIN_OPEN_MS + LOOK_MS);
    pass(WINDOW_MS);
    expect(frames.release).toHaveBeenCalledOnce();
  });

  it('lets every message of a chat beside a clock in on time, its looks costing nothing they don’t use', () => {
    const { clock, late, pass, passMoving, leeway } = setUp();
    late.hold();
    // A clock's first ticks, before it's routine: windows its frames don't use.
    const events: { at: number; moving: number }[] = [0, 1000, 2000, 3000, 4000].map((at) => ({ at, moving: 0 }));
    // Messages at a chat's gaps, each a 0.4 s fade, and a 0.5 s reveal at 40 s.
    const gaps = [2100, 2300, 2200, 2400, 2250, 3700, 1400, 5200, 2600, 900, 4100, 3000, 3050, 2950, 6400, 2000];
    let at = 8000;
    events.push({ at, moving: 400 });
    for (const gap of gaps) {
      at += gap;
      events.push({ at, moving: 400 });
    }
    events.push({ at: 40_000, moving: 500 });
    events.sort((a, b) => a.at - b.at);
    const kept: number[] = [];
    for (const event of events) {
      pass(event.at - clock.now);
      late.stir();
      if (event.moving && !leeway.open) kept.push(event.at);
      if (event.moving) passMoving(event.moving);
    }
    // None waits for the budget.
    expect(kept).toEqual([]);
  });

  it('keeps what a look cost once it has seen the page move, even when it can’t be carried on', () => {
    const { frames, late, pass, passMoving, leeway } = setUp();
    late.hold();
    late.stir();
    passMoving(150);
    pass(STILL_MS + 10);
    const spent = leeway.openFor;
    // The look opens; carrying it on is refused, as with too little in hand.
    const look = leeway.look.bind(leeway);
    vi.spyOn(leeway, 'look').mockImplementation((ms, by) => (ms === LOOK_MS ? look(ms, by) : false));
    for (let waited = 0; frames.release.mock.calls.length < 2 && waited <= LOOK_GAP_MS; waited += 10) pass(10);
    expect(frames.release).toHaveBeenCalledTimes(2);
    passMoving(LOOK_MS + 50);
    pass(STILL_MS * 2);
    expect(leeway.open).toBe(false);
    expect(leeway.openFor).toBe(spent + LOOK_MS);
  });

  it('doesn’t look in after a window its frames never used', () => {
    const { frames, late, pass } = setUp();
    late.hold();
    late.stir();
    pass(WINDOW_MS * 3);
    expect(frames.release).toHaveBeenCalledOnce();
  });

  it('hears no movement while held between windows', () => {
    const { frames, late, pass } = setUp();
    late.hold();
    late.moved();
    pass(WINDOW_MS);
    expect(frames.release).not.toHaveBeenCalled();
  });

  it('lets a change turned away for coming too soon run once the page has been quiet', () => {
    const { frames, late, pass, passMoving } = setUp();
    late.hold();
    // A clock's first ticks, news until they're routine, run as long as a window may and then stop.
    for (let tick = 0; tick < 5; tick++) {
      late.stir();
      passMoving(1000);
    }
    const releases = frames.release.mock.calls.length;
    // A toast now is turned away: the page hasn't been quiet since.
    late.stir();
    expect(frames.release).toHaveBeenCalledTimes(releases);
    pass(QUIET_MS);
    expect(frames.release).toHaveBeenCalledTimes(releases + 1);
  });

  it('runs a lone change turned away after a run as soon as the run’s own quiet is up', () => {
    const { frames, late, pass, passMoving } = setUp();
    late.hold();
    // A clock's first ticks, the last at 4 s, run a loop that moves every frame as long as a window may.
    for (let tick = 0; tick < 5; tick++) {
      late.stir();
      passMoving(1000);
    }
    pass(800);
    const releases = frames.release.mock.calls.length;
    // A fade a timer starts now waits only for three seconds since the clock's last news.
    late.stir();
    pass(4000 + QUIET_MS - 5800 + 10);
    expect(frames.release).toHaveBeenCalledTimes(releases + 1);
  });

  it('keeps letting rows added every second in beside a loop that moves every frame, as the budget allows', () => {
    const { clock, frames, late, pass, passMoving, leeway } = setUp();
    late.hold();
    // Rows every second for two minutes, each a growth of the list, with the loop moving all the while it runs.
    const opened: number[] = [];
    for (let at = 0; at < 120_000; at += 1000) {
      const releases = frames.release.mock.calls.length;
      late.stir(true);
      if (frames.release.mock.calls.length > releases || leeway.open) opened.push(at);
      if (leeway.open) passMoving(1000);
      else pass(1000);
    }
    // Not one run and held for good: rows go on getting windows in the second minute.
    expect(opened.filter((at) => at >= 60_000).length).toBeGreaterThan(5);
    expect(clock.now).toBe(120_000);
  });

  it('does nothing for a change while not held', () => {
    const { frames, late } = setUp();
    late.stir();
    expect(frames.release).not.toHaveBeenCalled();
  });

  it('doesn’t hold again at the end of a window if the screen came into use meanwhile', () => {
    const { frames, late, pass } = setUp();
    late.hold();
    late.stir();
    late.release();
    pass(WINDOW_MS * 2);
    expect(frames.hold).toHaveBeenCalledOnce();
  });

  it('stops letting a page that changes without end run, once the budget is spent', () => {
    const { frames, late, passMoving } = setUp();
    late.hold();
    let open = 0;
    for (let s = 0; s < 30; s++) {
      late.stir();
      const before = frames.hold.mock.calls.length - frames.release.mock.calls.length;
      // Its frames moving all the while, so no window closes early.
      passMoving(1000);
      if (before === 0) open += 1000;
    }
    // Counted a second at a time, so up to a second over at each end.
    expect(open).toBeLessThanOrEqual(BUDGET_MS + (30 / 60) * REFILL_PER_MINUTE + 2000);
    expect(open).toBeLessThan(15_000);
  });

  it('passes on what’s kept, and the browser’s own frames', () => {
    const { frames, late } = setUp();
    late.held();
    late.frame(() => {});
    const fn = vi.fn();
    late.onChange(fn);
    expect(frames.held).toHaveBeenCalled();
    expect(frames.frame).toHaveBeenCalled();
    frames.onChange.mock.calls[0][0](true);
    expect(fn).toHaveBeenCalled();
  });

  it('keeps the mark through a short window, and while the loop is kept again just after', () => {
    const { frames, state, pass, clock, later } = setUp();
    // A window cut short by what's left of the budget.
    let until = 0;
    const leeway = {
      get open() {
        return clock.now < until;
      },
      get left() {
        return Math.max(0, until - clock.now);
      },
      stir: () => {
        until = clock.now + 800;
        return until;
      },
      close: () => {
        until = 0;
      },
    };
    const late = new LateFrames(frames, leeway as unknown as Leeway, { watch() {} }, later, () => clock.now);
    const told: boolean[] = [];
    late.onChange(() => told.push(late.held()));
    late.hold();
    state.keep(true);
    late.stir();
    // Released for the window: what was kept runs, and none is kept now, but the screen is still idle and held.
    state.keep(false);
    expect(late.held()).toBe(true);
    for (let t = 0; t < 800; t += 50) {
      late.moved();
      pass(50);
    }
    // The loop is kept again on its next frame.
    state.keep(true);
    pass(1000);
    expect(told.every(Boolean)).toBe(true);
    expect(late.held()).toBe(true);
  });

  it('lets the mark go once a window has run longer than a second, and shows it again when the loop is held', () => {
    const { late, passMoving, state } = setUp();
    const told: boolean[] = [];
    late.onChange(() => told.push(late.held()));
    late.hold();
    state.keep(true);
    late.stir();
    state.keep(false);
    passMoving(LONG_WINDOW_MS - 10);
    expect(late.held()).toBe(true);
    passMoving(20);
    expect(late.held()).toBe(false);
    expect(told.at(-1)).toBe(false);
    passMoving(WINDOW_MS);
    state.keep(true);
    expect(told.at(-1)).toBe(true);
  });

  it('lets the mark go after a window if the loop stopped by itself', () => {
    const { late, pass, state } = setUp();
    const told: boolean[] = [];
    late.onChange(() => told.push(late.held()));
    late.hold();
    state.keep(true);
    late.stir();
    state.keep(false);
    pass(WINDOW_MS + 1000);
    expect(late.held()).toBe(false);
    expect(told.at(-1)).toBe(false);
  });

  it('says none are held at once when the screen comes into use during a window', () => {
    const { late, state } = setUp();
    const told: boolean[] = [];
    late.onChange(() => told.push(late.held()));
    late.hold();
    state.keep(true);
    late.stir();
    state.keep(false);
    late.release();
    expect(late.held()).toBe(false);
    expect(told.at(-1)).toBe(false);
  });
});
