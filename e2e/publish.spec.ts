// A board published by the real `canvas publish` (fixtures/published/serve.mjs), read in the browser as someone with
// only its address would: no canvas running. The security side is in publish-security.spec.ts.

import { expect, test } from '@playwright/test';
import { readIssueComment } from '../src/shared/issueComment.ts';
import {
  boardView,
  boxModel,
  frameOf,
  inspectIn,
  mapFixtureHosts,
  openBoard,
  paddingOf,
  pointIn,
  useTool,
  waitForInspector,
} from './published.ts';

mapFixtureHosts();

test('opens from its sub-path fitted, with every kind of screen, the notes and lines, and the comments', async ({
  page,
}) => {
  await openBoard(page, 'board');
  const stage = await page.locator('.stage').boundingBox();
  for (const device of await page.locator('.device').all()) {
    const box = await device.boundingBox();
    expect(box && stage && box.x >= stage.x && box.x + box.width <= stage.x + stage.width).toBe(true);
  }
  await expect(page.locator('[data-screen-id=f_draft] iframe')).toHaveAttribute('src', 'drafts/home.html');
  await expect(page.locator('[data-screen-id=f_tagged] iframe')).toHaveAttribute(
    'src',
    'http://site.example:4441/tagged.html',
  );
  await expect(page.locator('[data-screen-id=f_draft] .device-draft')).toHaveText('Draft');
  // A variant shows its page without its edits, and says so.
  const note = page.locator('[data-screen-id=f_variant] .device-note');
  await expect(note).toContainText('Unedited');
  await expect(note).toHaveAttribute('title', /without this variant’s edits/);
  await expect(page.locator('.note.is-read-only')).toContainText('Published from the e2e fixture');
  await expect(page.locator('.connectors .connector-line')).toHaveCount(1);
  await expect(page.locator('.viewer-comments .viewer-thread')).toHaveCount(3);
  await expect(page.locator('.viewer-comments')).toContainText('Bigger button');

  // A board published with --target shows the site's pages as pictures.
  await openBoard(page, 'pictures');
  await expect(page.locator('[data-screen-id=f_tagged] .device-picture img')).toBeVisible();
  await expect(page.locator('[data-screen-id=f_moved] .device-none')).toContainText('No picture could be taken');
});

test('pans and zooms', async ({ page }) => {
  await openBoard(page, 'board');
  const fitted = await boardView(page);
  const stage = await page.locator('.stage').boundingBox();
  if (!stage) throw new Error('no stage');
  // Over the board itself, below the screens.
  await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height - 20);
  await page.mouse.wheel(0, 200);
  await expect.poll(() => boardView(page)).not.toBe(fitted);
  const panned = await boardView(page);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(() => boardView(page)).not.toBe(panned);
  await page.keyboard.press('1');
  await expect.poll(() => boardView(page)).toBe(fitted);
});

