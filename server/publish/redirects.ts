// Where a live screen's page ends up. A site that sends its pages elsewhere (the apex to `www`) can't be inspected from
// the board at the address it was asked for: the board hears a screen only from the origin its page was published at.
// So publishing follows the page's redirects, with a plain GET, and records the address it reaches when that is
// the same site. Anything else keeps the first address and says why: a login page on another host must never become
// a screen's page without the person knowing.

import { isPublicUrl } from '../../src/shared/published.ts';
import { isPrivateHost } from './addresses.ts';

/** Hops followed at most. */
export const MAX_HOPS = 5;
/** Time for the whole chain. */
export const REDIRECT_TIMEOUT = 5_000;

/** What following a page's redirects found: nothing to say, the address it ends at, or why it keeps the first. */
export type Landing = { url: string } | { kept: string };

/** The part of a response this reads. */
interface Hop {
  status: number;
  headers: { get(name: string): string | null };
}

/** How one address is asked for: a plain GET that doesn't follow redirects, its body not read. */
export type Ask = (url: string, signal: AbortSignal) => Promise<Hop>;

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

export const askOnce: Ask = async (url, signal) => {
  const res = await fetch(url, { redirect: 'manual', signal });
  await res.body?.cancel();
  return res;
};

/** The bare host, with a leading `www.` taken off. */
const bare = (host: string) => host.toLowerCase().replace(/^www\./, '');

/** Whether the final host is the first one, its `www.` variant, or a subdomain of it. */
export function sameSite(first: string, final: string): boolean {
  const [a, b] = [first.toLowerCase(), final.toLowerCase()];
  return a === b || bare(a) === bare(b) || b.endsWith(`.${a}`) || b.endsWith(`.${bare(a)}`);
}

/** The address a board may frame for a page that ended here: its origin, path and query. */
const shown = (u: URL) => `${u.origin}${u.pathname}${u.search}`;

/** Whether the page that was reached may be the screen's, given where it was asked for; or why not. */
export function landingFor(first: string, reached: string): Landing | null {
  const [from, to] = [new URL(first), new URL(reached)];
  if (shown(from) === shown(to)) return null;
  const host = to.hostname;
  if (to.username || to.password) return { kept: `it redirects to an address with a password in it` };
  if (!isPublicUrl(reached)) return { kept: `it redirects to an address a browser wouldn’t frame` };
  if (isPrivateHost(to.hostname)) return { kept: `it redirects to ${host}, which is on this machine or its network` };
  if (!sameSite(from.hostname, to.hostname))
    return { kept: `it redirects to ${host}, another site (it may be a login page)` };
  return { url: shown(to) };
}

/** The address a redirect goes to, or why it isn't followed. */
function nextHop(to: string, from: string): URL | string {
  const next = URL.canParse(to, from) ? new URL(to, from) : null;
  if (!next || (next.protocol !== 'http:' && next.protocol !== 'https:'))
    return 'it redirects to something that isn’t a web page';
  if (isPrivateHost(next.hostname)) return 'it redirects to an address on this machine or its network';
  return next;
}

/** Where the chain ended, and the last response; `refused` says why it wasn't followed on, `failed` that a request failed. */
export interface Followed {
  reached: string;
  last: Hop | null;
  refused?: string;
  failed?: string;
}

/**
 * Follow a page's redirects. Returns the address reached and the last response, or why the chain was left where it
 * was: too many hops, a way out of http and https, or a hop to a private address (`refused`), or a request that
 * failed or took too long (`failed`).
 */
export async function follow(url: string, ask: Ask = askOnce, timeout = REDIRECT_TIMEOUT): Promise<Followed> {
  const signal = AbortSignal.timeout(timeout);
  let at = url;
  let last: Hop | null = null;
  for (let hops = 0; hops <= MAX_HOPS; hops++) {
    try {
      last = await ask(at, signal);
    } catch (err) {
      return { reached: at, last, failed: (err as Error).message };
    }
    const to = REDIRECTS.has(last.status) ? last.headers.get('location') : null;
    if (!to) return { reached: at, last };
    if (hops === MAX_HOPS) return { reached: at, last, refused: `it redirects more than ${MAX_HOPS} times` };
    const next = nextHop(to, at);
    if (typeof next === 'string') return { reached: at, last, refused: next };
    next.hash = '';
    at = next.href;
  }
  return { reached: at, last };
}

/** What a followed chain means for the screen: null when it ended where it began, or couldn't be asked. */
export function landing(url: string, followed: Followed): Landing | null {
  if (followed.refused) return { kept: followed.refused };
  if (followed.failed) return null;
  return landingFor(url, followed.reached);
}
