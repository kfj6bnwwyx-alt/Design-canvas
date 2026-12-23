import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLICK_AGAIN_MS, clickAgainStore } from './clickAgain.ts';

const spot = { x: 10, y: 20 };
const board = new EventTarget();
const make = () => clickAgainStore(() => board);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('the line about a click that could not reach a frame', () => {
  it('shows on its screen only, and goes after its few seconds', () => {
    const store = make();
    store.say('a', spot);
    expect(store.at('a')).toEqual(spot);
    expect(store.at('b')).toBeNull();
    vi.advanceTimersByTime(CLICK_AGAIN_MS - 1);
    expect(store.at('a')).toEqual(spot);
    vi.advanceTimersByTime(1);
    expect(store.at('a')).toBeNull();
  });

  it('goes on the next press, on the board or in a screen', () => {
    const store = make();
    store.say('a', spot);
    board.dispatchEvent(new Event('pointerdown'));
    expect(store.at('a')).toBeNull();
    store.say('a', spot);
    store.press();
    expect(store.at('a')).toBeNull();
  });

  it('is taken away only by the screen it is on, and a new one gets its whole time', () => {
    const store = make();
    store.say('a', spot);
    store.say('b', null);
    expect(store.at('a')).toEqual(spot);
    vi.advanceTimersByTime(CLICK_AGAIN_MS - 100);
    store.say('b', spot);
    expect(store.at('a')).toBeNull();
    vi.advanceTimersByTime(200);
    expect(store.at('b')).toEqual(spot);
    store.say('b', null);
    expect(store.at('b')).toBeNull();
  });
});