test('Look opens a draft to use, and Escape leaves it', async ({ page }) => {
  await openBoard(page, 'board');
  const draft = page.locator('[data-screen-id=f_draft]');
  await draft.locator('.shield').click();
  await expect(draft).toHaveClass(/is-open/);
  await expect(draft.locator('.shield')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(draft).not.toHaveClass(/is-open/);
  await expect(draft.locator('.shield')).toHaveCount(1);
});

test('inspects a button in a draft, with its real padding, and walks to its parent and child', async ({ page }) => {
  await openBoard(page, 'board');
  await useTool(page, 'Inspect');
  await waitForInspector(page, 'f_draft');
  await inspectIn(page, 'f_draft', '#buy', 'button.buy');
  const padding = await paddingOf(await frameOf(page, 'f_draft'), '#buy');
  expect(padding).toBe('12 20 12 20');
  expect(await boxModel(page)).toContain(`padding ${padding}`);

  await page.getByRole('button', { name: 'Parent' }).click();
  await expect(page.locator('.ep-label')).toHaveText('main.hero');
  await page.getByRole('button', { name: 'First child' }).click();
  await expect(page.locator('.ep-label')).toHaveText('h1.headline');
  // The board has the keys back after a pick in a page: its own key changes the tool.
  await page.keyboard.press('i');
  await expect(page.getByRole('radio', { name: 'Look' })).toHaveAttribute('aria-checked', 'true');
});

test('inspects the tagged live page, and the untagged one says why it can’t be', async ({ page }) => {
  await openBoard(page, 'board');
  await useTool(page, 'Inspect');
  await waitForInspector(page, 'f_tagged');
  await inspectIn(page, 'f_tagged', '#cta', 'button.cta');
  expect(await boxModel(page)).toContain(`padding ${await paddingOf(await frameOf(page, 'f_tagged'), '#cta')}`);

  await page.locator('[data-screen-id=f_untagged] .shield').click();
  await expect(page.locator('[data-screen-id=f_untagged] .device-notice')).toContainText(
    'doesn’t carry the board’s inspector script',
  );
});

test('inspects an element in a picture, with the padding the page’s CSS gave it', async ({ page }) => {
  await openBoard(page, 'pictures');
  await useTool(page, 'Inspect');
  // Where the button was on the page, from the picture's own file of elements, on the screen as it's drawn.
  const map = await page.evaluate(() => fetch('shots/f_tagged.json').then((r) => r.json()));
  const cta = map.elements.find((e: { selector: string }) => e.selector === '#cta');
  const shield = await page.locator('[data-screen-id=f_tagged] .shield').boundingBox();
  if (!shield || !cta) throw new Error('no picture or no button in it');
  const scale = shield.width / 390;
  await page.mouse.click(
    shield.x + (cta.rect.x + cta.rect.width / 2) * scale,
    shield.y + (cta.rect.y + cta.rect.height / 2) * scale,
  );
  await expect(page.locator('.ep-label')).toHaveText('button.cta');
  // The fixture's CSS: padding 14px 28px.
  expect(await boxModel(page)).toContain('padding 14 28 14 28');
  await expect(page.locator('.ep-saved')).toBeVisible();
});

test('an element thread’s pin sits on its element', async ({ page }) => {
  await openBoard(page, 'board');
  const pin = page.locator('.comment-pin[data-thread=t_button]');
  await expect(pin).toBeVisible();
  const stage = await page.locator('.stage').boundingBox();
  const spot = await pin.evaluate((el) => ({
    x: Number.parseFloat((el as HTMLElement).style.left),
    y: Number.parseFloat((el as HTMLElement).style.top),
  }));
  const button = await pointIn(page, 'f_draft', '#buy');
  if (!stage) throw new Error('no stage');
  expect(Math.abs(stage.x + spot.x - button.x)).toBeLessThan(3);
  expect(Math.abs(stage.y + spot.y - button.y)).toBeLessThan(3);
});

test('a comment on a draft’s element links to a GitHub issue that reads back to that element', async ({ page }) => {
  await openBoard(page, 'board');
  await useTool(page, 'Comment');
  await waitForInspector(page, 'f_draft');
  const at = await pointIn(page, 'f_draft', '#buy');
  await page.mouse.click(at.x, at.y);
  const link = page.getByRole('link', { name: 'Comment on GitHub' });
  await expect(link).toBeVisible();
  const href = (await link.getAttribute('href')) ?? '';
  expect(href.startsWith('https://github.com/someone/project/issues/new?')).toBe(true);
  const body = new URL(href).searchParams.get('body') ?? '';
  expect(body).toContain('Board: http://pages.example:4440/board/');
  expect(readIssueComment(body)?.anchor).toMatchObject({
    kind: 'element',
    page: '/__canvas-draft/home',
    selector: '#buy',
    text: 'Buy now',
  });
});

test('a screen is told its mode again when the pointer leaves it, so its hover box goes', async ({ page }) => {
  await openBoard(page, 'board');
  await useTool(page, 'Inspect');
  await waitForInspector(page, 'f_draft');
  const draft = await frameOf(page, 'f_draft');
  await draft.evaluate(() => {
    const heard: string[] = [];
    (window as unknown as { heard: string[] }).heard = heard;
    addEventListener('message', (e) => heard.push(e.data?.type));
  });
  const heard = () => draft.evaluate(() => (window as unknown as { heard: string[] }).heard.join(' '));
  // What changing the tool sent may still be on its way: what's heard counts from here.
  await page.waitForTimeout(300);
  await draft.evaluate(() => {
    (window as unknown as { heard: string[] }).heard.length = 0;
  });
  const at = await pointIn(page, 'f_draft', '#buy');
  await page.mouse.move(at.x - 10, at.y, { steps: 3 });
  await page.mouse.move(at.x, at.y, { steps: 3 });
  await page.waitForTimeout(200);
  expect(await heard()).toBe('');

  // Out onto the board, below the screens: once, however long the pointer moves about there.
  const stage = await page.locator('.stage').boundingBox();
  if (!stage) throw new Error('no stage');
  await page.mouse.move(at.x, stage.y + stage.height - 20, { steps: 8 });
  await page.mouse.move(at.x + 40, stage.y + stage.height - 20, { steps: 4 });
  await expect.poll(heard).toBe('set-mode');
});
