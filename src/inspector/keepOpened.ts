// A site under review that opens a new window would show its page outside the canvas, with no inspector: a
// `window.open` of the site's own, and a link with a `target`, go in the screen instead. A link the page's own script
// handles is left to it, so is a click with a modifier, which is the person's own wish for a new tab.

import { openedAddress } from './reviewedSite.ts';

/** A name of an `<iframe>` in the page: a window opened into one stays in the page already. */
const namesFrame = (win: Window, name: string): boolean =>
  [...win.document.getElementsByName(name)].some((el) => el.tagName === 'IFRAME');

function wrapOpen(win: Window, reviewed: string): void {
  const open = win.open;
  win.open = (url?: string | URL, target?: string, features?: string) => {
    const to = url ? openedAddress(String(url), win.document.baseURI, reviewed, win.location.origin) : null;
    if (!to || (target && namesFrame(win, target))) return open.call(win, url, target, features);
    win.location.assign(to);
    // As a browser answers a window it didn't open: nothing to hold.
    return null;
  };
}

const PLAIN = (e: MouseEvent): boolean => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/** The link a click is on, open shadow roots included, when it opens somewhere other than this window. */
function newWindowLink(win: Window, event: Event): HTMLAnchorElement | null {
  const link = event.composedPath().find((el) => (el as Element).matches?.('a[href], area[href]'));
  if (!link) return null;
  const a = link as HTMLAnchorElement;
  const target = a.getAttribute('target') ?? win.document.querySelector('base[target]')?.getAttribute('target');
  return target && target !== '_self' && !a.hasAttribute('download') && !namesFrame(win, target) ? a : null;
}

function keepLinks(win: Window, reviewed: string): void {
  win.addEventListener(
    'click',
    (event) => {
      const link = PLAIN(event) ? newWindowLink(win, event) : null;
      const to = link && openedAddress(link.href, win.document.baseURI, reviewed, win.location.origin);
      if (!to) return;
      // Added now, so it runs after the page's own listeners, which may have the link to themselves.
      const go = () => {
        if (event.defaultPrevented) return;
        event.preventDefault();
        win.location.assign(to);
      };
      win.addEventListener('click', go, { once: true });
    },
    true,
  );
}

export function keepOpened(win: Window, reviewed: string): void {
  wrapOpen(win, reviewed);
  keepLinks(win, reviewed);
}
