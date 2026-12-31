import fs from 'node:fs/promises';
import type { Page } from 'playwright-core';
import type { EmptyFields } from '../src/shared/privacy.ts';
import { pictureClip } from './editPictures.ts';
import { REST, type RestSample, restScripts, waitForRest } from './pageRest.ts';
import { CAPTURE_GLOBAL, coveredShot } from './privateCover.ts';
import { builtFiles } from './publish/built.ts';
import { withStyle } from './publish/draftStyle.ts';
import { toolEnv } from './tools.ts';
import type { VisitorCookie } from './visitor.ts';

const LOAD_TIMEOUT = 20_000;

const NO_BROWSER =
  'Screenshots need Google Chrome and the optional playwright-core package. Install them, or ask the user to look.';

/** It loads whatever page it's sent to, unasked, so a bug in Chrome should stay in Chrome's sandbox. */
export const browserOptions = () => ({ channel: 'chrome', chromiumSandbox: true, env: toolEnv() });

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

/** A stylesheet for inside a web component: each host is found in the root of the one before, from the document. */
export interface ShadowStyle {
  hosts: string[];
  css: string;
}

/** A waiting design token edit's value, for the root's declaration or the theme's or body's rule `selector` names. */
export interface TokenValue {
  name: string;
  value: string;
  selector?: string;
}

/** The edits a picture wears, and the selectors to look for them by. */
export interface Wear {
  css: string;
  shadow: ShadowStyle[];
  /** Token values, shown by the canvas's own preview once the page is up (`wearTokens`). */
  tokens?: TokenValue[];
  find: string[];
}

interface Capture {
  png: Buffer;
  /** For each selector asked for, in order: where its element was, or null when none matched. */
  found: (FoundRect | null)[];
  /** What `collect` reported, unchecked; missing when it wasn't asked for or failed. */
  elements?: unknown;
  /** How many parts of the page are covered on the picture, being marked private or named by the project. */
  covered?: number;
  /** How many fields are drawn with nothing in them. */
  fields?: number;
  /** For each selector asked for, in order: whether its element is private. */
  hidden?: boolean[];
  /** What the page's address answered with, such as 200 or 404; missing when the browser didn't say. */
  status?: number;
  /** Where the page ended, after any redirects: the address of the picture. */
  url?: string;
}

export interface CaptureOptions {
  /** The whole page, as tall as it goes. */
  fullPage?: boolean;
  /** Only the top of the page, this size, however far it goes below the window. */
  clip?: Size;
  /** Selectors to find the elements of, in px from the page's top left. */
  find?: string[];
  /** The picture is of the first of `find`'s elements, with a little around it, rather than of the page. */
  ofElement?: boolean;
  /** The built dist/inspector-capture.js, to record what's on the picture with. */
  collect?: string;
  /** A stylesheet put on the page before it settles, which the picture shows. */
  css?: string;
  /** Stylesheets for inside open shadow roots, put there once the page has made them. */
  shadow?: ShadowStyle[];
  /** Design token values the picture wears, as the canvas's preview shows them. */
  tokens?: TokenValue[];
  /** The mark that has the proxy lend this page no cookies of the person's. */
  visitor?: VisitorCookie;
  /** What the project leaves out of every copy of a page (`.canvas/private.json`), beside what the page marks. */
  leaveOut?: string[];
  /** Which fields are drawn with nothing in them: a password's and a secret's, unless it says every one. */
  fields?: EmptyFields;
}

/** How the canvas's pictures are taken: of a site on another machine as a visitor (visitor.ts), with what is private covered. */
type AsSeenByOthers = Pick<CaptureOptions, 'visitor' | 'leaveOut'>;

/** A browser nobody sees, kept open to take several pictures in turn. */
export interface ScreenBrowser {
  /** A picture of `url` in a window of `viewport`'s size. */
  capture(url: string, viewport: Size, options?: CaptureOptions): Promise<Capture>;
  close(): Promise<void>;
}

/**
 * The page's elements, by the capture bundle, run as a string rather than a function so tsx has nothing to wrap. It's
 * strict code run by `eval`, so its global stays inside this one run, and the page's own policy doesn't apply to it.
 */
export const collectScript = (bundle: string, picture: Size, leaveOut: readonly string[] = []): string =>
  `${bundle}\n;${CAPTURE_GLOBAL}.collect(${Number(picture.width)}, ${Number(picture.height)}, ${JSON.stringify(leaveOut)})`;

/**
 * Put the token values on the page by the canvas's own preview (`TokenPreview`, in the capture bundle), so a picture
 * holds a base value back where a theme on the page sets the token itself, as a screen does. Whether it did anything.
 */
async function wearTokens(page: Page, tokens: TokenValue[] | undefined): Promise<boolean> {
  if (!tokens?.length) return false;
  const bundle = await fs.readFile((await builtFiles()).capture, 'utf8').catch(() => {
    throw new Error('The canvas isn’t built, so a picture can’t wear token edits: run npm run build.');
  });
  await page.evaluate(`${bundle}\n;${CAPTURE_GLOBAL}.wearTokens(${JSON.stringify(tokens)})`);
  return true;
}

