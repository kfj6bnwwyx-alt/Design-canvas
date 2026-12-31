import { describe, expect, it } from 'vitest';
import { tokenStart } from './tokenStart.ts';

const seen = { name: '--brand', value: '#3b82f6', declared: 'var(--blue-500)' };

describe('tokenStart', () => {
  it('is the declaration and the computed value the page gave', () => {
    expect(tokenStart({ seen, original: '#000', verifiedTo: undefined, fresh: true })).toEqual({
      from: 'var(--blue-500)',
      computed: '#3b82f6',
    });
  });

  it('is the computed value for both where the declaration could not be read', () => {
    const bare = { name: '--brand', value: '#fff' };
    expect(tokenStart({ seen: bare, original: '#000', verifiedTo: undefined, fresh: true })).toEqual({
      from: '#fff',
      computed: '#fff',
    });
  });

  it('is the row’s value for a token the page no longer lists', () => {
    expect(tokenStart({ seen: undefined, original: '#000', verifiedTo: undefined, fresh: true })).toEqual({
      from: '#000',
      computed: '#000',
    });
  });

  it('is the verified edit’s value while the read is older than the verification', () => {
    expect(tokenStart({ seen, original: '#000', verifiedTo: '#ff0000', fresh: false })).toEqual({
      from: '#ff0000',
      computed: '#ff0000',
    });
  });

  it('is the page again once the read is newer than the verification', () => {
    expect(tokenStart({ seen, original: '#000', verifiedTo: '#ff0000', fresh: true }).from).toBe('var(--blue-500)');
  });

  it('ignores staleness for a token with no verified edit', () => {
    expect(tokenStart({ seen, original: '#000', verifiedTo: undefined, fresh: false }).from).toBe('var(--blue-500)');
  });

  it('computes to the verified reference’s value, where its text is a reference', () => {
    expect(
      tokenStart({ seen, original: '#000', verifiedTo: 'var(--d)', verifiedValue: '#123456', fresh: false }),
    ).toEqual({ from: 'var(--d)', computed: '#123456' });
  });
});
