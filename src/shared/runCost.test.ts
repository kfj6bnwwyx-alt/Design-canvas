import { describe, expect, it } from 'vitest';
import { parseTurns } from './claude.ts';
import { parseCost } from './runCost.ts';

const tokens = { in: 100, cached: 90, out: 5 };

describe('parseCost', () => {
  it('keeps a time, with the tokens where there are any', () => {
    expect(parseCost({ ms: 1200, tokens })).toEqual({ ms: 1200, tokens });
    expect(parseCost({ ms: 0 })).toEqual({ ms: 0 });
  });

  it('is nothing without a time that could be one', () => {
    for (const ms of [undefined, '3', -1, Number.NaN, Number.POSITIVE_INFINITY, 1e12])
      expect(parseCost({ ms, tokens }), String(ms)).toBeUndefined();
    expect(parseCost(null)).toBeUndefined();
  });

  it('leaves out tokens that could not be a count, or that disagree, and keeps the time', () => {
    const wrong = [
      { ...tokens, in: -1 },
      { ...tokens, out: 1.5 },
      { ...tokens, in: 1e13 },
      { ...tokens, out: '5' },
      { ...tokens, cached: 101 },
      { in: 0, cached: 0, out: 0 },
      'many',
    ];
    for (const t of wrong) expect(parseCost({ ms: 5, tokens: t }), JSON.stringify(t)).toEqual({ ms: 5 });
  });

  it('is read with a turn that was saved or sent', () => {
    const turn = { id: 'a', prompt: 'p', status: 'done', parts: [] };
    expect(parseTurns([{ ...turn, cost: { ms: 5, tokens, usd: 3 } }])).toEqual([{ ...turn, cost: { ms: 5, tokens } }]);
    expect(parseTurns([{ ...turn, cost: 'free' }])).toEqual([turn]);
  });
});
