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

  it('leaves out another origin, files, the canvas, and what is no address', () => {
    expect(
      sitemapPaths(
        xml('https://example.com/x', 'http://localhost:5174/y', `${ORIGIN}/feed.xml`, `${ORIGIN}/__canvas/api`, 'nope'),
        ORIGIN,
      ),
    ).toEqual([]);
  });

  it('stops at a limit', () => {
    const many = Array.from({ length: 400 }, (_, i) => `${ORIGIN}/p${i}`);
    expect(sitemapPaths(xml(...many), ORIGIN)).toHaveLength(200);
  });
});