/** What goes on once the page is up and has made its shadow roots and theme classes. Whether anything did. */
async function wearLate(page: Page, shadow: ShadowStyle[] | undefined, tokens: TokenValue[] | undefined) {
  const dressed = shadow?.length ? await page.evaluate(wearShadow, shadow) : 0;
  return (await wearTokens(page, tokens)) || dressed > 0;
}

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
      // One that isn't shown has no place on the picture, though a `visibility: hidden` one still has a box.
      const shown = !el?.checkVisibility || el.checkVisibility({ visibilityProperty: true });
      const r = shown ? el?.getBoundingClientRect() : undefined;
      return r ? { x: r.x + window.scrollX, y: r.y + window.scrollY, width: r.width, height: r.height } : null;
    } catch {
      return null; // not a selector this browser reads
    }
  });
}

/**
 * Runs in the page, so it uses nothing from outside itself and names no function (see `findRects`): each stylesheet
 * goes last in the open shadow root its hosts lead to. A root that isn't there, or is closed, gets none. Returns how
 * many were put in.
 */
export function wearShadow(styles: ShadowStyle[]): number {
  let worn = 0;
  for (const { hosts, css } of styles) {
    try {
      let root: ParentNode | null = document;
      for (const host of hosts) root = root?.querySelector(host)?.shadowRoot ?? null;
      if (!root) continue;
      const style = document.createElement('style');
      style.textContent = css;
      root.appendChild(style);
      worn++;
    } catch {
      // not a selector this browser reads
    }
  }
  return worn;
}

/** The requests that end: a socket, an event stream or a media stream stays out for good and says nothing of rest. */
const ENDING = new Set(['document', 'stylesheet', 'script', 'image', 'font', 'fetch', 'xhr']);

/**
 * Wait for the page to come to rest (pageRest.ts), counting the requests it has out as the browser sees them. Returns
 * a way to look at the page; the counting stops with the page.
 */
function lookAtRequests(page: Page): () => number {
  const out = new Set<unknown>();
  page.on('request', (r) => ENDING.has(r.resourceType()) && out.add(r));
  page.on('requestfinished', (r) => out.delete(r));
  page.on('requestfailed', (r) => out.delete(r));
  return () => out.size;
}

/** Wait until the page is at rest, as far as the picture's top `height` px are concerned, or the cap is up. */
async function settle(page: Page, requests: () => number, height: number): Promise<void> {
  // A page that is going somewhere else (a script or a refresh) can't be looked at just then: it's not at rest.
  const going: Omit<RestSample, 'requests'> = { running: 1, fontsLoading: false, imagesPending: 0, changes: 0 };
  const look = async (): Promise<RestSample> => ({
    ...(await page.evaluate<Omit<RestSample, 'requests'>>(restScripts.sample(height)).catch(() => going)),
    requests: requests(),
  });
  await waitForRest(look, undefined, REST);
}

/**
 * Open a browser for pictures. Each picture is taken in a page of its own with no cookies, so a page behind a login
 * shows what a logged-out visitor gets, and it shows what's in source unless it's given a stylesheet to wear.
 */
export async function launchScreenBrowser(): Promise<ScreenBrowser> {
  // Loaded on first use: most sessions never take one, and the canvas runs without it.
  const { chromium } = await import('playwright-core').catch(() => {
    throw new Error(NO_BROWSER);
  });
  const browser = await chromium.launch(browserOptions()).catch(() => {
    throw new Error(NO_BROWSER);
  });
  return {
    async capture(url, viewport, options = {}) {
      const page = await browser.newPage({ viewport });
      try {
        const { visitor } = options;
        if (visitor) {
          const { origin } = new URL(url);
          await page.context().addCookies([{ ...visitor, url: origin, httpOnly: true, sameSite: 'Lax' }]);
        }
        return await pictureOf(page, url, viewport, options);
      } finally {
        await page.close();
      }
    },
    close: () => browser.close(),
  };
}

/** Load `url` in a fresh page, wait for it to come to rest, and take its picture and what's asked about its elements. */
async function pictureOf(page: Page, url: string, viewport: Size, options: CaptureOptions): Promise<Capture> {
  const requests = lookAtRequests(page);
  await page.addInitScript(restScripts.watch);
  const answer = await page.goto(url, { waitUntil: 'load', timeout: LOAD_TIMEOUT });
  const { find = [], collect, clip, css, leaveOut = [] } = options;
  if (css) await page.addStyleTag({ content: css });
  const height = clip?.height ?? viewport.height;
  await settle(page, requests, height);
  // A component makes its shadow root, and a script its theme class, after the page loads: these go on once it's at
  // rest, and it rests again.
  if (await wearLate(page, options.shadow, options.tokens)) await settle(page, requests, height);
  if (clip) await page.evaluate(reachScript(clip));
  await page.evaluate(TO_TOP);
  const found = find.length ? await page.evaluate(findRects, find) : [];
  const around = options.ofElement ? pictureClip(found[0]) : null;
  const area = around ? { fullPage: true, clip: around } : shotArea(options);
  const shot = await coveredShot(page, { selectors: leaveOut, find, fields: options.fields }, () =>
    page.screenshot(area),
  );
  // After the picture, so nothing it does can show in it. Failing only means the picture can't be inspected.
  const elements = collect
    ? await page.evaluate(collectScript(collect, clip ?? viewport, leaveOut)).catch(() => undefined)
    : undefined;
  const { png, covered, fields, found: hidden } = shot;
  return { png, found, covered, fields, hidden, elements, status: answer?.status(), url: page.url() };
}

