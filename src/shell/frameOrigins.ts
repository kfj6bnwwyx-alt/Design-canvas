import { DRAFT_BASE } from '../shared/drafts.ts';
import { isPath } from '../shared/paths.ts';

/** Where screens load from: the app's own origin, and another for draft pages, which Claude writes. No script of a draft's runs there, only the inspector. */
export interface FrameOrigins {
  app: string;
  draft: string;
}

export const originFor = (origins: FrameOrigins, path: string): string =>
  path.startsWith(DRAFT_BASE) ? origins.draft : origins.app;

/** The address a screen shows a page at. */
export const frameUrl = (origins: FrameOrigins, path: string): string => originFor(origins, path) + path;

export const isFrameOrigin = (origins: FrameOrigins, origin: string): boolean =>
  origin === origins.app || origin === origins.draft;

/**
 * The path a page says it's at, if the board can keep it: the address has to be on the origin the message really came
 * from, and a path that stays on it. A screen's address is its origin plus its path, so a path like `@evil.example/`
 * would load another site, and a page's scripts can say whatever they like.
 */
export function pagePath(url: string, from: string): string | null {
  if (!URL.canParse(url)) return null;
  const u = new URL(url);
  const path = u.pathname + u.search + u.hash;
  return u.origin === from && isPath(path) ? path : null;
}
