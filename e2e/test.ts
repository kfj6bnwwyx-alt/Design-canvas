// Playwright's `test`, with the bar at an element turned off to begin with: it sits over the top of the page the other
// flows click in. e2e/elementBar.spec.ts is the flow with it on (`test.use({ elementBar: 'on' })`). A context a flow makes
// for itself calls `barOff`. `CANVAS_E2E_BAR=on` leaves it on everywhere, as people have it, to look for what it gets
// in the way of: a flow that clicks under the bar, or uses the ask icon it stands in for, fails then.
//
// What a flow asks of the canvas itself (`request.get('/__canvas/api/…')`) goes as the canvas's own page sends it, with a
// key it was given the way a page is, and its Origin where it acts: nothing else may read or act there. To ask as another
// program would, with neither, use `fetch`.
import { type APIRequestContext, type APIResponse, type BrowserContext, test as base } from '@playwright/test';
import { NEEDS_PAGE_KEY, PAGE_KEY } from '../src/shared/pageKey.ts';

export * from '@playwright/test';

const BAR_ON = process.env.CANVAS_E2E_BAR === 'on';

/** Turn the bar off in every page of `context` where the flow hasn't set it, before the canvas reads it. */
export async function barOff(context: BrowserContext): Promise<void> {
  if (BAR_ON) return;
  await context.addInitScript(() => {
    // The canvas is the top window; a screen's page has storage of its own, and nothing there reads this.
    if (window !== window.top) return;
    try {
      if (localStorage.getItem('canvas:element-bar') === null) localStorage.setItem('canvas:element-bar', 'off');
    } catch {
      // A page with no storage, as a sandboxed one.
    }
  });
}

type Sent = Parameters<APIRequestContext['post']>[1];

type Send = (url: string, sent?: Sent) => Promise<APIResponse>;

/** The key given to a flow for each canvas, kept from one flow to the next as a tab left open keeps its own. */
const keys = new Map<string, string>();

/** The browser of the flow that is going. */
let browsing: BrowserContext | undefined;

/** The key the flow's own browser keeps for the canvas at `origin`, if a page of it was opened there. */
async function keptKey(origin: string): Promise<string | undefined> {
  const state = await browsing?.storageState().catch(() => null);
  const kept = state?.origins.find((o) => o.origin === origin)?.localStorage;
  return kept?.find(({ name }) => name === `canvas:page-key:${new URL(origin).port}`)?.value;
}

/**
 * The key for the canvas at `origin`, as its page asks for one; while an agent works there none is given, and the flow's
 * browser has one from before, or nobody has.
 */
async function keyFor(origin: string, post: Send): Promise<string | undefined> {
  const kept = keys.get(origin) ?? (await keptKey(origin));
  if (kept) keys.set(origin, kept);
  if (!keys.has(origin)) {
    const res = await post(`${origin}/__canvas/api/page-key`, { data: {}, headers: { origin } }).catch(() => null);
    if (res?.ok()) keys.set(origin, (await res.json()).key);
  }
  return keys.get(origin);
}

/** Have what `request` asks of a canvas's API come from that canvas's own page. MCP is no page's. */
export function asItsPage(request: APIRequestContext, baseURL: string | undefined): void {
  const post: Send = request.post.bind(request);
  for (const method of ['get', 'post', 'put', 'delete'] as const) {
    const send: Send = request[method].bind(request);
    request[method] = async (url, sent) => {
      const { origin, pathname } = new URL(url, baseURL);
      if (!pathname.startsWith('/__canvas/api/')) return send(url, sent);
      const withKey = async () => {
        const key = await keyFor(origin, post);
        const from = { ...(method !== 'get' && { origin }), ...(key && { [PAGE_KEY]: key }) };
        return send(url, { ...sent, headers: { ...from, ...sent?.headers } });
      };
      const res = await withKey();
      // Another canvas was started at that address since: ask it for one, as the page does.
      if (!res.headers()[NEEDS_PAGE_KEY] || !keys.delete(origin)) return res;
      return withKey();
    };
  }
}

export const test = base.extend<{ elementBar: 'on' | 'off'; barSetting: undefined }>({
  request: async ({ request, baseURL }, use) => {
    asItsPage(request, baseURL);
    await use(request);
  },
  context: async ({ context, baseURL }, use) => {
    browsing = context;
    asItsPage(context.request, baseURL);
    await use(context);
    browsing = undefined;
  },
  elementBar: [BAR_ON ? 'on' : 'off', { option: true }],
  barSetting: [
    async ({ context, elementBar }, use) => {
      if (elementBar === 'off') await barOff(context);
      await use(undefined);
    },
    { auto: true },
  ],
});
