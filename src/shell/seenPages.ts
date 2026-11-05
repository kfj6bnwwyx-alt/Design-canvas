import { createContext, useContext } from 'react';
import { isPath } from '../shared/paths.ts';

const MAX_PAGES = 200;

/** Pages the screens link to, kept to suggest when someone's choosing a page. They come from the page, so they're only ever suggestions. */
/** A link to a file, or one that signs you out, isn't a page to show: loading it as a screen would do what it says. */
const FILE = /\.(?!html?$|php$|aspx?$)\w{1,5}$/i;
const SIGN_OUT = /(^|[/_-])(log|sign)[_-]?out([/_.?-]|$)/i;

const looksLikePage = (link: string) => !FILE.test(link.split('?')[0]) && !SIGN_OUT.test(link);

export function mergePages(seen: string[], links: unknown[]): string[] {
  const fresh = links.filter(
    (l): l is string => isPath(l) && !l.startsWith('/__canvas') && looksLikePage(l) && !seen.includes(l),
  );
  if (!fresh.length) return seen;
  return [...seen, ...new Set(fresh)].sort().slice(0, MAX_PAGES);
}

export const SeenPagesContext = createContext<string[]>([]);

export const useSeenPages = () => useContext(SeenPagesContext);
