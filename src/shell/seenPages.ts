import { createContext, useContext } from 'react';
import { isPath } from '../shared/paths.ts';

const MAX_PAGES = 200;

/** Pages the screens link to, kept to suggest when someone's choosing a page. They come from the page, so they're only ever suggestions. */
export function mergePages(seen: string[], links: unknown[]): string[] {
  const fresh = links.filter((l): l is string => isPath(l) && !l.startsWith('/__canvas') && !seen.includes(l));
  if (!fresh.length) return seen;
  return [...seen, ...new Set(fresh)].sort().slice(0, MAX_PAGES);
}

export const SeenPagesContext = createContext<string[]>([]);

export const useSeenPages = () => useContext(SeenPagesContext);
