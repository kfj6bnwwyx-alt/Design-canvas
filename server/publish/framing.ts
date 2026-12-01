import type { Framing } from './sources.ts';

/** Long enough for a slow site's first answer; a board with many screens checks them all at once. */
const CHECK_TIMEOUT = 10_000;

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

/** Ask the site for the page, to read whether it may be framed. Only its headers are read. */
export async function checkFraming(url: string): Promise<Framing> {
  try {
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(CHECK_TIMEOUT) });
    await res.body?.cancel();
    return refusesFrame(res.headers) ? 'refused' : 'allowed';
  } catch (err) {
    return { unreachable: (err as Error).message };
  }
}

/** Check each address, all at once. */
export async function checkAll(urls: string[]): Promise<Map<string, Framing>> {
  const answers = await Promise.all(urls.map(checkFraming));
  return new Map(urls.map((u, i) => [u, answers[i]]));
}
