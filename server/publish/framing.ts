import { follow, type Landing, landing } from './redirects.ts';
import type { Framing } from './sources.ts';

/** Whether a `frame-ancestors` in this policy keeps a board on another site from framing the page. */
function ancestorsRefuse(csp: string): boolean {
  // Several policies arrive joined by commas, and every one of them applies.
  for (const directive of csp.split(/[,;]/)) {
    const [name, ...sources] = directive.trim().toLowerCase().split(/\s+/);
    if (name === 'frame-ancestors' && !(sources.length === 1 && sources[0] === '*')) return true;
  }
  return false;
}

/**
 * Whether a page's answer says no to being framed by a board elsewhere. Any `X-Frame-Options` counts: the values a
 * browser honours all refuse another site, and taking a picture of a page that would have framed costs little.
 */
export function refusesFrame(headers: { get(name: string): string | null }): boolean {
  if (headers.get('x-frame-options')?.trim()) return true;
  const csp = headers.get('content-security-policy');
  return !!csp && ancestorsRefuse(csp);
}

/** What asking the site for a page found: whether it may be framed, and where its redirects lead. */
async function check(url: string): Promise<{ framing: Framing; landed: Landing | null }> {
  const followed = await follow(url);
  const landed = landing(url, followed);
  if (followed.failed || !followed.last) return { framing: { unreachable: followed.failed ?? 'no answer' }, landed };
  return { framing: refusesFrame(followed.last.headers) ? 'refused' : 'allowed', landed };
}

/** Check each address, all at once: its framing, and where a page that redirects ends up. */
export async function checkAll(
  urls: string[],
): Promise<{ framing: Map<string, Framing>; landed: Map<string, Landing> }> {
  const answers = await Promise.all(urls.map(check));
  const landed = new Map<string, Landing>();
  urls.forEach((u, i) => {
    const l = answers[i].landed;
    if (l) landed.set(u, l);
  });
  return { framing: new Map(urls.map((u, i) => [u, answers[i].framing])), landed };
}
