import { describe, expect, it } from 'vitest';
import { TextHolds } from './textHolds.ts';

describe('TextHolds', () => {
  it('holds a reload of a screen whose text is being typed, and says so when the typing ends', async () => {
    const holds = new TextHolds();
    holds.begin('a');
    expect(holds.holds('a')).toBe(true);
    expect(await holds.end('a')).toBe(true);
    expect(holds.holds('a')).toBe(false);
  });

  it("doesn't hold another screen, nor any once nothing is typed", async () => {
    const holds = new TextHolds();
    holds.begin('a');
    expect(holds.holds('b')).toBe(false);
    expect(await holds.end('a')).toBe(false);
  });

  it('says a typing that ended with no reload asked for needs none', async () => {
    const holds = new TextHolds();
    holds.begin('a');
    expect(await holds.end('a')).toBe(false);
  });

  it('waits for the save of what was typed before saying, so a reload that save asks for is counted', async () => {
    const holds = new TextHolds();
    holds.begin('a');
    holds.track(
      'a',
      Promise.resolve().then(() => {
        holds.holds('a');
      }),
    );
    expect(await holds.end('a')).toBe(true);
  });

  it('settles even when the save failed', async () => {
    const holds = new TextHolds();
    holds.begin('a');
    holds.track('a', Promise.reject(new Error('no')));
    expect(await holds.end('a')).toBe(false);
    expect(holds.holds('a')).toBe(false);
  });

  it('lets go of a screen whose page was replaced', () => {
    const holds = new TextHolds();
    holds.begin('a');
    holds.forget('a');
    expect(holds.holds('a')).toBe(false);
  });
});
