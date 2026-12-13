import { describe, expect, it } from 'vitest';
import { MAX_SUGGESTIONS, parseSuggestions } from './pageSuggestions.ts';

describe('parseSuggestions', () => {
  it('keeps paths on the app with a known source', () => {
    expect(
      parseSuggestions({
        pages: [
          { path: '/a', from: 'sitemap' },
          { path: '/b', from: 'files' },
        ],
      }),
    ).toEqual([
      { path: '/a', from: 'sitemap' },
      { path: '/b', from: 'files' },
    ]);
  });

  it('drops what is not a page on the app', () => {
    const bad = [
      { path: 'https://x.test/', from: 'files' },
      { path: '//x.test/', from: 'files' },
      { path: '/__canvas/', from: 'files' },
      { path: '/logout', from: 'files' },
      { path: '/a', from: 'elsewhere' },
      { path: 4, from: 'files' },
      'x',
    ];
    expect(parseSuggestions({ pages: bad })).toEqual([]);
    expect(parseSuggestions(null)).toEqual([]);
    expect(parseSuggestions({ pages: 'no' })).toEqual([]);
  });

  it('stops at a limit', () => {
    const many = Array.from({ length: 1000 }, (_, i) => ({ path: `/p${i}`, from: 'files' }));
    expect(parseSuggestions({ pages: many })).toHaveLength(MAX_SUGGESTIONS);
  });
});
