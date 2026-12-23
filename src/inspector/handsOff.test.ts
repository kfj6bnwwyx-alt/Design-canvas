import { describe, expect, it } from 'vitest';
import { HandsOff, STILL } from './handsOff.ts';

/** A target that hands what it is told to its listeners, trusted or not, as only a browser can make a trusted event. */
function fakePage() {
  const heard = new Map<string, (e: Event) => void>();
  const page = { addEventListener: (type: string, fn: (e: Event) => void) => heard.set(type, fn) };
  const tell = (type: string, isTrusted = true) => heard.get(type)?.({ isTrusted } as Event);
  return { page: page as unknown as EventTarget, tell };
}

describe('a screen in use left still', () => {
  it('is still once nothing was done in it for a few seconds, and not while someone types', () => {
    let now = 0;
    const { page, tell } = fakePage();
    const hands = new HandsOff(() => now);
    hands.follow(page);
    expect(hands.still()).toBe(false);
    now = STILL;
    expect(hands.still()).toBe(true);
    for (const type of ['keydown', 'input', 'pointermove', 'wheel']) {
      tell(type);
      expect(hands.still(), type).toBe(false);
      now += STILL - 1;
      expect(hands.still(), type).toBe(false);
      now += 1;
      expect(hands.still(), type).toBe(true);
    }
  });

  it("doesn't count an event the page made", () => {
    let now = 0;
    const { page, tell } = fakePage();
    const hands = new HandsOff(() => now);
    hands.follow(page);
    now = STILL;
    tell('keydown', false);
    expect(hands.still()).toBe(true);
  });
});
