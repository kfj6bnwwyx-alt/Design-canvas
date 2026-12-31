// A board published by the real `canvas publish` (fixtures/published/serve.mjs), read in the browser as someone with
// only its address would: no canvas running. The security side is in publish-security.spec.ts.

import fs from 'node:fs/promises';
import path from 'node:path';
import type { Board } from '../src/model/board.ts';
import { INVITATION, readIssueComment } from '../src/shared/issueComment.ts';
import { spendClock } from './helpers.ts';
import {
  boardView,
  boxModel,
  clickAt,
  frameOf,
  inspectIn,
  letGoCount,
  mapFixtureHosts,
  openBoard,
  openDoc,
  PUBLISHED_FOLDER,
  paddingOf,
  pointIn,
  useTool,
  waitForInspector,
  waitForMode,
} from './published.ts';
import { expect, type Page, test } from './test.ts';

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
  // A heading is drawn as type, at least its floor on screen, and read only.
  const published = page.locator('.heading').first();
  await expect(published.locator('.heading-text')).toHaveText('Published headings');
  await expect(published.locator('.heading-sub')).toHaveText('From the e2e fixture');
  expect((await published.locator('.heading-text').boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(20);
  await expect(page.locator('.connectors .connector-line')).toHaveCount(3);
  await expect(page.locator('.viewer-comments .viewer-thread')).toHaveCount(5);
  await expect(page.locator('.viewer-comments')).toContainText('Bigger button');

  // A board published with --target shows the site's pages as pictures.
  await openBoard(page, 'pictures');
  await expect(page.locator('[data-screen-id=f_tagged] .device-picture img')).toBeVisible();
  await expect(page.locator('[data-screen-id=f_moved] .device-none')).toContainText('No picture could be taken');
});

