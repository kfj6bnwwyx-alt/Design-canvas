// Playwright's `test`, with the bar at an element turned off to begin with: it sits over the top of the page the other
// flows click in. e2e/elementBar.spec.ts is the flow with it on (`test.use({ elementBar: 'on' })`). A context a flow makes
// for itself calls `barOff`. `CANVAS_E2E_BAR=on` leaves it on everywhere, as people have it, to look for what it gets
// in the way of: a flow that clicks under the bar, or uses the ask icon it stands in for, fails then.
//
// What a flow asks of the canvas itself (`request.post('/__canvas/api/…')`) goes as the canvas's own page sends it, with
// its Origin: nothing else may act there. To ask as another program would, with none, use `fetch`.
import { type APIRequestContext, type BrowserContext, test as base } from '@playwright/test';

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

/** What a request to the canvas's API is sent with, as from its own page. MCP is no page's: it refuses an Origin. */
function fromItsPage(url: string, sent: Sent, baseURL: string | undefined): Sent {
  const { origin, pathname } = new URL(url, baseURL);
  return pathname.startsWith('/__canvas/api/') ? { ...sent, headers: { origin, ...sent?.headers } } : sent;
}

/** Have what `request` posts, puts and deletes at a canvas come from that canvas's own page. */
function asItsPage(request: APIRequestContext, baseURL: string | undefined): void {
  for (const method of ['post', 'put', 'delete'] as const) {
    const send = request[method].bind(request);
    request[method] = (url, sent) => send(url, fromItsPage(url, sent, baseURL));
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
