// Where each screen's page runs, as far as the board is concerned: how it's sandboxed, the origin its messages must
// come from, and where the board posts to it. A page framed from the board's own origin could otherwise script the
// board, so it runs without `allow-same-origin`, as a draft does, and its origin is then opaque ("null").

import type { ScreenSource } from '../shared/published.ts';

/** A live page of another site runs as itself; it may open the pages it links to and send its forms. */
const LIVE_SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-popups';
/** A live page on the board's own origin: the same, but kept from reaching the board. */
const OWN_ORIGIN_SANDBOX = 'allow-scripts allow-forms allow-popups';
/** A draft is copied beside the board: without `allow-same-origin` it can't reach it. */
const DRAFT_SANDBOX = 'allow-scripts';

/** The opaque origin a sandboxed page's messages arrive from. */
const OPAQUE = 'null';

const originOf = (url: string): string | null => (URL.canParse(url) ? new URL(url).origin : null);

/** Whether a live page is served from the board's own origin, and so must not run as itself. */
export const onBoardOrigin = (url: string, boardOrigin: string): boolean => originOf(url) === boardOrigin;

/** The sandbox a screen's frame gets; null for a screen with no frame. */
export function sandboxOf(source: ScreenSource | undefined, boardOrigin: string): string | null {
  if (source?.kind === 'draft') return DRAFT_SANDBOX;
  if (source?.kind !== 'live') return null;
  return onBoardOrigin(source.url, boardOrigin) ? OWN_ORIGIN_SANDBOX : LIVE_SANDBOX;
}

/**
 * The origin a screen's messages must come from: the published page's own for a live page, opaque for one that's
 * sandboxed. A page its frame was taken to on another site is not heard. Null for a screen with no frame.
 */
export function messageOrigin(source: ScreenSource | undefined, boardOrigin: string): string | null {
  const sandbox = sandboxOf(source, boardOrigin);
  if (!sandbox) return null;
  if (!sandbox.includes('allow-same-origin')) return OPAQUE;
  return source?.kind === 'live' ? originOf(source.url) : null;
}

/**
 * Where the board posts to a screen's page. An opaque origin is reached only by `*`, and the page decides itself
 * whether to trust the board; a live page of another site gets its published origin, so nothing reaches a page its
 * frame has since been taken to elsewhere.
 */
export function postTarget(source: ScreenSource | undefined, boardOrigin: string): string | null {
  const origin = messageOrigin(source, boardOrigin);
  return origin === OPAQUE ? '*' : origin;
}
