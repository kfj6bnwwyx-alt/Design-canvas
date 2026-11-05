import { describe, expect, it } from 'vitest';
import { mergePages } from './seenPages.ts';

describe('mergePages', () => {
  it('adds new paths, once each, in order', () => {
    expect(mergePages(['/b'], ['/a', '/b', '/a'])).toEqual(['/a', '/b']);
  });

  it("doesn't take what isn't a path on the app, or the canvas's own", () => {
    expect(mergePages([], ['https://x.test/', '//x.test/', '/__canvas/', 4])).toEqual([]);
  });

  it('leaves out files, and links that would sign you out', () => {
    expect(mergePages([], ['/report.pdf', '/logout', '/account/sign-out', '/a.html', '/logbook'])).toEqual([
      '/a.html',
      '/logbook',
    ]);
  });

  it('keeps the same list when nothing is new, so nothing redraws', () => {
    const seen = ['/a'];
    expect(mergePages(seen, ['/a'])).toBe(seen);
  });

  it('stops at a limit, whatever a page links to', () => {
    const many = Array.from({ length: 500 }, (_, i) => `/p${i}`);
    expect(mergePages([], many)).toHaveLength(200);
  });
});
