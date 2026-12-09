import { describe, expect, it, vi } from 'vitest';
import type { FrameControl } from './frameWrap.ts';
import { IdleMotion, redrawThenSync } from './idleMotion.ts';

function setUp(settled = true) {
  const css = { holding: false, hold: vi.fn(), release: vi.fn() };
  css.hold.mockImplementation(() => {
    css.holding = true;
  });
  css.release.mockImplementation(() => {
    css.holding = false;
  });
  let tell: (held: boolean) => void = () => {};
  let keeping = false;
  const frames = {
    hold: vi.fn(),
    release: vi.fn(),
    held: () => keeping,
    onChange: (fn: (held: boolean) => void) => {
      tell = fn;
    },
    onFrame: vi.fn(),
    frame: vi.fn(),
  } satisfies FrameControl;
  const state = { settled };
  const report = vi.fn();
  const idle = new IdleMotion(css, frames, () => state.settled, report);
  /** The page asked for a frame while held. */
  const keep = (on: boolean) => {
    keeping = on;
    tell(on);
  };
  return { css, frames, state, report, idle, keep };
}

describe('IdleMotion', () => {
  it('holds CSS motion and frames in a screen nobody is using, and lets them go when it is', () => {
    const { css, frames, idle } = setUp();
    idle.sync(false);
    expect(css.hold).toHaveBeenCalledOnce();
    expect(frames.hold).toHaveBeenCalledOnce();
    idle.sync(true);
    expect(css.release).toHaveBeenCalledOnce();
    expect(frames.release).toHaveBeenCalledOnce();
  });

  it('acts only when the answer changes', () => {
    const { css, idle } = setUp();
    idle.sync(false);
    idle.sync(false);
    expect(css.hold).toHaveBeenCalledOnce();
  });

  it('holds no frames until the page has loaded and settled, so it can draw itself first', () => {
    const { frames, state, idle } = setUp(false);
    idle.sync(false);
    idle.sweep();
    expect(frames.hold).not.toHaveBeenCalled();
    state.settled = true;
    idle.sweep();
    expect(frames.hold).toHaveBeenCalledOnce();
  });

  it('holds nothing when the shell says let everything move', () => {
    const { css, frames, idle } = setUp();
    idle.allow(false);
    idle.sync(false);
    idle.sweep();
    expect(css.hold).not.toHaveBeenCalled();
    expect(frames.hold).not.toHaveBeenCalled();
  });

  it('reports whether anything is held, once per change', () => {
    const { report, idle, keep } = setUp();
    idle.sync(false);
    expect(report.mock.calls).toEqual([[true]]);
    keep(true);
    idle.sweep();
    expect(report.mock.calls).toEqual([[true]]);
    idle.sync(true);
    keep(false);
    expect(report.mock.calls).toEqual([[true], [false]]);
  });

  it('reports held frames even when no CSS motion is held', () => {
    const { css, report, idle, keep } = setUp();
    css.hold.mockImplementation(() => {});
    idle.sync(false);
    expect(report).not.toHaveBeenCalled();
    keep(true);
    expect(report.mock.calls).toEqual([[true]]);
  });

  it('works with no frames to hold, as on a published board', () => {
    const css = { holding: false, hold: vi.fn(), release: vi.fn() };
    const idle = new IdleMotion(css, null, () => true, vi.fn());
    idle.sync(false);
    idle.sweep();
    idle.sync(true);
    expect(css.release).toHaveBeenCalledOnce();
  });
});

describe('IdleMotion telling again', () => {
  it('says what it holds again when asked, as after the board cleared its mark on the page’s load', () => {
    const { report, idle } = setUp();
    idle.sync(false);
    idle.retell();
    expect(report.mock.calls).toEqual([[true], [true]]);
  });

  it('lets frames go and says so even when letting CSS motion go throws', () => {
    const { css, frames, idle, report } = setUp();
    idle.sync(false);
    css.release.mockImplementation(() => {
      css.holding = false;
      throw new Error('page bug');
    });
    expect(() => idle.sync(true)).not.toThrow();
    expect(frames.release).toHaveBeenCalledOnce();
    expect(report).toHaveBeenLastCalledWith(false);
  });

  it('holds frames even when holding CSS motion throws, or settling can’t be read', () => {
    const { css, frames, idle } = setUp();
    css.hold.mockImplementation(() => {
      throw new Error('page bug');
    });
    expect(() => idle.sync(false)).not.toThrow();
    expect(frames.hold).toHaveBeenCalledOnce();
    const odd = new IdleMotion(
      { holding: false, hold: vi.fn(), release: vi.fn() },
      null,
      () => {
        throw new Error('page bug');
      },
      vi.fn(),
    );
    expect(() => odd.sync(false)).not.toThrow();
  });
});

describe('redrawThenSync', () => {
  it('still decides what to hold when the redraw throws, and counts a screen whose use can’t be read as in use', () => {
    const sync = vi.fn();
    const error = new Error('page bug');
    expect(() =>
      redrawThenSync(
        () => {
          throw error;
        },
        sync,
        () => false,
      ),
    ).toThrow(error);
    expect(sync).toHaveBeenLastCalledWith(false);
    redrawThenSync(
      () => {},
      sync,
      () => {
        throw error;
      },
    );
    expect(sync).toHaveBeenLastCalledWith(true);
  });
});
