import { describe, expect, it } from 'vitest';
import { costLine, costTitle, ranLine, took } from './costLine.ts';

describe('took', () => {
  it('says a time in the two units that matter', () => {
    const said: [number, string][] = [
      [0, 'under 1 s'],
      [999, 'under 1 s'],
      [1000, '1 s'],
      [59_400, '59 s'],
      [59_700, '1 min'],
      [72_000, '1 min 12 s'],
      [3_599_800, '1 h'],
      [3_780_000, '1 h 3 min'],
    ];
    for (const [ms, words] of said) expect(took(ms), String(ms)).toBe(words);
  });
});

describe('costLine', () => {
  it('is the time and the tokens, short, or the time alone', () => {
    expect(costLine({ ms: 72_000, tokens: { in: 40_120, cached: 38_000, out: 950 } })).toBe(
      'Took 1 min 12 s · 40.1K tokens in, 950 out',
    );
    expect(costLine({ ms: 500 })).toBe('Took under 1 s');
  });
});

describe('costTitle', () => {
  it('gives the tokens in full, and how many of them were cached', () => {
    const title = costTitle({ ms: 1, tokens: { in: 40_120, cached: 38_000, out: 950 } });
    for (const text of ['40,120', '38,000', '950', 'waiting for your answer']) expect(title).toContain(text);
    expect(costTitle({ ms: 1 })).not.toContain('token');
    expect(costTitle({ ms: 1, tokens: { in: 4, cached: 0, out: 9 } })).not.toContain('cache');
  });
});

describe('ranLine', () => {
  it('names the model and the effort chosen, as far as they are known', () => {
    expect(ranLine({ model: 'claude-opus-5-5', effort: 'low' })).toBe('Ran with claude-opus-5-5, low effort');
    expect(ranLine({ model: 'claude-opus-5-5' })).toBe('Ran with claude-opus-5-5');
    expect(ranLine(undefined)).toBeNull();
  });
});
