import { canvasAddress } from './reviewedSite.ts';

/**
 * A site under review is shown from the canvas's own origin, so a script of its own that goes to the site's full
 * address (`location.href = 'https://site.example/about'`) would take the screen out of the canvas and away from its
 * inspector. `location` can't be wrapped, but the Navigation API says where a page is about to go and lets it be
 * called off: such a navigation is, and made again to the same place on the canvas's origin. Any other site is left
 * alone. `localizeLinks` (server/inject.ts) does the same for links, in the markup; what opens a new window is kept by
 * `keepOpened.ts` and a form that posts by `keepForms.ts`.
 */

/** What of a `NavigateEvent` is read here. */
export interface Going {
  destination: { url: string };
  cancelable: boolean;
  /** A form's body, which going again would lose. */
  formData: FormData | null;
  downloadRequest: string | null;
  navigationType: string;
  preventDefault(): void;
}

export interface Keeping {
  location: Pick<Location, 'origin' | 'assign' | 'replace'> & { href?: string };
  document?: Pick<Document, 'readyState'>;
  navigation?: { addEventListener(type: 'navigate', hear: (event: Going) => void): void };
}

export function keepInCanvas(win: Keeping, reviewed: string): void {
  win.navigation?.addEventListener('navigate', (event) => {
    const to = canvasAddress(event.destination.url, reviewed, win.location.origin);
    if (!to || !event.cancelable || event.formData || event.downloadRequest !== null) return;
    event.preventDefault();
    // A page that sends every visitor to another of its addresses would send this one there again and again, so while
    // it loads, a move to where it already is goes nowhere.
    if (to === win.location.href && win.document?.readyState !== 'complete') return;
    if (event.navigationType === 'replace') win.location.replace(to);
    else win.location.assign(to);
  });
}
