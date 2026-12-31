import { MAX_SUGGESTIONS, offerable } from '../src/shared/pageSuggestions.ts';

// The pages an app's `/sitemap.xml` lists: read as text, never followed, as a path with no query or fragment. Entries
// on the app's own origin count; a sitemap that names only the production site counts by that site's first entry's
// origin, since the paths are what the dev server is asked for. Entries of any other origin are left out.

const MAX_LOCS = 5000;
const LOC = /<loc>([^<]{1,4096})<\/loc>/g;
const MAX_ADDRESS = 2048;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const unescaped = (text: string) => text.replace(/&(amp|lt|gt|quot|apos);/g, (_m, name: string) => ENTITIES[name]);

/** The addresses a sitemap lists that can be read as one, in its order, capped. */
function listed(xml: string): URL[] {
  const urls: URL[] = [];
  for (const match of xml.matchAll(LOC)) {
    if (urls.length >= MAX_LOCS) break;
    const written = match[1].trim();
    const address = unescaped(written);
    if (written.length <= MAX_ADDRESS && URL.canParse(address)) urls.push(new URL(address));
  }
  return urls;
}

/** The app's pages a sitemap lists, once each, in its order. */
export function sitemapPaths(xml: string, origin: string): string[] {
  const urls = listed(xml);
  const site = urls.some((u) => u.origin === origin) ? origin : urls[0]?.origin;
  const found = new Set<string>();
  for (const url of urls) {
    if (found.size >= MAX_SUGGESTIONS) break;
    if (url.origin === site && offerable(url.pathname)) found.add(url.pathname);
  }
  return [...found];
}
