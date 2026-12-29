// Playwright's `test`, with the bar at an element turned off to begin with: it sits over the top of the page the other
// flows click in. e2e/elementBar.spec.ts is the flow with it on (`test.use({ elementBar: 'on' })`). A context a flow makes for itself calls `barOff`.
import { type BrowserContext, test as base } from '@playwright/test';

export * from '@playwright/test';

/** Turn the bar off in every page of `context` where the flow hasn't set it, before the canvas reads it. */
export const barOff = (context: BrowserContext) =>
  context.addInitScript(() => {
    // The canvas is the top window; a screen's page has storage of its own, and nothing there reads this.
    if (window !== window.top) return;
    try {
      if (localStorage.getItem('canvas:element-bar') === null) localStorage.setItem('canvas:element-bar', 'off');
    } catch {
      // A page with no storage, as a sandboxed one.
    }
  });

export const test = base.extend<{ elementBar: 'on' | 'off'; barSetting: undefined }>({
  elementBar: ['off', { option: true }],
  barSetting: [
    async ({ context, elementBar }, use) => {
      if (elementBar === 'off') await barOff(context);
      await use(undefined);
    },
    { auto: true },
  ],
});
