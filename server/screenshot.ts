const LOAD_TIMEOUT = 20_000;
// Time for the page's own first render after `load`.
const SETTLE = 300;

const NO_BROWSER =
  'Screenshots need Google Chrome and the optional playwright-core package. Install them, or ask the user to look.';

/**
 * A PNG of `url` at this size, in a browser nobody sees. It has no cookies, so a page behind a login shows what a
 * logged-out visitor gets, and it shows what's in source: previews waiting in the canvas aren't in it.
 */
/** It loads whatever page it's sent to, unasked, so a bug in Chrome should stay in Chrome's sandbox. */
export const BROWSER = { channel: 'chrome', chromiumSandbox: true };

export async function takeScreenshot(
  url: string,
  size: { width: number; height: number },
  fullPage: boolean,
): Promise<Buffer> {
  // Loaded on first use: most sessions never take one, and the canvas runs without it.
  const { chromium } = await import('playwright-core').catch(() => {
    throw new Error(NO_BROWSER);
  });
  const browser = await chromium.launch(BROWSER).catch(() => {
    throw new Error(NO_BROWSER);
  });
  try {
    const page = await browser.newPage({ viewport: size });
    await page.goto(url, { waitUntil: 'load', timeout: LOAD_TIMEOUT });
    await page.waitForTimeout(SETTLE);
    return await page.screenshot({ fullPage });
  } finally {
    await browser.close();
  }
}
