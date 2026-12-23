// Which addresses are the site under review's, and where on the canvas they are. The site's own address, and the same
// host with or without `www.` and over `http` or `https`, are one site. Any other subdomain is a different site: the
// canvas has one target, so showing its pages under the target's paths would show the wrong page.

const bare = (hostname: string): string => hostname.replace(/^www\./, '');

const isSite = (to: URL, reviewed: URL): boolean =>
  (to.protocol === 'http:' || to.protocol === 'https:') &&
  to.port === reviewed.port &&
  bare(to.hostname) === bare(reviewed.hostname);

function parsed(address: string, base?: string): URL | null {
  try {
    return new URL(address, base);
  } catch {
    return null;
  }
}

/** Where on the canvas's origin `destination` is, when it's on the reviewed site's; null for anywhere else. */
export function canvasAddress(destination: string, reviewed: string, canvas: string): string | null {
  const to = parsed(destination);
  const site = parsed(reviewed);
  if (!to || !site || to.origin === canvas || !isSite(to, site)) return null;
  // Joined as text: a path that starts `//` would otherwise be read as naming another host.
  return `${canvas}${to.pathname}${to.search}${to.hash}`;
}

/** As `canvasAddress`, for an address that may be relative, or already on the canvas's origin. */
export function openedAddress(address: string, base: string, reviewed: string, canvas: string): string | null {
  const to = parsed(address, base);
  if (!to) return null;
  return to.origin === canvas ? to.href : canvasAddress(to.href, reviewed, canvas);
}
