// Which page a screen shows, in the canvas's terms. A published draft is served at `drafts/<slug>.html` and a live
// screen at its own address, but threads, pins and the issues that come back all name the page the canvas knows the
// screen by (`/__canvas-draft/<slug>`, `/orders`), so what a page says about itself is put back into those terms.

import { samePage } from '../shared/paths.ts';
import type { ScreenSource } from '../shared/published.ts';
import type { FrameModel } from '../shell/board.ts';

/** A URL's path, query and hash: how the inspector names the page an element is on. */
export function pathOf(url: string): string | null {
  if (!URL.canParse(url)) return null;
  const u = new URL(url);
  return `${u.pathname}${u.search}${u.hash}`;
}

/**
 * The canvas's name for `page` (a path, query and hash) in this screen. A draft is always its own page. A live screen
 * still on the address it was published with (a #/route is part of it, an #anchor isn't) is the screen's page; one
 * that's been followed somewhere else names where it is now.
 */
export function canvasPage(frame: Pick<FrameModel, 'path'>, source: ScreenSource | undefined, page: string): string {
  if (source?.kind !== 'live') return frame.path;
  const published = pathOf(source.url);
  return published !== null && samePage(page, published) ? frame.path : page;
}

/** The page each linked screen shows, as the canvas names it, from the addresses their inspectors gave. */
export function linkedPages(
  frames: FrameModel[],
  sources: Record<string, ScreenSource>,
  links: Readonly<Record<string, string>>,
): Record<string, string> {
  const pages: Record<string, string> = {};
  for (const frame of frames) {
    const url = links[frame.id];
    const page = url === undefined ? null : pathOf(url);
    if (page !== null) pages[frame.id] = canvasPage(frame, sources[frame.id], page);
  }
  return pages;
}
