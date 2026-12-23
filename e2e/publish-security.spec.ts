// What a page framed on a published board can't do to it (fixtures/published/serve.mjs publishes the boards).

import { expect, test } from '@playwright/test';
import {
  boardView,
  boxModel,
  clickAt,
  frameOf,
  inspectIn,
  mapFixtureHosts,
  openBoard,
  openDoc,
  pointIn,
  reachesBoard,
  useTool,
  waitForInspector,
} from './published.ts';

mapFixtureHosts();

test('a draft can’t reach the board, and is published with no script or handler of its own', async ({ page }) => {
  await openBoard(page, 'board');
  const html = await page.evaluate(() => fetch('drafts/home.html').then((r) => r.text()));
  expect(html).not.toContain('__draftScriptRan');
  expect(html).not.toContain('onclick');
  expect(html).toContain('id="buy"');

  const draft = await frameOf(page, 'f_draft');
  await expect.poll(() => draft.evaluate(() => document.readyState)).toBe('complete');
  expect(await reachesBoard(draft)).toBe(false);
  // Used in Look, its button does nothing the draft's author wrote.
  await page.locator('[data-screen-id=f_draft] .shield').click();
  await clickAt(page, await pointIn(page, 'f_draft', '#buy'));
  const flags = await draft.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    return [w.__draftScriptRan, w.__draftClicked];
  });
  expect(flags).toEqual([undefined, undefined]);
});

test('messages forged by a page with no inspector change nothing on the board', async ({ page }) => {
  await openBoard(page, 'board');
  const view = await boardView(page);
  // The forging page, framed from its own site and, through a redirect, from another one: both have sent theirs.
  for (const screen of ['f_forged', 'f_moved']) {
    const frame = await frameOf(page, screen);
    await expect.poll(() => frame.evaluate(() => (window as { __forgedSent?: boolean }).__forgedSent)).toBe(true);
  }
  await page.waitForTimeout(500);
  // Its shortcut didn't change the tool, its `selected` picked nothing, and the board didn't move.
  await expect(page.getByRole('radio', { name: 'Look' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.viewer-element')).toHaveCount(0);
  expect(await boardView(page)).toBe(view);

  // The page its frame was sent to on another site isn't heard at all: it stays a page that can't be inspected.
  await useTool(page, 'Inspect');
  await page.locator('[data-screen-id=f_moved] .shield').click();
  await expect(page.locator('[data-screen-id=f_moved] .device-notice')).toContainText(
    'doesn’t carry the board’s inspector script',
  );
  await expect(page.locator('.viewer-element')).toHaveCount(0);
});

test('a wheel made up in a draft’s frame doesn’t pan the board, with the pointer just beside it', async ({ page }) => {
  await openBoard(page, 'board');
  await useTool(page, 'Inspect');
  await waitForInspector(page, 'f_draft');
  const box = await page.locator('[data-screen-id=f_draft] iframe').boundingBox();
  if (!box) throw new Error('no draft');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height + 15);
  const view = await boardView(page);
  const draft = await frameOf(page, 'f_draft');
  // As a page the draft's link took the frame to could: it has the frame and its origin, not the inspector's ticket.
  await draft.evaluate(() => {
    const wheel = { dx: 0, dy: 100, zoom: false };
    for (let i = 0; i < 3; i++) parent.postMessage({ channel: 'canvas', type: 'wheel', wheel, x: 5, y: 5 }, '*');
  });
  await page.waitForTimeout(400);
  expect(await boardView(page)).toBe(view);
});

test('a live page on the board’s own origin is inspectable but can’t reach the board', async ({ page }) => {
  await openBoard(page, 'same');
  await expect(page.locator('[data-screen-id=f_tagged] iframe')).toHaveAttribute(
    'src',
    'http://pages.example:4440/app/tagged.html',
  );
  await useTool(page, 'Inspect');
  // One page names the board by its origin, the other as `self`: both switch on, sandboxed.
  for (const screen of ['f_tagged', 'f_self']) {
    await waitForInspector(page, screen);
    const frame = await frameOf(page, screen);
    expect(await reachesBoard(frame)).toBe(false);
    expect(await frame.evaluate(() => origin)).toBe('null');
    await inspectIn(page, screen, '#cta', 'button.cta');
    expect(await boxModel(page)).toContain('padding 14 28 14 28');
    await page.keyboard.press('Escape');
    await expect(page.locator('.viewer-element')).toHaveCount(0);
  }
});

test('a document’s raw HTML and javascript: link show as text, and nothing in them runs', async ({ page }) => {
  await openBoard(page, 'board');
  const card = page.locator('[data-doc-id=d_tricks]');
  await expect(card).toContainText('<script>');
  const reader = await openDoc(page, 'd_tricks', 'Tricks that must stay text');
  await expect(reader).toContainText('<script>window.__docScriptRan = true</script>');
  await expect(reader).toContainText('<img src="x" onerror="window.__docImageRan = true">');
  await expect(reader.locator('img, script')).toHaveCount(0);
  await expect(page.locator('a[href^="javascript"]')).toHaveCount(0);
  await expect(reader.getByRole('link', { name: 'A real link' })).toHaveAttribute('href', 'https://example.com/');
  await reader.getByText('A javascript link').click();
  await page.waitForTimeout(200);
  const ran = await page.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    return [w.__docScriptRan, w.__docImageRan, w.__docLinkRan];
  });
  expect(ran).toEqual([undefined, undefined, undefined]);
});
