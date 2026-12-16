import { describe, expect, it, vi } from 'vitest';
import { BoardUse, hearChosen } from './inUse.ts';

describe('hearChosen', () => {
  it('passes the board’s choice on to the wheel, and remembers it', () => {
    const wheel = { setFocus: vi.fn(), boardWheel: vi.fn(), scrollOn: vi.fn() };
    const heard = hearChosen(wheel);
    expect(heard.chosen()).toBe(false);
    heard.wheel.setFocus(true);
    expect(wheel.setFocus).toHaveBeenCalledWith(true);
    expect(heard.chosen()).toBe(true);
    heard.wheel.boardWheel();
    expect(wheel.boardWheel).toHaveBeenCalledOnce();
    heard.wheel.setFocus(false);
    expect(heard.chosen()).toBe(false);
  });
});

describe('BoardUse', () => {
  it('is in use only while the board says it is', () => {
    const use = new BoardUse();
    expect(use.active).toBe(false);
    use.set(true);
    expect(use.active).toBe(true);
    use.set(false);
    expect(use.active).toBe(false);
  });
});
