import { describe, expect, it } from 'vitest';
import { addTokens, tokensOf } from './runCost.ts';

describe('tokensOf', () => {
  it('counts what was read from the cache and written to it as read, and says how much was cached', () => {
    const usage = {
      input_tokens: 4,
      cache_creation_input_tokens: 30,
      cache_read_input_tokens: 200,
      output_tokens: 7,
      service_tier: 'standard',
    };
    expect(tokensOf(usage)).toEqual({ in: 234, cached: 200, out: 7 });
    expect(tokensOf({ input_tokens: 4, output_tokens: 7, cache_read_input_tokens: null })).toEqual({
      in: 4,
      cached: 0,
      out: 7,
    });
  });

  it('is nothing for what gives no counts, all zeros, or a number that can’t be one', () => {
    const wrong = [
      undefined,
      null,
      [],
      {},
      { input_tokens: 4 },
      { input_tokens: 0, output_tokens: 0 },
      { input_tokens: '4', output_tokens: 7 },
      { input_tokens: -4, output_tokens: 7 },
      { input_tokens: 4, output_tokens: 1e15 },
      { input_tokens: 4, output_tokens: 7, cache_read_input_tokens: 'lots' },
    ];
    for (const usage of wrong) expect(tokensOf(usage), JSON.stringify(usage)).toBeUndefined();
  });
});

describe('addTokens', () => {
  it('adds one result to those before it, either of which may have said nothing', () => {
    const a = { in: 10, cached: 1, out: 2 };
    expect(addTokens(a, a)).toEqual({ in: 20, cached: 2, out: 4 });
    expect(addTokens(undefined, a)).toEqual(a);
    expect(addTokens(a, undefined)).toEqual(a);
    expect(addTokens(undefined, undefined)).toBeUndefined();
  });
});
