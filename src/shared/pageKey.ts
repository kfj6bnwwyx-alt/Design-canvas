// What the canvas's own page shows to act for the person (server/pageKeys.ts, src/shell/pageKey.ts). An Origin says
// which page asks, but any program can write one; this it has to have been given.

/** The header a page's key goes in. */
export const PAGE_KEY = 'x-canvas-page-key';

/** Set on a refusal that was for want of a key, so the page knows to ask for one rather than show it. */
export const NEEDS_PAGE_KEY = 'x-canvas-needs-page-key';

/** How the link printed in the terminal carries its pass: after the `#`, which no server is sent. */
export const PASS_HASH = '#page-key=';

/** A key, and a pass its page can get another with once, after it's loaded again. */
export interface PageGrant {
  key: string;
  pass: string;
}

export const NO_PAGE_KEY =
  'An agent is working, and this page was opened since, so it can’t act for you until that ends. Use the tab you asked from, or open the link printed where the canvas was started.';
