import { MAX_SUGGESTIONS, offerable } from '../src/shared/pageSuggestions.ts';

// The pages an app's `/sitemap.xml` lists: read as text, never followed. Only entries on the app's own origin count,
// as a path with no query or fragment; a sitemap that names the production site gives nothing for the dev server.

const MAX_LOCS = 5000;
const LOC = /<loc>\s*([^<]{1,2048}?)\s*<\/loc>/g;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const unescaped = (text: string) => text.replace(/&(amp|lt|gt|quot|apos);/g, (_m, name: string) => ENTITIES[name]);

/** The app's pages a sitemap lists, once each, in its order. */
export function sitemapPaths(xml: string, origin: string): string[] {
  const found = new Set<string>();
  let seen = 0;
  for (const match of xml.matchAll(LOC)) {
    if (++seen > MAX_LOCS || found.size >= MAX_SUGGESTIONS) break;
    const address = unescaped(match[1]);
    if (!URL.canParse(address)) continue;
    const url = new URL(address);
    if (url.origin === origin && offerable(url.pathname)) found.add(url.pathname);
  }
  return [...found];
}
