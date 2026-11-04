import { describe, expect, it } from 'vitest';
import { isPath, samePage } from './paths.ts';

describe('samePage', () => {
  it('ignores the hash but not the query', () => {
    expect(samePage('/orders#top', '/orders')).toBe(true);
    expect(samePage('/orders?page=2', '/orders')).toBe(false);
  });
});

describe('isPath', () => {
  it('takes paths on the app', () => {
    expect(isPath('/')).toBe(true);
    expect(isPath('/orders?id=1#top')).toBe(true);
  });

  it.each(['//evil.com/x', '/\\evil.com/?d=secret', '/\t/evil.com', 'http://evil.com', 'orders', ''])(
    'refuses %j, which would leave it',
    (path) => {
      expect(isPath(path)).toBe(false);
    },
  );

  it('refuses what is not a string or is far too long', () => {
    expect(isPath(1)).toBe(false);
    expect(isPath(`/${'a'.repeat(2048)}`)).toBe(false);
  });
});
