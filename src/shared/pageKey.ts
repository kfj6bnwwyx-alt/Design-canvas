// What the canvas's own page shows to read what is here and to act for the person (server/pageKeys.ts,
// src/shell/pageKey.ts). An Origin says which page asks, but any program can write one, and a browser sends none with a
// `GET`; this it has to have been given.

/** The header a page's key goes in. */
export const PAGE_KEY = 'x-canvas-page-key';

/** Set on a refusal that was for want of a key, so the page knows to ask for one rather than show it. */
export const NEEDS_PAGE_KEY = 'x-canvas-needs-page-key';

/** How the link printed in the terminal carries its pass: after the `#`, which no server is sent. */
export const PASS_HASH = '#page-key=';

const refusal = (link: string) =>
  `An agent is working, and this browser first opened the canvas after it started, so it can’t be shown what is here yet. Use the browser that already has the canvas open${link}, or press Stop to end the work. Otherwise it opens once this run ends.`;

/** What such a page is told. */
export const NO_PAGE_KEY = refusal('');
/** The same where a link was printed in the person's terminal. */
export const NO_PAGE_KEY_LINK = refusal(', open the link printed in the terminal the canvas was started from');
