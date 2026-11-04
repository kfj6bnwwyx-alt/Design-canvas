import { DRAFT_BASE } from '../shared/drafts.ts';

/** Where screens load from: the app's own origin, and another for draft pages, which Claude writes and can run scripts. */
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
