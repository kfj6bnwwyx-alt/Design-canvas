// The status the proxy last served each page with (SPEC.md, "Last-seen snapshots"), so the server knows whether a
// snapshot arriving for a page is of an error page. The proxy sees the browser's real request, cookies and all, so a
// logged-in page that would answer 500 without them isn't mistaken for broken, and nothing more is asked of the app.
// What a screen shows was loaded last, so the last status is the one: a page never loaded as a document here (reached
// by `history.pushState`, or forgotten) raises no objection. Only a screen's own loads count (`screenLoad`): a
// screen is a frame of the board's, and `screenshot_page` and `canvas publish` load a page at the top of a headless
// browser with no cookies, whose logged-out answer mustn't stand for what the person's screen got.

import { withoutHash } from '../src/shared/paths.ts';

/**
 * Whether a request is a screen loading its page: the browser says it's for a frame (`Sec-Fetch-Dest`, which no page
 * can set). Anything else, a headless browser's own load or a tab opened on the app, isn't recorded. A page framing
 * another of the app's pages in the person's browser does get recorded, with the person's cookies: a true answer.
 */
export function screenLoad(headers: Record<string, string | string[] | undefined>): boolean {
  return headers['sec-fetch-dest'] === 'iframe';
}

/** How many pages are remembered; the one served longest ago is forgotten first. */
const MOST_PAGES = 1000;

export class PageStatuses {
  private readonly last = new Map<string, number>();

  constructor(private readonly most = MOST_PAGES) {}

  /** A page (path and query) was served with `status`. */
  record(page: string, status: number): void {
    const key = withoutHash(page);
    this.last.delete(key);
    this.last.set(key, status);
    if (this.last.size > this.most) this.last.delete(this.last.keys().next().value as string);
  }

  /** The status a page was last served with, or null when it hasn't been. */
  of(page: string): number | null {
    return this.last.get(withoutHash(page)) ?? null;
  }
}

/**
 * Whether a snapshot of a page last served with `status` may be kept: anything but an error; never a server error,
 * which is what broke; a 4xx (a designed not-found page) unless it would replace a snapshot of the page working, so a
 * session that ran out doesn't put "Please sign in" over a dashboard.
 */
export function mayKeep(status: number | null, replacesGood: boolean): boolean {
  if (status === null || status < 400) return true;
  return status < 500 && !replacesGood;
}
