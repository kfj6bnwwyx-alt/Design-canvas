// For tests: asking the canvas for something as its own page does, with its Origin and a key it was given.
import { NEEDS_PAGE_KEY, PAGE_KEY } from '../src/shared/pageKey.ts';

const keys = new Map<string, string>();

/** The headers the page of the canvas at `origin` sends, with the key it got the way the page gets one. */
export async function pageHeaders(origin: string): Promise<Record<string, string>> {
  if (!keys.has(origin)) {
    const res = await fetch(`${origin}/__canvas/api/page-key`, { method: 'POST', headers: { origin }, body: '{}' });
    if (res.ok) keys.set(origin, (await res.json()).key);
  }
  const key = keys.get(origin);
  return { origin, ...(key && { [PAGE_KEY]: key }) };
}

/** `fetch`, as the canvas's own page; its headers are sent unless `init` has others. */
export async function fetchAsPage(url: string, init: RequestInit & { headers?: Record<string, string> } = {}) {
  const { origin } = new URL(url);
  const send = async () =>
    fetch(url, {
      ...init,
      headers: { 'content-type': 'application/json', ...(await pageHeaders(origin)), ...init.headers },
    });
  const res = await send();
  // A port another canvas had before: its key is no good here.
  if (!res.headers.has(NEEDS_PAGE_KEY)) return res;
  keys.delete(origin);
  return send();
}
