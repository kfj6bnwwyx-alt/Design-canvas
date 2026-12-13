import { describe, expect, it } from 'vitest';
import { clip, plural } from './text.ts';

describe('clip', () => {
  it('leaves a text that fits, up to the limit exactly', () => {
    expect(clip('abc', 5)).toBe('abc');
    expect(clip('abcde', 5)).toBe('abcde');
    expect(clip('', 5)).toBe('');
  });

  it('cuts a longer one to the limit, the last place an ellipsis', () => {
    expect(clip('abcdef', 5)).toBe('abcd…');
  });
});

describe('plural', () => {
  it('counts one in the singular, and everything else, nought included, in the plural', () => {
    expect(plural(1, 'screen')).toBe('1 screen');
    expect(plural(0, 'screen')).toBe('0 screens');
    expect(plural(2, 'screen')).toBe('2 screens');
  });

  it('takes the plural when it is not just an s', () => {
    expect(plural(1, 'reply', 'replies')).toBe('1 reply');
    expect(plural(3, 'reply', 'replies')).toBe('3 replies');
  });
});