/**
 * Does this work in a browser opened for it, then closes that browser without waiting: Chrome can take ten seconds to
 * go on a busy machine, and what it was opened for is done.
 */
export async function inBrowser<B extends { close: () => Promise<void> }, T>(
  browser: B,
  work: (browser: B) => Promise<T>,
): Promise<T> {
  try {
    return await work(browser);
  } finally {
    void browser.close().catch(() => {});
  }
}

/** A PNG of `url` at this size, in a browser opened for it alone, and where the page ended. */
export async function takeScreenshot(
  url: string,
  size: Size,
  fullPage: boolean,
  wear?: Wear,
  as?: AsSeenByOthers,
): Promise<{ png: Buffer; endedAt: string | undefined; notFound: number; covered: number }> {
  return inBrowser(await launchScreenBrowser(), async (browser) => {
    const { png, url: endedAt, found, covered = 0 } = await browser.capture(url, size, { fullPage, ...wear, ...as });
    return { png, endedAt, notFound: missing(found), covered };
  });
}

/** How many of the elements looked for had no place on the picture. */
const missing = (found: (FoundRect | null)[]) => found.filter((f) => !f).length;

/**
 * A PNG of a saved page (a last-seen snapshot), drawn as a copy and nothing more: scripts off, the network refused (the
 * page is its own markup, with its pictures and fonts inside it), so it can't fetch or run anything whatever it says.
 * The page is set into a blank document of this size, not loaded from an address.
 */
export async function takeSavedPicture(
  html: string,
  size: Size,
  fullPage: boolean,
  wear?: Wear,
): Promise<{ png: Buffer; notFound: number }> {
  const { chromium } = await import('playwright-core').catch(() => {
    throw new Error(NO_BROWSER);
  });
  const browser = await chromium.launch(browserOptions()).catch(() => {
    throw new Error(NO_BROWSER);
  });
  return inBrowser(browser, async () => {
    const context = await browser.newContext({ viewport: size, javaScriptEnabled: false, offline: true });
    await context.route('**/*', (route) => route.abort());
    const page = await context.newPage();
    // Put in the markup: `addStyleTag` never returns in a page with scripts off.
    await page.setContent(wear?.css ? withStyle(html, wear.css) : html, { waitUntil: 'load' });
    await wearLate(page, wear?.shadow, wear?.tokens);
    const found = wear?.find.length ? await page.evaluate(findRects, wear.find) : [];
    return { png: await page.screenshot({ fullPage }), notFound: missing(found) };
  });
}

/** Where the browser for pictures of edited elements looks: a laptop's window, as most of what's edited is built for one. */
const ELEMENT_WINDOW: Size = { width: 1280, height: 800 };

/**
 * A browser kept open for a burst of work and closed once it has been idle, so pictures of a dozen edited elements
 * cost one launch, and a canvas where none are taken has no browser at all.
 */
export function sharedScreenBrowser(idleMs = 5000, launch: () => Promise<ScreenBrowser> = launchScreenBrowser) {
  let open: Promise<ScreenBrowser> | null = null;
  let idle: ReturnType<typeof setTimeout> | undefined;
  const close = () => {
    const was = open;
    open = null;
    was?.then((b) => b.close()).catch(() => {});
  };
  return {
    async use<T>(work: (browser: ScreenBrowser) => Promise<T>): Promise<T> {
      clearTimeout(idle);
      open ??= launch().catch((err: Error) => {
        open = null;
        throw err;
      });
      try {
        return await work(await open);
      } finally {
        idle = setTimeout(close, idleMs);
        idle.unref();
      }
    },
    close,
  };
}

/** A picture of the element at `selector` on the page at `url`, or null when the page has no such element. */
export async function takeElementPicture(
  shared: Pick<ReturnType<typeof sharedScreenBrowser>, 'use'>,
  url: string,
  selector: string,
  as?: AsSeenByOthers,
): Promise<Buffer | null> {
  return shared.use(async (browser) => {
    const { png, found } = await browser.capture(url, ELEMENT_WINDOW, {
      find: [selector],
      ofElement: true,
      ...as,
    });
    return pictureClip(found[0] ?? null) ? png : null;
  });
}
