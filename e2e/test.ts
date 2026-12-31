// Playwright's `test`, with the bar at an element turned off to begin with: it sits over the top of the page the other
// flows click in. e2e/elementBar.spec.ts is the flow with it on (`test.use({ elementBar: 'on' })`). A context a flow makes
// for itself calls `barOff`. `CANVAS_E2E_BAR=on` leaves it on everywhere, as people have it, to look for what it gets
// in the way of: a flow that clicks under the bar, or uses the ask icon it stands in for, fails then.
//
// What a flow asks of the canvas itself (`request.post('/__canvas/api/…')`) goes as the canvas's own page sends it, with
// its Origin and a key it was given the way a page is: nothing else may act there. To ask as another program would, with
// neither, use `fetch`.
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

/** The key for the canvas at `origin`, as its page asks for one; none is given while an agent works there. */
async function keyFor(origin: string, post: Send): Promise<string | undefined> {
  if (!keys.has(origin)) {
    const res = await post(`${origin}/__canvas/api/page-key`, { data: {}, headers: { origin } }).catch(() => null);
    if (res?.ok()) keys.set(origin, (await res.json()).key);
  }
  return keys.get(origin);
}

/** Have what `request` posts, puts and deletes at a canvas come from that canvas's own page. MCP is no page's. */
function asItsPage(request: APIRequestContext, baseURL: string | undefined): void {
  const post: Send = request.post.bind(request);
  for (const method of ['post', 'put', 'delete'] as const) {
    const send: Send = request[method].bind(request);
    request[method] = async (url, sent) => {
      const { origin, pathname } = new URL(url, baseURL);
      if (!pathname.startsWith('/__canvas/api/')) return send(url, sent);
      const withKey = async () => {
        const key = await keyFor(origin, post);
        return send(url, { ...sent, headers: { origin, ...(key && { [PAGE_KEY]: key }), ...sent?.headers } });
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
    asItsPage(context.request, baseURL);
    await use(context);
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
