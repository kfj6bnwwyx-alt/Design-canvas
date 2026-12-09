// What the published board's flows share (publish.spec.ts, publish-security.spec.ts). The boards are published from
// fixtures/published by fixtures/published/serve.mjs, which playwright.config.ts starts; read it for what each is.

import os from 'node:os';
import path from 'node:path';
import { expect, type Frame, type Page, test } from '@playwright/test';

const BOARDS = 'http://pages.example:4440';
/** Another origin than the boards': the live screens' site, and where its moved page sends its frame. */
const SITE_HOSTS = ['site.example', 'other.example', 'pages.example'];

/** The names the fixture's boards and site are served under, all on this machine, for this file's browser. */
export function mapFixtureHosts(): void {
  const rules = SITE_HOSTS.map((host) => `MAP ${host} 127.0.0.1`).join(', ');
  test.use({ launchOptions: { args: [`--host-resolver-rules=${rules}`] } });
}

/** Where serve.mjs publishes the boards, one folder each, to look at what was written. */
export const PUBLISHED_FOLDER = path.join(os.tmpdir(), 'canvas-published-e2e', 'out');

export type BoardName = 'board' | 'pictures' | 'same';

/** Opens a published board from its sub-path and waits for its screens. */
export async function openBoard(page: Page, name: BoardName): Promise<void> {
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
 * Clicks an element in a screen's page with Inspect in hand and waits for the panel to name it. The shield goes as
 * soon as the tool changes, a moment before the page's inspector has heard the new mode, so a click that lands in
 * that moment is the page's own: it's tried again.
 */
export async function inspectIn(page: Page, screen: string, selector: string, label: string): Promise<void> {
  await expect(async () => {
    const at = await pointIn(page, screen, selector);
    await page.mouse.click(at.x, at.y);
    await expect(page.locator('.ep-label')).toHaveText(label, { timeout: 1000 });
  }).toPass();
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
