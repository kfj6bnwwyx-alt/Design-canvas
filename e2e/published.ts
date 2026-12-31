// What the published board's flows share (publish.spec.ts, publish-security.spec.ts). The boards are published from
// fixtures/published by fixtures/published/serve.mjs, which playwright.config.ts starts; read it for what each is.

import os from 'node:os';
import path from 'node:path';
import { expect, type Frame, type Page, test } from './test.ts';

const BOARDS = 'http://pages.example:4440';
/** Another origin than the boards': the live screens' site, and where its moved page sends its frame. */
const SITE_HOSTS = ['site.example', 'www.site.example', 'other.example', 'pages.example'];

/** The names the fixture's boards and site are served under, all on this machine, for this file's browser. */
export function mapFixtureHosts(): void {
  const rules = SITE_HOSTS.map((host) => `MAP ${host} 127.0.0.1`).join(', ');
  test.use({ launchOptions: { args: [`--host-resolver-rules=${rules}`] } });
}

/** Where serve.mjs publishes the boards, one folder each, to look at what was written. */
export const PUBLISHED_FOLDER = path.join(os.tmpdir(), 'canvas-published-e2e', 'out');

export type BoardName = 'board' | 'pictures' | 'private' | 'same' | 'unsent';

/** Opens a published board from its sub-path and waits for its screens. */
export async function openBoard(page: Page, name: BoardName): Promise<void> {
  await page.addInitScript(rememberModes);
  await page.goto(`${BOARDS}/${name}/`);
  await expect(page.locator('[data-screen-id]').first()).toBeVisible();
}

/** The page framed in a screen. */
export async function frameOf(page: Page, screen: string): Promise<Frame> {
  const handle = await page.locator(`[data-screen-id=${screen}] iframe`).elementHandle();
  const frame = await handle?.contentFrame();
  if (!frame) throw new Error(`${screen} has no page`);
  return frame;
}

/**
 * The middle of an element in a screen's page, on the board's page. Playwright doesn't scale a point inside a frame
 * drawn under a CSS transform, so it's worked out here from the frame's box and the page's own width.
 */
export async function pointIn(page: Page, screen: string, selector: string): Promise<{ x: number; y: number }> {
  const box = await page.locator(`[data-screen-id=${screen}] iframe`).boundingBox();
  if (!box) throw new Error(`${screen} isn't on screen`);
  const frame = await frameOf(page, screen);
  const r = await frame.locator(selector).evaluate((el) => {
    const b = el.getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, inner: innerWidth };
  });
  const scale = box.width / r.inner;
  return { x: box.x + r.x * scale, y: box.y + r.y * scale };
}

/** Waits until a screen's inspector has answered: with Inspect in hand, its shield is gone. */
export async function waitForInspector(page: Page, screen: string): Promise<void> {
  await expect(page.locator(`[data-screen-id=${screen}] .shield`)).toHaveCount(0);
}

/**
 * Runs in every page of the board, framed screens included, before their own scripts: keeps the last mode the board
 * told this page's inspector, and how many times it was told to let go of the element picked in it. Its listener comes before the inspector's, in the same dispatch, so a mode seen here
 * has been handled by the inspector by the time anything else can run in that page.
 */
function rememberModes(): void {
  if (window.parent === window) return;
  addEventListener('message', (e) => {
    const seen = window as unknown as { lastMode?: string; letGoCount?: number };
    if (e.data?.type === 'set-mode') seen.lastMode = e.data.mode;
    if (e.data?.type === 'deselect') seen.letGoCount = (seen.letGoCount ?? 0) + 1;
  });
}

/**
 * Waits until the page in a screen has been told the tool's mode, which is a message to another process and comes a
 * moment after the screen's shield goes.
 */
export async function waitForMode(page: Page, screen: string, mode: 'inspect' | 'comment'): Promise<void> {
  const frame = await frameOf(page, screen);
  await expect.poll(() => frame.evaluate(() => (window as unknown as { lastMode?: string }).lastMode)).toBe(mode);
}

/** How many times the page in a screen has been told to let go of what was picked in it. */
export async function letGoCount(page: Page, screen: string): Promise<number> {
  const frame = await frameOf(page, screen);
  return frame.evaluate(() => (window as unknown as { letGoCount?: number }).letGoCount ?? 0);
}

/**
 * Clicks at a point on the board as a person does: the pointer moves there over a few steps. A click that jumps there
 * in one move, into a screen just shown, is sent by the browser to the frame's own element on the board and never into
 * its page (measured, 40 runs of the comment flow: 15 passed with a jump and 40 with the pointer moved in steps,
 * with nothing else waited for).
 */
export async function clickAt(page: Page, at: { x: number; y: number }): Promise<void> {
  await page.mouse.move(at.x - 40, at.y - 20);
  await page.mouse.move(at.x, at.y, { steps: 8 });
  await page.mouse.click(at.x, at.y);
}

/** Clicks an element in a screen's page with Inspect in hand and waits for the panel to name it. */
export async function inspectIn(page: Page, screen: string, selector: string, label: string): Promise<void> {
  await waitForMode(page, screen, 'inspect');
  await clickAt(page, await pointIn(page, screen, selector));
  await expect(page.locator('.ep-label')).toHaveText(label);
}

/** Picks a tool from the bar. */
export const useTool = (page: Page, tool: 'Look' | 'Inspect' | 'Comment') =>
  page.getByRole('radio', { name: tool }).click();

/** The board's pan and zoom, which changes whenever it moves. */
export const boardView = (page: Page) => page.locator('.world').evaluate((el) => (el as HTMLElement).style.transform);

/** The inspected element's box model, as the panel reads it out. */
export const boxModel = (page: Page) => page.locator('.ep-box').getAttribute('aria-label');

/** What `parent.document` gives a framed page: the board's document, or an error. */
export const reachesBoard = (frame: Frame) =>
  frame.evaluate(() => {
    try {
      return !!parent.document.body;
    } catch {
      return false;
    }
  });

/** An element's padding, as its own page computes it, in the panel's terms. */
export const paddingOf = (frame: Frame, selector: string) =>
  frame.locator(selector).evaluate((el) => {
    const s = getComputedStyle(el);
    return [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map((v) => v.replace(/px$/, '')).join(' ');
  });

/** Opens a document's card in Look and waits for it over the board. */
export async function openDoc(page: Page, card: string, title: string) {
  await page.locator(`[data-doc-id=${card}]`).click();
  const reader = page.getByRole('dialog', { name: title });
  await expect(reader).toBeVisible();
  return reader;
}
