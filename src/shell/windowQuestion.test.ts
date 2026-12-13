import { describe, expect, it } from 'vitest';
import { answersWindow, FOLLOWED_RANGE, givenBack, HELD_RANGE, type Probe, TOLERANCE } from './windowQuestion.ts';

/** A question put with the window grown from 800 to 928 (the 128 px a screen's window is made taller by). */
const probe = (over: Partial<Probe> = {}): Probe => ({
  base: { height: 1000, viewport: 800 },
  window: 928,
  at: 0,
  patience: 1000,
  range: FOLLOWED_RANGE,
  ...over,
});

describe('answersWindow, when nothing of the page’s answers is known', () => {
  it('takes content that moved by about what the window grew by', () => {
    expect(answersWindow(probe(), 1128)).toBe(true);
    expect(answersWindow(probe(), 1000 + 128 * 0.9)).toBe(true);
    expect(answersWindow(probe(), 1000 + 128 * 1.1)).toBe(true);
  });

  it('refuses content that moved by less or by much more, which a page growing by itself would do', () => {
    expect(answersWindow(probe(), 1000 + 128 * 0.5)).toBe(false);
    expect(answersWindow(probe(), 1000 + 128 * 2)).toBe(false);
  });

  it('refuses content that went the other way', () => {
    expect(answersWindow(probe(), 872)).toBe(false);
  });

  it('refuses a change that is only rounding', () => {
    expect(answersWindow(probe(), 1000)).toBe(false);
    expect(answersWindow(probe(), 1000 + TOLERANCE)).toBe(false);
  });

  it('goes by the probe’s range: a screen held at the device’s height takes a wider one', () => {
    const doubled = 1000 + 128 * 2;
    expect(answersWindow(probe({ range: HELD_RANGE }), doubled)).toBe(true);
    expect(answersWindow(probe({ range: FOLLOWED_RANGE }), doubled)).toBe(false);
  });
});

describe('answersWindow, when the page’s answers to the screen’s own moves are known', () => {
  it('takes the amount they say, near enough', () => {
    expect(answersWindow(probe({ expect: 2 }), 1000 + 256)).toBe(true);
    expect(answersWindow(probe({ expect: 2 }), 1000 + 256 + 4)).toBe(true);
    expect(answersWindow(probe({ expect: 2 }), 1000 + 256 + 30)).toBe(false);
  });

  it('refuses the amount a page that does not scale would give, however it fits the range', () => {
    expect(answersWindow(probe({ expect: 2 }), 1128)).toBe(false);
  });

  it('allows the larger of 4 px and 8% of what is expected', () => {
    // 8% of 1280 is 102.4, past the 4 px floor.
    expect(answersWindow(probe({ expect: 10 }), 1000 + 1280 + 100)).toBe(true);
    expect(answersWindow(probe({ expect: 10 }), 1000 + 1280 + 110)).toBe(false);
  });
});

describe('givenBack', () => {
  /** The content moved with the taller window to 1128, and the window went back down by the 128 it was grown. */
  const asked = (over: Partial<Probe> = {}) => probe({ on: { height: 1128, viewport: 928 }, offWindow: 800, ...over });

  it('is true when the content went most of the way back', () => {
    expect(givenBack(asked(), 1000)).toBe(true);
    expect(givenBack(asked(), 1064)).toBe(true);
  });

  it('is false when it gave back less than half of what it moved by', () => {
    expect(givenBack(asked(), 1100)).toBe(false);
    expect(givenBack(asked(), 1128)).toBe(false);
  });

  it('is false for a drop that is only rounding, or before the question has both edges', () => {
    expect(givenBack(asked(), 1128 - TOLERANCE)).toBe(false);
    expect(givenBack(asked({ on: undefined }), 1000)).toBe(false);
    expect(givenBack(asked({ offWindow: undefined }), 1000)).toBe(false);
  });
});
