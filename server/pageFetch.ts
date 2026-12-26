// A page asked of the app (or the site under review) to draw over, where the canvas has no last-seen copy of it: a plain
// GET with a review's bypass header and no cookies, so what's written into a draft, which is shared through git, is what
// a visitor gets, never a signed-in page. Scripts don't run, so what they draw isn't in it.

import { MAX_DRAFT_FILE } from './drafts.ts';
import { rootedAddresses } from './rootedAddresses.ts';

/** The most redirects followed, all of them on the app. */
const MAX_HOPS = 5;
const TIMEOUT = 10_000;

/** `note` is what couldn't be read of the page's look, to be said with the draft. */
export type PageRead = { html: string; note?: string } | { error: string };

export interface AppPages {
  /** Where the app is reached. */
  base: URL;
  /** Sent with the request: a preview's protection bypass. */
  headers?: Record<string, string>;
  /** Told of a page read, with its address after its redirects, and waited for; may give the read's note. */
  onRead?: (html: string, url: URL) => Promise<string | undefined> | undefined;
}

/** Full addresses of the site in links and sources, made paths, which the drafts' origin sends on to the app. */
export function localAddresses(html: string, origins: string[]): string {
  let out = html;
  for (const origin of origins) {
    const escaped = origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`(\\s(?:href|src)\\s*=\\s*["'])${escaped}(?=/)`, 'gi'), '$1');
  }
  return out;
}

/** The address a redirect goes to, or why it isn't followed. */
export function hop(from: URL, location: string | null, base: URL): URL | { error: string } {
  const to = location ? new URL(location, from) : null;
  if (!to) return { error: 'it redirects nowhere' };
  return to.origin === base.origin ? to : { error: `it redirects to ${to.origin}, another address` };
}

/** The answer's text, or why it isn't a page a draft can be made of. */
async function pageText(res: Response): Promise<PageRead> {
  const type = res.headers.get('content-type') ?? '';
  if (!res.ok || !type.includes('text/html')) {
    await res.body?.cancel();
    return { error: res.ok ? 'it isn\u2019t a web page' : `it answered ${res.status}` };
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of res.body ?? []) {
    size += chunk.length;
    if (size > MAX_DRAFT_FILE) return { error: 'it is too large for a draft' };
    chunks.push(chunk);
  }
  const charset = /charset=["']?([\w-]+)/i.exec(type)?.[1];
  return { html: decoder(charset).decode(Buffer.concat(chunks)) };
}

function decoder(charset: string | undefined): TextDecoder {
  try {
    return new TextDecoder(charset);
  } catch {
    return new TextDecoder();
  }
}

/** For a draft: what the page wrote beside itself or with the app's full address, as paths from the root. */
const localised = (read: PageRead, base: URL, url: URL): PageRead =>
  'html' in read ? { html: localAddresses(rootedAddresses(read.html, url), [base.origin]) } : read;

/** The page's text as a draft takes it, with whoever wants to know told of it. */
async function answered(res: Response, url: URL, { base, onRead }: AppPages): Promise<PageRead> {
  const read = await pageText(res);
  if (!('html' in read)) return read;
  const note = await onRead?.(read.html, url);
  return { ...localised(read, base, url), ...(note && { note }) };
}

/** `page` (a path on the app) as the app serves it to a visitor, following its own redirects. */
export async function readAppPage(app: AppPages, page: string): Promise<PageRead> {
  const { base, headers } = app;
  let url = new URL(page, base);
  if (url.origin !== base.origin) return { error: 'it isn\u2019t on the app' };
  try {
    const signal = AbortSignal.timeout(TIMEOUT);
    for (let hops = 0; hops <= MAX_HOPS; hops++) {
      const res = await fetch(url, { redirect: 'manual', signal, headers: { accept: 'text/html', ...headers } });
      if (res.status < 300 || res.status >= 400) return answered(res, url, app);
      await res.body?.cancel();
      const next = hop(url, res.headers.get('location'), base);
      if ('error' in next) return next;
      url = next;
    }
    return { error: `it redirects more than ${MAX_HOPS} times` };
  } catch {
    return { error: 'the app couldn\u2019t be reached' };
  }
}
