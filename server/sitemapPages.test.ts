import { describe, expect, it } from 'vitest';
import { sitemapPaths } from './sitemapPages.ts';

const ORIGIN = 'http://localhost:5173';
const xml = (...locs: string[]) => `<urlset>${locs.map((l) => `<url><loc>${l}</loc></url>`).join('')}</urlset>`;

describe('sitemapPaths', () => {
  it("keeps the app's own pages, as paths with no query or fragment, once each", () => {
    const found = sitemapPaths(
      xml(`${ORIGIN}/`, `${ORIGIN}/about?x=1#top`, `${ORIGIN}/about`, ` ${ORIGIN}/a&amp;b `),
      ORIGIN,
    );
    expect(found).toEqual(['/', '/about', '/a&b']);
  });

  it("keeps to the app's origin when the sitemap names it, and leaves out files, the canvas and what is no address", () => {
    expect(
      sitemapPaths(
        xml('https://example.com/x', `${ORIGIN}/y`, `${ORIGIN}/feed.xml`, `${ORIGIN}/__canvas/api`, 'nope'),
        ORIGIN,
      ),
    ).toEqual(['/y']);
  });

  it("takes the first entry's site when none is on the app's origin, and no other", () => {
    expect(
      sitemapPaths(xml('nope', 'https://example.com/x', 'https://other.com/y', 'https://example.com/z'), ORIGIN),
    ).toEqual(['/x', '/z']);
  });

  it('stops at a limit', () => {
    const many = Array.from({ length: 400 }, (_, i) => `${ORIGIN}/p${i}`);
    expect(sitemapPaths(xml(...many), ORIGIN)).toHaveLength(200);
  });
});