test('a screen is drawn as tall as its page measured on the canvas, and one whose page moved on at its device’s height', async ({
  page,
}) => {
  await openBoard(page, 'board');
  const tall = async (screen: string) => {
    const box = await page.locator(`[data-screen-id=${screen}] iframe`).boundingBox();
    if (!box) throw new Error(`${screen} isn't on screen`);
    return box.height / box.width;
  };
  // fixtures/published/canvas/fits.json: the tagged page measured 1000 px; the untagged one's was of another page.
  const device = await tall('f_untagged');
  expect(await tall('f_tagged')).toBeCloseTo((device * 1000) / 844, 1);
  const saved = JSON.parse(await fs.readFile(path.join(PUBLISHED_FOLDER, 'board', 'board.json'), 'utf8'));
  expect(saved.board.frames.find((f: { id: string }) => f.id === 'f_tagged').height).toBe(1000);
  expect(saved.board.frames.find((f: { id: string }) => f.id === 'f_untagged').height).toBeUndefined();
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

/** A spot on the board below its screens, further from the draft than the board guesses across. */
async function farFromDraft(page: Page) {
  const stage = await page.locator('.stage').boundingBox();
  const draft = await page.locator('[data-screen-id=f_draft] iframe').boundingBox();
  if (!stage || !draft) throw new Error('no board');
  const spot = { x: stage.x + stage.width / 2, y: stage.y + stage.height - 10 };
  expect(spot.y - (draft.y + draft.height)).toBeGreaterThan(60);
  return { spot, middle: { x: draft.x + draft.width / 2, y: draft.y + draft.height / 2 } };
}

test('a wheel right after the pointer jumps into a draft pans the board, and the next ones too', async ({ page }) => {
  await openBoard(page, 'board');
  await useTool(page, 'Inspect');
  await waitForInspector(page, 'f_draft');
  await waitForMode(page, 'f_draft', 'inspect');
  const { spot, middle } = await farFromDraft(page);
  await page.mouse.move(spot.x, spot.y);
  // In one move, so the board hears the pointer nowhere near the draft.
  await page.mouse.move(middle.x, middle.y);
  for (let i = 0; i < 3; i++) {
    const before = await boardView(page);
    await page.mouse.wheel(0, 15);
    await expect.poll(() => boardView(page)).not.toBe(before);
  }
});

test('one finger pans the board and two pinch it, about their midpoint', async ({ page }) => {
  await openBoard(page, 'board');
  const fitted = await boardView(page);
  const stage = await page.locator('.stage').boundingBox();
  if (!stage) throw new Error('no stage');
  const y = stage.y + stage.height - 20;
  const x = stage.x + stage.width / 2;
  // Touch events as the browser makes them, on the board below the screens.
  const touch = (type: string, id: number, at: { x: number; y: number }) =>
    page.locator('.stage').evaluate(
      (el, a) => {
        el.dispatchEvent(
          new PointerEvent(a.type, {
            bubbles: true,
            pointerId: a.id,
            pointerType: 'touch',
            isPrimary: a.id === 1,
            button: 0,
            clientX: a.x,
            clientY: a.y,
          }),
        );
      },
      { type, id, ...at },
    );
  await touch('pointerdown', 1, { x, y });
  await touch('pointermove', 1, { x: x + 40, y });
  await touch('pointerup', 1, { x: x + 40, y });
  await expect.poll(() => boardView(page)).not.toBe(fitted);
  const panned = await boardView(page);
  const scale = async () => Number(/scale\(([\d.]+)\)/.exec(await boardView(page))?.[1]);
  const before = await scale();
  await touch('pointerdown', 1, { x: x - 50, y });
  await touch('pointerdown', 2, { x: x + 50, y });
  await touch('pointermove', 2, { x: x + 150, y });
  await touch('pointerup', 2, { x: x + 150, y });
  await touch('pointerup', 1, { x: x - 50, y });
  await expect.poll(scale).toBeCloseTo(before * 2, 1);
  expect(await boardView(page)).not.toBe(panned);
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

test('a live page whose site redirects to its www variant is framed there, and inspected', async ({ page }) => {
  await openBoard(page, 'board');
  // site.example sends /apex.html to www.site.example: the published screen carries the address it ends at, so the
  // board hears it from that origin. (The Moved screen's redirect leaves for another site, and keeps its first address.)
  await expect(page.locator('[data-screen-id=f_apex] iframe')).toHaveAttribute(
    'src',
    'http://www.site.example:4441/apex.html',
  );
  await expect(page.locator('[data-screen-id=f_moved] iframe')).toHaveAttribute(
    'src',
    'http://site.example:4441/moved.html',
  );
  await useTool(page, 'Inspect');
  await waitForInspector(page, 'f_apex');
  await inspectIn(page, 'f_apex', '#cta', 'button.cta');
  expect(await boxModel(page)).toContain(`padding ${await paddingOf(await frameOf(page, 'f_apex'), '#cta')}`);
});

test('an element picked in a second screen has the first let go of its own, and the panel is on the second', async ({
  page,
}) => {
  await openBoard(page, 'board');
  await useTool(page, 'Inspect');
  await waitForInspector(page, 'f_draft');
  await waitForInspector(page, 'f_tagged');
  // Choosing the tool told every screen to let go once; count from there.
  const start = { f_draft: await letGoCount(page, 'f_draft'), f_tagged: await letGoCount(page, 'f_tagged') };
  const since = async (screen: 'f_draft' | 'f_tagged') => (await letGoCount(page, screen)) - start[screen];
  await inspectIn(page, 'f_draft', '#buy', 'button.buy');
  expect(await since('f_draft')).toBe(0);
  // Straight on to the other screen: the first is told to let go once, and the other is not.
  await inspectIn(page, 'f_tagged', '#cta', 'button.cta');
  await expect.poll(() => since('f_draft')).toBe(1);
  expect(await since('f_tagged')).toBe(0);
  // Back again, the same way round.
  await inspectIn(page, 'f_draft', '#buy', 'button.buy');
  await expect.poll(() => since('f_tagged')).toBe(1);
  expect(await since('f_draft')).toBe(1);
});

test('a draft’s srcset and <source> pictures are copied with it', async ({ page }) => {
  await openBoard(page, 'pictures');
  const draft = await frameOf(page, 'f_draft');
  const natural = (selector: string) =>
    draft
      .locator(selector)
      .evaluate((img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth);
  // Every candidate was copied, so the browser has one to show at this screen's density, and the source's is shown.
  await expect.poll(() => natural('.app-sizes')).toBeGreaterThan(0);
  await expect.poll(() => natural('.app-source')).toBe(12);
  const srcset = await draft.locator('.app-sizes').getAttribute('srcset');
  expect(srcset).toMatch(/^\.\.\/app\/[0-9a-f]{16}\.png 1x, \.\.\/app\/[0-9a-f]{16}\.png 2x$/);
});

test('a draft’s video poster, image button and SVG image are copied with it', async ({ page }) => {
  await openBoard(page, 'pictures');
  const draft = await frameOf(page, 'f_draft');
  const named = [
    ['.app-poster', 'poster'],
    ['.app-button', 'src'],
    ['.app-svg', 'href'],
  ];
  for (const [selector, attr] of named) {
    const address = await draft.locator(selector).getAttribute(attr);
    expect(address, selector).toMatch(/^\.\.\/app\/[0-9a-f]{16}\.png$/);
    const url = new URL(address ?? '', draft.url()).href;
    const type = await page.evaluate((u) => fetch(u).then((r) => r.headers.get('content-type')), url);
    expect(type, selector).toBe('image/png');
  }
});

test('a draft that links the app’s stylesheet and logo is styled with --target, and plain without it', async ({
  page,
}) => {
  // With --target the files were copied from the app, and the draft points at them.
  await openBoard(page, 'pictures');
  const styled = await frameOf(page, 'f_draft');
  await expect(styled.locator('.app-banner')).toHaveCSS('background-color', 'rgb(1, 2, 3)');
  await expect(styled.locator('.app-banner')).toHaveCSS('padding', '7px 11px');
  await expect
    .poll(() => styled.locator('.app-logo').evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBe(4);
  // The stylesheet's own background image came from a copy too, one level down.
  const background = await styled
    .locator('.app-banner')
    .evaluate((el) => getComputedStyle(el, '::before').backgroundImage);
  const copy = /url\("([^"]+)"\)/.exec(background)?.[1] ?? '';
  expect(copy).toMatch(/\/pictures\/app\/[0-9a-f]{16}\.png$/);
  // What it imports, and what that imports, came too; the import back to the first ends there.
  await expect(styled.locator('.app-banner')).toHaveCSS('letter-spacing', '3px');
  await expect(styled.locator('.app-banner')).toHaveCSS('text-indent', '9px');
  // An SVG a draft shows is inside the draft, as a picture, and is no file of the board's.
  await expect
    .poll(() => styled.locator('.app-badge').evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBe(6);
  expect(await styled.locator('.app-badge').getAttribute('src')).toMatch(/^data:image\/svg\+xml;base64,/);
  // The draft is sandboxed, so it's the board's own page that asks for it.
  expect(await page.evaluate(async (url) => (await fetch(url)).status, copy)).toBe(200);

  const folder = path.join(PUBLISHED_FOLDER, 'pictures');
  const copies = await fs.readdir(path.join(folder, 'app'));
  expect(copies.map((f) => path.extname(f)).sort()).toEqual(['.css', '.css', '.css', '.png', '.png', '.png']);
  const draft = await fs.readFile(path.join(folder, 'drafts/home.html'), 'utf8');
  expect(draft).not.toContain('/app.css');
  expect(draft).toMatch(/href="\.\.\/app\/[0-9a-f]{16}\.css"/);
  expect(draft).not.toContain('__draftScriptRan');

  // With no --target there was no app to copy from: the draft is as it was written, and shows without its stylesheet.
  await expect(fs.stat(path.join(PUBLISHED_FOLDER, 'board', 'app'))).rejects.toThrow();
  await openBoard(page, 'board');
  const plain = await frameOf(page, 'f_draft');
  await expect(plain.locator('.headline')).toBeVisible();
  await expect(plain.locator('.app-banner')).not.toHaveCSS('background-color', 'rgb(1, 2, 3)');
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

test('a tagged live page that is still loading says so, not that it has no inspector', async ({ page }) => {
  // The page's own response is slow, so its frame hasn't loaded and its inspector can't have said hello.
  await page.route('**/tagged.html', async (route) => {
    await new Promise((done) => setTimeout(done, 3000));
    await route.continue();
  });
  await page.addInitScript(() => localStorage.clear());
  await page.goto('http://pages.example:4440/board/');
  await expect(page.locator('[data-screen-id=f_tagged]')).toBeVisible();
  await useTool(page, 'Inspect');
  await page.locator('[data-screen-id=f_tagged] .shield').click();
  const notice = page.locator('[data-screen-id=f_tagged] .device-notice');
  await expect(notice).toContainText('still loading');
  await expect(notice).not.toContainText('inspector script');
  // Once the page is here it has its inspector: the shield goes, and so does the notice.
  await waitForInspector(page, 'f_tagged');
  await expect(notice).toHaveCount(0);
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

/** Where an element of a picture's map is on the screen as it's drawn, by its selector. */
async function pointInPicture(page: Page, screen: string, selector: string, at = { x: 0.5, y: 0.5 }) {
  const map = await page.evaluate((id) => fetch(`shots/${id}.json`).then((r) => r.json()), screen);
  const found = map.elements.find((e: { selector: string }) => e.selector === selector);
  const shield = await page.locator(`[data-screen-id=${screen}] .shield`).boundingBox();
  if (!shield || !found) throw new Error(`no picture or no ${selector} in it`);
  const scale = shield.width / 390;
  return {
    x: shield.x + (found.rect.x + found.rect.width * at.x) * scale,
    y: shield.y + (found.rect.y + found.rect.height * at.y) * scale,
  };
}

test('a picture’s panel names the token and the class behind a value, beside it', async ({ page }) => {
  await openBoard(page, 'pictures');
  await useTool(page, 'Inspect');
  const at = await pointInPicture(page, 'f_tagged', '#cta');
  await page.mouse.click(at.x, at.y);
  await expect(page.locator('.ep-label')).toHaveText('button.cta');
  // `.cta { background: var(--brand); font-size: 18px }` in the fixture's own CSS.
  const fill = page.locator('.ep-row', { hasText: 'Fill' }).first();
  await expect(fill).toContainText('#276749');
  await expect(fill.locator('.ep-from')).toHaveText('--brand · .cta');
  await expect(page.locator('.ep-row', { hasText: 'Size' }).first().locator('.ep-from')).toHaveText('.cta');
});

test('a picture’s box figure names the class behind its padding and margin', async ({ page }) => {
  await openBoard(page, 'pictures');
  await useTool(page, 'Inspect');
  const at = await pointInPicture(page, 'f_cascade', '#boxed');
  await page.mouse.click(at.x, at.y);
  await expect(page.locator('.ep-label')).toHaveText('div.box');
  // `.p-4 { padding: 16px }` and `.mx-2 { margin-left: 8px; margin-right: 8px }` in the fixture.
  const from = page.locator('.ep-box-from');
  await expect(from.locator('.ep-row', { hasText: 'Padding' }).locator('.ep-from')).toHaveText('.p-4');
  await expect(from.locator('.ep-row', { hasText: 'Margin' }).locator('.ep-from')).toHaveText('right and left .mx-2');
  await expect(page.locator('.ep-padding > .ep-side.is-top')).toHaveAttribute('title', 'padding-top: 16 · .p-4');
});

test('a picture’s panel names what set the size and a shape’s fill and stroke', async ({ page }) => {
  await openBoard(page, 'pictures');
  await useTool(page, 'Inspect');
  const pick = async (selector: string) => {
    const at = await pointInPicture(page, 'f_cascade', selector);
    await page.mouse.click(at.x, at.y);
  };
  // `.sized { width: var(--card-w) }` and `.h-10 { height: 40px }` in the fixture.
  await pick('#sized');
  await expect(page.locator('.ep-label')).toHaveText('div.sized');
  const size = page.locator('.ep-box-from .ep-row', { hasText: 'Size' });
  await expect(size.locator('.ep-from')).toHaveText('width --card-w · .sized, height .h-10');
  // `.painted { fill: var(--spot); stroke: var(--spot) }` on a circle.
  await pick('#spot');
  await expect(page.locator('.ep-label')).toHaveText('circle.painted');
  const from = (label: string) => page.locator('.ep-row', { hasText: label }).first().locator('.ep-from');
  await expect(from('Fill')).toHaveText('--spot · .painted');
  await expect(from('Stroke')).toHaveText('--spot · .painted');
});

test('a picture’s panel names the class the cascade takes, `!important` and layers weighed', async ({ page }) => {
  await openBoard(page, 'pictures');
  await useTool(page, 'Inspect');
  const pick = async (selector: string) => {
    const at = await pointInPicture(page, 'f_cascade', selector);
    await page.mouse.click(at.x, at.y);
  };
  const from = (label: string) => page.locator('.ep-row', { hasText: label }).first().locator('.ep-from');
  // An unlayered `.plain` over the heavier `.holder .lay` in a layer.
  await pick('#unlayered');
  await expect(page.locator('.ep-row', { hasText: 'Colour' })).toContainText('#006400');
  await expect(from('Colour')).toHaveText('.plain');
  // `.imp { font-size: 20px !important }` over the heavier `.holder .big`.
  await pick('#important');
  await expect(page.locator('.ep-row', { hasText: 'Size' }).first()).toContainText('20px');
  await expect(from('Size')).toHaveText('.imp');
  // Of two `!important` rules, the one in the earlier layer, `low`.
  await pick('#reversed');
  await expect(page.locator('.ep-row', { hasText: 'Opacity' })).toContainText('50%');
  await expect(from('Opacity')).toHaveText('.lo');
});

test('a picture’s icon is inspected by its shapes, and a click between them gives the svg', async ({ page }) => {
  await openBoard(page, 'pictures');
  await useTool(page, 'Inspect');
  const dot = await pointInPicture(page, 'f_tagged', '#dot');
  await page.mouse.click(dot.x, dot.y);
  await expect(page.locator('.ep-label')).toHaveText('circle');
  await expect(page.locator('.ep-row', { hasText: 'Fill' }).first()).toContainText('#c53030');
  await expect(page.locator('.ep-row', { hasText: 'Stroke' })).toContainText('#222222');
  // Near the corner of the icon's box, outside the circle's: the svg. The picture is drawn at about a quarter of its
  // size, so a screen px is four of the picture's, and a point nearer its edge than that can round out of it.
  const corner = await pointInPicture(page, 'f_tagged', '#icon', { x: 0.1, y: 0.1 });
  await page.mouse.click(corner.x, corner.y);
  await expect(page.locator('.ep-label')).toHaveText('svg');
});

test('a picture of a page with more elements than the map holds still has its icon’s shapes', async ({ page }) => {
  await openBoard(page, 'pictures');
  const map = await page.evaluate(() => fetch('shots/f_many.json').then((r) => r.json()));
  // 5,100 elements of the page's own and the svg's circle: more than the map has room for, and it says how many
  // were left out. The circle is in it.
  expect(map.elements.length).toBeGreaterThan(2000);
  expect(map.omitted).toBeGreaterThan(0);
  await useTool(page, 'Inspect');
  const dot = await pointInPicture(page, 'f_many', '#many-dot');
  await page.mouse.click(dot.x, dot.y);
  await expect(page.locator('.ep-label')).toHaveText('circle');
  await expect(page.locator('.ep-row', { hasText: 'Fill' }).first()).toContainText('#2b6cb0');
  // The panel says the picture hasn't everything.
  await expect(page.locator('.ep-saved')).toContainText('Some small elements on this page weren’t recorded');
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
  await waitForMode(page, 'f_draft', 'comment');
  await clickAt(page, await pointIn(page, 'f_draft', '#buy'));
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

test('a document shows on the board rendered, opens whole over it, and Escape closes it', async ({ page }) => {
  await openBoard(page, 'board');
  const card = page.locator('[data-doc-id=d_brief]');
  await expect(card.locator('.doc-card-title')).toHaveText('The fixture brief');
  await expect(card.locator('.doc-card-preview h2').first()).toHaveText('What it covers');
  await expect(card.locator('.doc-card-preview strong')).toHaveText('document');
  await expect(card).toHaveAccessibleName('Open the document The fixture brief');

  const reader = await openDoc(page, 'd_brief', 'The fixture brief');
  await expect(reader).toContainText('This line is near the end');
  await expect(reader.locator('td').first()).toHaveText('Tagged');
  await expect(page.locator('.doc-reader-page')).toBeFocused();
  // The board's keys and the wheel leave the board alone behind it.
  const view = await boardView(page);
  await page.keyboard.press('c');
  await page.keyboard.press('1');
  const box = await reader.boundingBox();
  if (!box) throw new Error('no reader');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 400);
  await expect(page.getByRole('radio', { name: 'Look' })).toHaveAttribute('aria-checked', 'true');
  expect(await boardView(page)).toBe(view);
  await expect.poll(() => page.locator('.doc-reader-page').evaluate((el) => el.scrollTop)).toBeGreaterThan(0);

  await page.keyboard.press('Escape');
  await expect(reader).toHaveCount(0);
  await expect(card).toBeFocused();
  // From the keyboard too, and closed with its button.
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Close the document' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a long document shows formatted to its end on a page too slow to read it in time', async ({ page }) => {
  // The brief, made long as the board is fetched. The board is under a sub-path, which its worker is loaded from.
  await page.route('**/board/board.json', async (route) => {
    const board = JSON.parse(await fs.readFile(path.join(PUBLISHED_FOLDER, 'board/board.json'), 'utf8'));
    const sections = Array.from(
      { length: 400 },
      (_, i) => `## Part ${i}\n\n- **Item** ${i} with \`code\` &copy; and _more_`,
    );
    for (const doc of Object.values(board.docs) as { title: string; text: string }[])
      if (doc.title === 'The fixture brief')
        doc.text = `---\ntitle: ${doc.title}\n---\n\n${sections.join('\n\n')}\n\n## The end\n\nDone **here**.`;
    await route.fulfill({ json: board });
  });
  await openBoard(page, 'board');
  await expect(page.locator('[data-doc-id=d_brief] .doc-card-title')).toHaveText('The fixture brief');
  await spendClock(page);
  const worker = page.waitForEvent('worker');
  const reader = await openDoc(page, 'd_brief', 'The fixture brief');
  expect((await worker).url()).toContain('/board/assets/');
  await expect(reader.getByRole('heading', { name: 'The end' })).toHaveCount(1);
  await expect(reader.locator('li').last()).toHaveText('Item 399 with code © and more');
  await expect(reader).not.toContainText('without formatting');
});

test('a document’s image of the project’s own is copied beside the board and drawn; an SVG and a missing file show their alt text', async ({
  page,
}) => {
  await openBoard(page, 'board');
  const reader = await openDoc(page, 'd_brief', 'The fixture brief');
  const shot = reader.locator('img[alt="A red square"]');
  await expect(shot).toHaveAttribute('src', /^images\/[0-9a-f]{16}\.png$/);
  await expect.poll(() => shot.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBe(4);
  await expect(reader.locator('.md-picture-alt')).toHaveText(['Blue art', 'A missing shot']);
  await expect(reader.locator('img')).toHaveCount(1);

  // Only the image a document shows and may be published was copied: the SVG would run a script opened by its address.
  const board = JSON.parse(await fs.readFile(path.join(PUBLISHED_FOLDER, 'board', 'board.json'), 'utf8'));
  expect(Object.keys(board.images)).toEqual(['.canvas/docs/red.png']);
  const files = await fs.readdir(path.join(PUBLISHED_FOLDER, 'board', 'images'));
  expect(files).toEqual([path.basename(board.images['.canvas/docs/red.png'])]);
});

test('a document with no card on the board is in no published file', async () => {
  const files = await fs.readdir(PUBLISHED_FOLDER, { recursive: true });
  let briefs = 0;
  for (const file of files) {
    const body = await fs.readFile(path.join(PUBLISHED_FOLDER, file)).catch(() => null);
    if (!body) continue;
    expect(body.includes('uncarded-fixture-sentence'), file).toBe(false);
    if (body.includes('The fixture brief')) briefs++;
  }
  // Each board's board.json carries the carded one.
  expect(briefs).toBe(4);
});

test('the outline lists the board, flies to an item beside it, and opens a document', async ({ page }) => {
  await openBoard(page, 'board');
  const toggle = page.getByRole('button', { name: 'Outline', exact: true });
  await expect(page.locator('.outline')).toHaveCount(0);
  await toggle.click();

  const outline = page.getByRole('region', { name: 'Outline' });
  const options = outline.getByRole('option');
  // The heading above the first row, eleven screens, the note and the two documents; the first row is read left to
  // right, then the ones below.
  await expect(options).toHaveCount(15);
  await expect(options.first()).toHaveAccessibleName(/^Heading, Published headings/);
  await expect(options.nth(1)).toHaveAccessibleName(/^Draft, Home draft/);
  await expect(options.nth(8)).toHaveAccessibleName(/^Note, Published from the e2e fixture/);
  await expect(options.nth(10)).toHaveAccessibleName(/^Document, The fixture brief/);

  // Typing in the filter is typing: the board's keys (1 fits it, c comments) leave the board alone.
  const view = await boardView(page);
  await page.keyboard.type('c1');
  expect(await boardView(page)).toBe(view);
  await expect(page.getByRole('radio', { name: 'Comment' })).toHaveAttribute('aria-checked', 'false');
  await page.keyboard.press('ControlOrMeta+a');

  await page.keyboard.type('roomy');
  await expect(options).toHaveCount(1);
  await options.click();
  await expect(options).toHaveAttribute('aria-selected', 'true');
  await expect
    .poll(async () => {
      const stage = await page.locator('.stage').boundingBox();
      const panel = await outline.boundingBox();
      const box = await page.locator('[data-screen-id=f_variant]').boundingBox();
      if (!stage || !panel || !box) return false;
      return box.x >= panel.x + panel.width - 2 && box.x + box.width <= stage.x + stage.width + 2;
    })
    .toBe(true);

  // A document is opened as well as flown to; Escape closes it first and the outline after.
  await page.getByRole('searchbox', { name: 'Filter the board' }).fill('brief');
  await options.click();
  await expect(page.getByRole('dialog', { name: 'The fixture brief' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // Focus goes back to the outline's list, where the document was opened, and not to its card on the board.
  await expect(page.getByRole('listbox')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.outline')).toHaveCount(0);
  await expect(toggle).toBeFocused();
});

test('a published board’s outline has no tabs', async ({ page }) => {
  await openBoard(page, 'board');
  await page.getByRole('button', { name: 'Outline', exact: true }).click();
  const outline = page.getByRole('region', { name: 'Outline' });
  await expect(outline.getByRole('heading', { name: 'Outline' })).toBeVisible();
  await expect(outline.getByRole('option').first()).toBeVisible();
  await expect(outline.getByRole('tablist')).toHaveCount(0);
});

test('a picture is of the page at rest, not mid-entrance, and its elements are from the same moment', async ({
  page,
}) => {
  await openBoard(page, 'pictures');
  const map = await page.evaluate(() => fetch('shots/f_fade.json').then((r) => r.json()));
  const find = (selector: string) => map.elements.find((e: { selector: string }) => e.selector === selector);
  // The page's own resting place: 40 px of padding, where the card slides up to. Mid-entrance it is 30 px lower.
  expect(find('#card').rect.y).toBeCloseTo(40, 0);
  // The text that arrived a second in, while the card was still fading.
  expect(find('#late')).toBeDefined();

  // The picture itself: the card's colour at full strength, not through the fade (rgb(29, 78, 216) at 10 to 25%).
  const pixel = await page.evaluate(
    async (at) => {
      const blob = await fetch('shots/f_fade.png').then((r) => r.blob());
      const bitmap = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
      ctx.drawImage(bitmap, 0, 0);
      return Array.from(ctx.getImageData(at.x, at.y, 1, 1).data);
    },
    { x: 300, y: 120 },
  );
  expect(pixel.slice(0, 3)).toEqual([29, 78, 216]);
});

/** Where a published line starts, on the board's page. */
const lineStart = (page: Page, id: string) =>
  page.locator(`[data-connector=${id}] .connector-line`).evaluate((el) => {
    const path = el as SVGPathElement;
    const m = path.getScreenCTM();
    if (!m) throw new Error('no matrix');
    const p = path.getPointAtLength(0);
    return { x: p.x * m.a + m.e, y: p.y * m.d + m.f };
  });

test('with --unsent-edits, a picture and a draft show the edits not yet sent, and the plain boards do not', async ({
  page,
}) => {
  /** A file of a published board, read from the board's own page. */
  const read = async (board: 'pictures' | 'unsent' | 'board', file: string) => {
    await openBoard(page, board);
    return page.evaluate((path) => fetch(path).then((r) => r.text()), `/${board}/${file}`);
  };
  /** A computed style of the screen's element with these classes, from the map's table of styles. */
  const style = async (board: 'pictures' | 'unsent', classes: string, prop: string) => {
    const map = JSON.parse(await read(board, 'shots/f_tagged.json'));
    return map.styles[map.elements.find((e: { classes: string }) => e.classes === classes).styles][prop];
  };
  expect(await style('pictures', 'cta', 'padding-top')).toBe('14px');
  expect(await style('unsent', 'cta', 'padding-top')).toBe('40px');
  expect(await read('unsent', 'drafts/home.html')).toContain('padding-top: 33px !important');
  expect(await read('board', 'drafts/home.html')).not.toContain('padding-top: 33px');

  // A design token's edit is on the picture and the draft, and on neither of the plain board's.
  expect(await style('pictures', 'cta', 'background-color')).toBe('rgb(39, 103, 73)');
  expect(await style('unsent', 'cta', 'background-color')).toBe('rgb(128, 0, 128)');
  expect(await read('unsent', 'drafts/home.html')).toContain(':root { --brand: #800080 !important; }');
  expect(await read('board', 'drafts/home.html')).not.toContain('--brand: #800080');

  // An edit inside a web component's shadow root is on the picture too.
  expect(await style('pictures', 'price', 'padding-top')).toBe('2px');
  expect(await style('unsent', 'price', 'padding-top')).toBe('27px');
});

test('a comment on something a picture doesn’t show says it isn’t placed, and can still be read', async ({ page }) => {
  await openBoard(page, 'pictures');
  for (const [id, body] of [
    ['t_gone', 'This line went missing'],
    ['t_ghost', 'This one is invisible'],
  ]) {
    const card = page.locator(`.viewer-thread[data-thread=${id}]`);
    await expect(card).toContainText('Not placed on the board');
    await expect(card).toContainText(body);
    await expect(page.locator(`.comment-pin[data-thread=${id}]`)).toHaveCount(0);
  }
  await expect(page.locator('.viewer-thread[data-thread=t_button]')).not.toContainText('Not placed');
});

test('a line from an element starts at it in a picture, where publishing found it', async ({ page }) => {
  await openBoard(page, 'pictures');
  const board = await page.evaluate(() => fetch('board.json').then((r) => r.json()));
  const map = await page.evaluate(() => fetch('shots/f_tagged.json').then((r) => r.json()));
  const cta = map.elements.find((e: { selector: string }) => e.selector === '#cta').rect;
  // What was published is the button's box in the picture.
  expect(board.ends).toHaveLength(1);
  const [end] = board.ends;
  expect(end).toMatchObject({ line: 'c_cta', which: 'from', screen: 'f_tagged' });
  expect(Math.abs(end.x - cta.x) + Math.abs(end.y - cta.y)).toBeLessThan(2);
  expect(Math.abs(end.width - cta.width) + Math.abs(end.height - cta.height)).toBeLessThan(2);

  // And the line is drawn from it: on the button's edge, not the screen's.
  const shield = await page.locator('[data-screen-id=f_tagged] .device-picture img').boundingBox();
  if (!shield) throw new Error('no picture');
  const scale = shield.width / 390;
  const start = await lineStart(page, 'c_cta');
  const x = (start.x - shield.x) / scale;
  const y = (start.y - shield.y) / scale;
  expect(x).toBeGreaterThan(cta.x - 2);
  expect(x).toBeLessThan(cta.x + cta.width + 2);
  expect(y).toBeGreaterThan(cta.y - 2);
  expect(y).toBeLessThan(cta.y + cta.height + 2);
});

test('a line from an element follows it in a page the board frames', async ({ page }) => {
  await openBoard(page, 'board');
  const middle = await pointIn(page, 'f_tagged', '#cta');
  const frame = await page.locator('[data-screen-id=f_tagged] iframe').boundingBox();
  if (!frame) throw new Error('no screen');
  // Once the page's inspector has found the button, the line leaves from its edge: near its middle, inside the screen.
  await expect
    .poll(async () => {
      const start = await lineStart(page, 'c_cta');
      return Math.hypot(start.x - middle.x, start.y - middle.y);
    })
    .toBeLessThan(frame.width / 2 - 4);
});

test('the tool switch is one tab stop, and the arrow keys move to and choose the next tool, wrapping', async ({
  page,
}) => {
  await openBoard(page, 'board');
  const look = page.getByRole('radio', { name: 'Look' });
  const inspect = page.getByRole('radio', { name: 'Inspect' });
  const comment = page.getByRole('radio', { name: 'Comment' });
  await expect(look).toHaveAttribute('tabindex', '0');
  await expect(inspect).toHaveAttribute('tabindex', '-1');
  await expect(comment).toHaveAttribute('tabindex', '-1');

  await look.focus();
  await page.keyboard.press('ArrowRight');
  await expect(inspect).toBeFocused();
  await expect(inspect).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(comment).toBeFocused();
  await expect(comment).toHaveAttribute('aria-checked', 'true');
  // Past the last, round to the first; before the first, round to the last.
  await page.keyboard.press('ArrowRight');
  await expect(look).toBeFocused();
  await expect(look).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(comment).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(inspect).toBeFocused();
  await expect(inspect).toHaveAttribute('aria-checked', 'true');
  await expect(inspect).toHaveAttribute('tabindex', '0');
});

/** Where the link in the open popover would leave the comment, read as `canvas issues` reads it. */
async function commentLeft(page: Page) {
  const href = (await page.getByRole('link', { name: 'Comment on GitHub' }).getAttribute('href')) ?? '';
  return readIssueComment(new URL(href).searchParams.get('body') ?? '')?.anchor;
}

test('a click on a document’s card with the Comment tool comments on the document, and beside it on the board', async ({
  page,
}) => {
  await openBoard(page, 'board');
  await useTool(page, 'Comment');
  const card = page.locator('[data-doc-id=d_brief]');
  await expect(card).toHaveAccessibleName('Comment on the document The fixture brief');
  await card.locator('.doc-card-preview').click();
  const popover = page.getByRole('dialog', { name: 'New comment' });
  await expect(popover).toContainText('Document · brief');
  await expect(page.getByRole('dialog', { name: 'The fixture brief' })).toHaveCount(0);
  expect(await commentLeft(page)).toEqual({ kind: 'doc', slug: 'brief' });

  await page.keyboard.press('Escape');
  const box = await card.boundingBox();
  if (!box) throw new Error('no card');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height + 12);
  expect(await commentLeft(page)).toMatchObject({ kind: 'canvas' });
});

test('a comment starts from the open document, in a box of its own that Esc closes alone', async ({ page }) => {
  await openBoard(page, 'board');
  await page.locator('[data-doc-id=d_brief] .doc-card-preview').click();
  const reader = page.getByRole('dialog', { name: 'The fixture brief' });
  const start = reader.getByRole('button', { name: 'Comment on this document' });
  await start.click();
  const link = reader.getByRole('link', { name: 'Comment on GitHub' });
  await expect(link).toBeFocused();
  const href = (await link.getAttribute('href')) ?? '';
  expect(readIssueComment(new URL(href).searchParams.get('body') ?? '')).toMatchObject({
    anchor: { kind: 'doc', slug: 'brief' },
    card: 'd_brief',
  });

  await page.keyboard.press('Escape');
  await expect(link).toHaveCount(0);
  await expect(reader).toBeVisible();
  await expect(start).toBeFocused();

  // Text selected in the document is quoted into the new issue, above the line to write over.
  const paragraph = reader.locator('.doc-reader-page p').first();
  const words = ((await paragraph.textContent()) ?? '').trim();
  await paragraph.selectText();
  await start.click();
  const quoting = (await link.getAttribute('href')) ?? '';
  const body = new URL(quoting).searchParams.get('body') ?? '';
  expect(body.startsWith(`> ${words}\n\n${INVITATION}`)).toBe(true);
  expect(readIssueComment(body)?.text).toBe(`> ${words}`);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(reader).toHaveCount(0);
});

test('Enter on a document’s card opens it in Look, and comments on it with the Comment tool', async ({ page }) => {
  await openBoard(page, 'board');
  const card = page.locator('[data-doc-id=d_brief]');
  const reader = page.getByRole('dialog', { name: 'The fixture brief' });
  await useTool(page, 'Comment');
  await expect(page.getByRole('radio', { name: 'Comment' })).toHaveAttribute('aria-checked', 'true');
  await card.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('link', { name: 'Comment on GitHub' })).toBeFocused();
  expect(await commentLeft(page)).toEqual({ kind: 'doc', slug: 'brief' });
  await expect(reader).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(card).toBeFocused();
  await expect(page.getByRole('radio', { name: 'Comment' })).toHaveAttribute('aria-checked', 'true');

  await useTool(page, 'Look');
  await card.focus();
  await page.keyboard.press('Enter');
  await expect(reader).toBeVisible();
});

test('far out, a heading stops short of a note above it', async ({ page }) => {
  // The published board with a note put above its heading.
  await page.route('**/board.json', async (route) => {
    const file = path.join(PUBLISHED_FOLDER, 'board', 'board.json');
    const published = JSON.parse(await fs.readFile(file, 'utf8')) as {
      board: { headings: { x: number; y: number }[]; notes: object[] };
    };
    const [{ x, y }] = published.board.headings;
    published.board.notes.push({ id: 'over', x, y: y - 320, runs: [{ text: 'Above the heading' }] });
    await route.fulfill({ json: published });
  });
  await openBoard(page, 'board');
  const zoom = page.getByLabel('Zoom level', { exact: true });
  for (let i = 0; i < 12; i++) await page.keyboard.press('ControlOrMeta+-');
  await expect(zoom).toHaveText('1%');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ControlOrMeta+=');
  await expect(zoom).toHaveText('10%');
  const heading = page.locator('.heading').first();
  await expect(heading).toBeVisible();
  const title = await heading.boundingBox();
  const note = await page.locator('.note', { hasText: 'Above the heading' }).boundingBox();
  if (!title || !note) throw new Error('not drawn');
  expect(title.y).toBeGreaterThanOrEqual(note.y + note.height - 0.5);
});

test('a heading’s width is measured, not guessed from how many letters it has', async ({ page }) => {
  // One heading, with a document's card above it and 5,000 px to its right, and a screen well below.
  const far = 5000;
  await page.route('**/board.json', async (route) => {
    const file = path.join(PUBLISHED_FOLDER, 'board', 'board.json');
    const published = JSON.parse(await fs.readFile(file, 'utf8')) as { board: Board };
    published.board = {
      ...published.board,
      frames: [{ ...published.board.frames[0], x: 0, y: 3000 }],
      notes: [],
      connectors: [],
      headings: [{ id: 'wide', x: 0, y: 0, text: 'WWWWWWWW', size: 'l' }],
      docs: [{ id: 'card', slug: 'brief', x: far, y: -2000, width: 300 }],
    };
    await route.fulfill({ json: published });
  });
  await openBoard(page, 'board');
  const heading = page.locator('.heading');
  await expect(heading).toHaveCount(1);
  // `--reach` is the type at which the heading would touch the card, worked out from its measured width.
  const { reach, font, width } = await heading.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      reach: Number.parseFloat(style.getPropertyValue('--reach')),
      font: Number.parseFloat(style.fontSize),
      width: Number.parseFloat(style.width),
    };
  });
  expect(Math.abs((far / reach) * font - width)).toBeLessThan(1);
});

test('far out, a heading over a screen leaves the screen’s name clear', async ({ page }) => {
  await openBoard(page, 'board');
  const zoom = page.getByLabel('Zoom level', { exact: true });
  for (let i = 0; i < 12; i++) await page.keyboard.press('ControlOrMeta+-');
  await expect(zoom).toHaveText('1%');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ControlOrMeta+=');
  await expect(zoom).toHaveText('10%');
  const title = await page.locator('.heading').first().boundingBox();
  if (!title) throw new Error('not drawn');
  for (const label of await page.locator('.device-label').all()) {
    const name = await label.boundingBox();
    if (!name) continue;
    const apart = title.x + title.width <= name.x || name.x + name.width <= title.x;
    expect(apart || title.y + title.height <= name.y || name.y + name.height <= title.y).toBe(true);
  }
});

const stepping = (page: Page) => page.getByRole('dialog', { name: 'Step through' });
const stepButton = (page: Page) => page.getByRole('button', { name: 'Step through' });

/** The board's view once the camera has arrived: two looks agree. */
async function arrived(page: Page): Promise<string> {
  let last = '';
  await expect
    .poll(async () => {
      const now = await boardView(page);
      const still = now === last;
      last = now;
      return still;
    })
    .toBe(true);
  return last;
}

test('step through shows one screen at a time, with its place in the address', async ({ page }) => {
  await openBoard(page, 'board');
  await stepButton(page).click();
  const dialog = stepping(page);
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.step-count')).toHaveText('1 of 11');
  await expect(dialog.locator('.step-label')).toHaveText('Home draft');
  await expect(page).toHaveURL(/#step=/);
  for (const name of ['Zoom in', 'Zoom out', 'Outline'])
    await expect(page.getByRole('button', { name, exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await expect(dialog.locator('.step-label')).toHaveText('Tagged');
  await expect(page).toHaveURL(/#step=f_tagged$/);
  // The board's keys do nothing while it's open.
  await page.keyboard.press('c');
  await expect(page.getByRole('radio', { name: 'Comment' })).toHaveAttribute('aria-checked', 'false');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page).not.toHaveURL(/#/);
  await expect(stepButton(page)).toBeFocused();
});

test('starting step through lets go of an open screen and of a comment being started', async ({ page }) => {
  await openBoard(page, 'board');
  const draft = page.locator('[data-screen-id=f_draft]');
  await draft.locator('.shield').click();
  await expect(draft).toHaveClass(/is-open/);
  await page.keyboard.press('p');
  await expect(stepping(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(draft).not.toHaveClass(/is-open/);
  await expect(draft.locator('.shield')).toHaveCount(1);

  await useTool(page, 'Comment');
  await waitForInspector(page, 'f_draft');
  await waitForMode(page, 'f_draft', 'comment');
  // Closed at once, a step leaves the camera on its way to its screen: a point worked out before it's there isn't on
  // the button when it's clicked, and a click on the board beside the screen starts a comment too.
  await arrived(page);
  await clickAt(page, await pointIn(page, 'f_draft', '#buy'));
  await expect(page.getByRole('link', { name: 'Comment on GitHub' })).toBeFocused();
  await expect(page.locator('.viewer-popover-screen')).toHaveText(/Home draft/);
  await page.keyboard.press('p');
  await expect(stepping(page)).toBeVisible();
  await expect(page.locator('.viewer-popover')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(stepping(page)).toHaveCount(0);
  await expect(page.locator('.viewer-popover')).toHaveCount(0);
});

test('a click the browser aims at a screen’s frame, which its page never hears, starts a comment on the screen', async ({
  page,
}) => {
  await openBoard(page, 'board');
  await useTool(page, 'Comment');
  await waitForInspector(page, 'f_draft');
  // As Chrome does while the board moves under the pointer.
  const aim = () =>
    page.locator('[data-screen-id=f_draft] iframe').evaluate((el) => {
      const { x, y } = el.getBoundingClientRect();
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x + 20, clientY: y + 20 }));
    });
  await aim();
  await expect(page.getByRole('link', { name: 'Comment on GitHub' })).toBeFocused();
  await expect(page.locator('.viewer-popover-screen')).toHaveText(/Home draft/);
  // With Inspect it picks nothing: only the page could say what was there.
  await useTool(page, 'Inspect');
  await expect(page.locator('.viewer-popover')).toHaveCount(0);
  await aim();
  await expect(page.locator('.viewer-popover')).toHaveCount(0);
});

test('stepping again starts where it was closed, and P on the bar above ends it', async ({ page }) => {
  await openBoard(page, 'board');
  await stepButton(page).click();
  const count = stepping(page).locator('.step-count');
  await expect(count).toHaveText('1 of 11');
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
  await expect(count).toHaveText('7 of 11');
  await page.getByRole('button', { name: /^Comments/ }).click();
  await page.keyboard.press('p');
  await expect(stepping(page)).toHaveCount(0);
  await page.keyboard.press('p');
  await expect(count).toHaveText('7 of 11');
});

test('a link to a screen pasted into an open board steps there', async ({ page }) => {
  await openBoard(page, 'board');
  const home = page.url();
  const label = stepping(page).locator('.step-label');
  // No reload: only the hash changes.
  await page.goto(`${home}#step=f_cascade`);
  await expect(label).toHaveText('What set it');
  await page.goto(`${home}#step=f_tagged`);
  await expect(label).toHaveText('Tagged');
  await page.goto(`${home}#step=f_nothing`);
  await page.waitForTimeout(500);
  await expect(label).toHaveText('Tagged');
});

test('picking a comment while stepping goes to the screen it’s on', async ({ page }) => {
  await openBoard(page, 'board');
  await stepButton(page).click();
  const label = stepping(page).locator('.step-label');
  await expect(label).toHaveText('Home draft');
  const comments = page.getByRole('button', { name: /^Comments/ });
  if ((await comments.getAttribute('aria-pressed')) !== 'true') await comments.click();
  await page.locator('.viewer-thread[data-thread=t_spot] .thread-item').click();
  await expect(label).toHaveText('Tagged');
  await expect(page).toHaveURL(/#step=f_tagged$/);
});

test('Escape ends step through with the focus on the bar above it', async ({ page }) => {
  await openBoard(page, 'board');
  await page.keyboard.press('p');
  await expect(stepping(page)).toBeVisible();
  await page.getByRole('button', { name: /^Comments/ }).click();
  await page.keyboard.press('Escape');
  await expect(stepping(page)).toHaveCount(0);
});

test('a board opened at a link to a screen steps from there, and at one to nothing it opens as usual', async ({
  page,
}) => {
  await openBoard(page, 'board');
  const home = page.url();
  await page.goto(`${home}#step=f_cascade`);
  await page.reload();
  await expect(stepping(page).locator('.step-outline [aria-current]')).toBeVisible();
  await expect(page).toHaveURL(/#step=f_cascade$/);
  await arrived(page);
  const shown = await page.locator('[data-screen-id=f_cascade]').boundingBox();
  const hole = await page.locator('.step-hole').boundingBox();
  expect(Math.abs((shown?.x ?? 0) - (hole?.x ?? 99))).toBeLessThan(3);

  await page.goto(`${home}#step=f_nothing`);
  await page.reload();
  await expect(page.locator('[data-screen-id]').first()).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a page in a screen can neither start step through, nor move it or end it', async ({ page }) => {
  await openBoard(page, 'board');
  const forged = await frameOf(page, 'f_forged');
  await expect.poll(() => forged.evaluate(() => (window as { __forgedSent?: boolean }).__forgedSent)).toBe(true);
  const say = (msg: object) => forged.evaluate((m) => parent.postMessage({ channel: 'canvas', ...m }, '*'), msg);
  await say({ type: 'shortcut', action: 'step-through' });
  // A key in a live page, opened to be used.
  await page.locator('[data-screen-id=f_tagged] .shield').click();
  await clickAt(page, await pointIn(page, 'f_tagged', '#cta'));
  await page.keyboard.press('p');
  await page.waitForTimeout(500);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await stepButton(page).click();
  // A page taller than the stage, which the board could be panned down if it heard.
  await stepping(page).getByRole('button', { name: 'Next' }).click();
  await expect(stepping(page).locator('.step-label')).toHaveText('Tagged');
  const view = await arrived(page);
  await say({ type: 'shortcut', action: 'deselect' });
  await say({ type: 'shortcut', action: 'step-through' });
  await say({ type: 'pan-by', dx: 0, dy: -60 });
  await page.waitForTimeout(500);
  await expect(stepping(page)).toBeVisible();
  expect(await boardView(page)).toBe(view);
});

test('while stepping, a page opens no element panel and starts no comment', async ({ page }) => {
  await openBoard(page, 'board');
  const forged = await frameOf(page, 'f_forged');
  const sent = () => forged.evaluate(() => (window as { __forgedSent?: boolean }).__forgedSent);
  await expect.poll(sent).toBe(true);
  await useTool(page, 'Inspect');
  await stepButton(page).click();
  await expect(stepping(page)).toBeVisible();
  // Loaded again, the page says it all again, an element it claims is picked included.
  await forged.evaluate(() => location.reload());
  await page.waitForTimeout(1000);
  await expect.poll(sent).toBe(true);
  await expect(page.locator('.viewer-element')).toHaveCount(0);

  await useTool(page, 'Comment');
  await forged.evaluate(() =>
    parent.postMessage({ channel: 'canvas', type: 'comment-at', x: 5, y: 5, element: null }, '*'),
  );
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  await expect(stepping(page)).toHaveCount(0);
  await expect(page.locator('.viewer-popover')).toHaveCount(0);
});

test('the board behind the step is out of the keyboard’s reach, and the arrows still step', async ({ page }) => {
  await openBoard(page, 'board');
  await page.getByRole('button', { name: 'Outline', exact: true }).click();
  await stepButton(page).click();
  await expect(page.getByRole('button', { name: 'Outline', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(stepping(page)).toHaveAttribute('aria-modal', 'false');

  const comments = page.getByRole('button', { name: /^Comments/ });
  await comments.click();
  await page.keyboard.press('ArrowRight');
  await expect(stepping(page).locator('.step-count')).toHaveText('2 of 11');
  await page.keyboard.press('ArrowLeft');
  await expect(stepping(page).locator('.step-count')).toHaveText('1 of 11');
  // The tools use the arrows themselves.
  await page.getByRole('radio', { name: 'Look' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(stepping(page).locator('.step-count')).toHaveText('1 of 11');

  await comments.focus();
  const inBoard = () => page.evaluate(() => !!document.activeElement?.closest('main.stage'));
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab');
    expect(await inBoard()).toBe(false);
  }
  await page.keyboard.press('Escape');
  await expect(stepping(page)).toHaveCount(0);
  await expect(page.locator('main.stage')).not.toHaveAttribute('inert');
});

test('an element picked before stepping can still be walked to its parent', async ({ page }) => {
  await openBoard(page, 'board');
  await useTool(page, 'Inspect');
  await waitForInspector(page, 'f_tagged');
  await inspectIn(page, 'f_tagged', '#cta', 'button.cta');
  await stepButton(page).click();
  await expect(stepping(page).locator('.step-label')).toHaveText('Tagged');
  await page.getByRole('button', { name: 'Parent' }).click();
  await expect(page.locator('.ep-label')).toHaveText('main.page');
  // The second walk is the one that shows it: after the first, the inspector also measures again what was picked.
  await page.getByRole('button', { name: 'First child' }).click();
  await expect(page.locator('.ep-label')).toHaveText('h1.title');
});

test('stepping on a narrow screen: a finger moves a tall page, and nothing zooms it', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 420 });
  await openBoard(page, 'board');
  await stepButton(page).click();
  const dialog = stepping(page);
  await expect(dialog.locator('.step-outline')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Next' }).click();
  await expect(dialog.locator('.step-label')).toHaveText('Tagged');
  const last = await arrived(page);
  const scale = () => boardView(page).then((v) => /scale\(([\d.]+)\)/.exec(v)?.[1]);
  const before = await scale();
  const touch = (type: string, id: number, y: number) =>
    dialog.evaluate(
      (el, a) => {
        el.dispatchEvent(
          new PointerEvent(a.type, {
            bubbles: true,
            pointerId: a.id,
            pointerType: 'touch',
            clientX: 350,
            clientY: a.y,
          }),
        );
      },
      { type, id, y },
    );
  await touch('pointerdown', 1, 260);
  await touch('pointermove', 1, 160);
  await touch('pointerup', 1, 160);
  await expect.poll(() => boardView(page)).not.toBe(last);
  const moved = await boardView(page);
  await touch('pointerdown', 1, 200);
  await touch('pointerdown', 2, 220);
  await touch('pointermove', 2, 320);
  await touch('pointerup', 2, 320);
  await touch('pointerup', 1, 200);
  expect(await boardView(page)).toBe(moved);
  expect(await scale()).toBe(before);
});
