const LOAD_TIMEOUT = 20_000;
// Time for the page's own first render after `load`.
const SETTLE = 300;

const NO_BROWSER =
  'Screenshots need Google Chrome and the optional playwright-core package. Install them, or ask the user to look.';

/** It loads whatever page it's sent to, unasked, so a bug in Chrome should stay in Chrome's sandbox. */
export const BROWSER = { channel: 'chrome', chromiumSandbox: true };

export interface Size {
  width: number;
  height: number;
}

/** Where an element was on the page, in CSS px from the page's top left, as a picture from the top is taken. */
export interface FoundRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Capture {
  png: Buffer;
  /** For each selector asked for, in order: where its element was, or null when none matched. */
  found: (FoundRect | null)[];
  /** What `collect` reported, unchecked; missing when it wasn't asked for or failed. */
  elements?: unknown;
  /** What the page's address answered with, such as 200 or 404; missing when the browser didn't say. */
  status?: number;
}

export interface CaptureOptions {
  /** The whole page, as tall as it goes. */
  fullPage?: boolean;
  /** Only the top of the page, this size, however far it goes below the window. */
  clip?: Size;
  /** Selectors to find the elements of, in px from the page's top left. */
  find?: string[];
  /** The built dist/inspector-capture.js, to record what's on the picture with. */
  collect?: string;
}

/** A browser nobody sees, kept open to take several pictures in turn. */
export interface ScreenBrowser {
  /** A picture of `url` in a window of `viewport`'s size. */
  capture(url: string, viewport: Size, options?: CaptureOptions): Promise<Capture>;
  close(): Promise<void>;
}

/** What scripts/build.mjs calls the capture bundle's exports. */
const CAPTURE_GLOBAL = '__canvasCapture';

/**
 * The page's elements, by the capture bundle, run as a string rather than a function so tsx has nothing to wrap. It's
 * strict code run by `eval`, so its global stays inside this one run, and the page's own policy doesn't apply to it.
 */
export const collectScript = (bundle: string, picture: Size): string =>
  `${bundle}\n;${CAPTURE_GLOBAL}.collect(${Number(picture.width)}, ${Number(picture.height)})`;

/**
 * In the canvas the screen's frame is as tall as the screen, while the page's window units stay the device's. Here the
 * window is the device's, so the page's root is made at least as tall as the picture: a shorter page then shows its
 * background below, as the canvas does, and the picture is the screen's size, which Chrome would otherwise cut it to.
 */
export const reachScript = (picture: Size): string =>
  `document.documentElement.style.setProperty('min-height', '${Number(picture.height)}px', 'important')`;

/**
 * Back to the top of the page, at once even where the page asks for smooth scrolling, then two frames for whatever the
 * page does about it. A page opened at a `#hash`, or one that restores where it was, has scrolled; the picture is of the
 * top, and its pins and elements are measured there too, so all three agree. Each still adds what scroll is left.
 */
export const TO_TOP =
  "window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))";

/**
 * The picture's area. With `clip`, it's the top of the page below the window too, which Chrome draws without making
 * the window any bigger, so `100vh` is still the device's height.
 */
function shotArea({ fullPage = false, clip }: CaptureOptions) {
  return clip ? { fullPage: true, clip: { x: 0, y: 0, ...clip } } : { fullPage };
}

/**
 * Runs in the page, so it uses nothing from outside itself. A selector through shadow roots is written
 * `host >>> inner`, as the canvas's anchors write it. No function in it has a name of its own: run through tsx, a named
 * one gets wrapped in a helper the page doesn't have.
 */
export function findRects(selectors: string[]): (FoundRect | null)[] {
  return selectors.map((selector) => {
    try {
      let root: ParentNode | null = document;
      let el: Element | null = null;
      for (const part of selector.split(' >>> ')) {
        el = root?.querySelector(part) ?? null;
        root = el?.shadowRoot ?? null;
      }
      const r = el?.getBoundingClientRect();
      return r ? { x: r.x + window.scrollX, y: r.y + window.scrollY, width: r.width, height: r.height } : null;
    } catch {
      return null; // not a selector this browser reads
    }
  });
}

/**
 * Open a browser for pictures. Each picture is taken in a page of its own with no cookies, so a page behind a login
 * shows what a logged-out visitor gets, and it shows what's in source: previews waiting in the canvas aren't in it.
 */
export async function launchScreenBrowser(): Promise<ScreenBrowser> {
  // Loaded on first use: most sessions never take one, and the canvas runs without it.
  const { chromium } = await import('playwright-core').catch(() => {
    throw new Error(NO_BROWSER);
  });
  const browser = await chromium.launch(BROWSER).catch(() => {
    throw new Error(NO_BROWSER);
  });
  return {
    async capture(url, viewport, options = {}) {
      const page = await browser.newPage({ viewport });
      try {
        const answer = await page.goto(url, { waitUntil: 'load', timeout: LOAD_TIMEOUT });
        await page.waitForTimeout(SETTLE);
        const { find = [], collect, clip } = options;
        if (clip) await page.evaluate(reachScript(clip));
        await page.evaluate(TO_TOP);
        const found = find.length ? await page.evaluate(findRects, find) : [];
        const png = await page.screenshot(shotArea(options));
        // After the picture, so nothing it does can show in it. Failing only means the picture can't be inspected.
        const elements = collect
          ? await page.evaluate(collectScript(collect, clip ?? viewport)).catch(() => undefined)
          : undefined;
        return { png, found, elements, status: answer?.status() };
      } finally {
        await page.close();
      }
    },
    close: () => browser.close(),
  };
}

/** A PNG of `url` at this size, in a browser opened for it alone. */
export async function takeScreenshot(url: string, size: Size, fullPage: boolean): Promise<Buffer> {
  const browser = await launchScreenBrowser();
  try {
    return (await browser.capture(url, size, { fullPage })).png;
  } finally {
    await browser.close();
  }
}
