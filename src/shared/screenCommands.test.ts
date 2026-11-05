import { describe, expect, it } from 'vitest';
import { parseArrange, parseRemoveScreens } from './screenCommands.ts';

describe('parseRemoveScreens', () => {
  it('wants a path on the app', () => {
    expect(parseRemoveScreens({ page: '/orders', device: 'Mobile' })).toEqual({ page: '/orders', device: 'Mobile' });
    expect(parseRemoveScreens({ page: '//elsewhere.test/' })).toBeNull();
    expect(parseRemoveScreens(null)).toBeNull();
  });
});

describe('parseArrange', () => {
  it('arranges by page unless told otherwise', () => {
    expect(parseArrange({})).toEqual({ by: 'page' });
    expect(parseArrange({ by: 'device' })).toEqual({ by: 'device' });
    expect(parseArrange({ by: 'odd' })).toEqual({ by: 'page' });
  });

  it('keeps only real paths, and hides controls only when asked', () => {
    expect(parseArrange({ pages: ['/a', 'https://x.test/', 3], hideControls: true })).toEqual({
      by: 'page',
      pages: ['/a'],
      hideControls: true,
    });
    expect(parseArrange({ hideControls: 'yes' })).toEqual({ by: 'page' });
  });
});
