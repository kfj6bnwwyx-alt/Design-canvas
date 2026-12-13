// Pages the project itself names, offered when several are added at once (SPEC.md "Adding pages"): what the app's
// sitemap lists and what its route files make. They come from the server and are read here as data: each is a path on
// the app, bounded in length and number.

import { isObject } from './guards.ts';
import { isPath } from './paths.ts';

export type SuggestionSource = 'sitemap' | 'files';

export interface PageSuggestion {
  path: string;
  from: SuggestionSource;
}

export const MAX_SUGGESTIONS = 200;

/** A link to a file, or one that signs you out, isn't a page to show: loading it as a screen would do what it says. */
const FILE = /\.(?!html?$|php$|aspx?$)\w{1,5}$/i;
const SIGN_OUT = /(^|[/_-])(log|sign)[_-]?out([/_.?-]|$)/i;

export const looksLikePage = (link: string) => !FILE.test(link.split('?')[0]) && !SIGN_OUT.test(link);

/** What a path may be to be offered: on the app, a page, and not the canvas's own. */
export const offerable = (v: unknown): v is string => isPath(v) && !v.startsWith('/__canvas') && looksLikePage(v);

/** The suggestions in a server's answer: what isn't a path on the app, or has no known source, is dropped. */
export function parseSuggestions(body: unknown): PageSuggestion[] {
  const list = isObject(body) && Array.isArray(body.pages) ? body.pages : [];
  const out: PageSuggestion[] = [];
  for (const item of list.slice(0, MAX_SUGGESTIONS * 2)) {
    if (!isObject(item) || !offerable(item.path)) continue;
    if (item.from !== 'sitemap' && item.from !== 'files') continue;
    out.push({ path: item.path, from: item.from });
    if (out.length >= MAX_SUGGESTIONS) break;
  }
  return out;
}
