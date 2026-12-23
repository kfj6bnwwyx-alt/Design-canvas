/**
 * A site under review is shown from the canvas's own origin, so a script of its own that goes to the site's full
 * address (`location.href = 'https://site.example/about'`) would take the screen out of the canvas and away from its
 * inspector. `location` can't be wrapped, but the Navigation API says where a page is about to go and lets it be
 * called off: such a navigation is, and made again to the same place on the canvas's origin. Any other site is left
 * alone. `localizeLinks` (server/inject.ts) does the same for links, in the markup.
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
  location: Pick<Location, 'origin' | 'assign' | 'replace'>;
  navigation?: { addEventListener(type: 'navigate', hear: (event: Going) => void): void };
}

/** Where on the canvas's origin `destination` is, when it's on the reviewed site's; null for anywhere else. */
export function canvasAddress(destination: string, reviewed: string, canvas: string): string | null {
  let to: URL;
  try {
    to = new URL(destination);
  } catch {
    return null;
  }
  // Joined as text: a path that starts `//` would otherwise be read as naming another host.
  return to.origin === reviewed ? `${canvas}${to.pathname}${to.search}${to.hash}` : null;
}

export function keepInCanvas(win: Keeping, reviewed: string): void {
  win.navigation?.addEventListener('navigate', (event) => {
    const to = canvasAddress(event.destination.url, reviewed, win.location.origin);
    if (!to || !event.cancelable || event.formData || event.downloadRequest !== null) return;
    event.preventDefault();
    if (event.navigationType === 'replace') win.location.replace(to);
    else win.location.assign(to);
  });
}
