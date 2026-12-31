// What a page framed on a published board can't do to it (fixtures/published/serve.mjs publishes the boards).

import fs from 'node:fs/promises';
import path from 'node:path';
import {
  boardView,
  boxModel,
  clickAt,
  frameOf,
  inspectIn,
  mapFixtureHosts,
  openBoard,
  openDoc,
  PUBLISHED_FOLDER,
  pointIn,
  reachesBoard,
  useTool,
  waitForInspector,
} from './published.ts';
import { expect, test } from './test.ts';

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

/** Everything published of the board on its own, as text, but its pictures and the viewer it comes with. */
async function publishedText(): Promise<Record<string, string>> {
  const root = path.join(PUBLISHED_FOLDER, 'private');
  const names = await fs.readdir(root, { recursive: true });
  const own = names.filter((n) => /^(board\.json|shots\/.*\.json|drafts\/.*\.html)$/.test(n));
  return Object.fromEntries(
    await Promise.all(own.map(async (n) => [n, await fs.readFile(path.join(root, n), 'utf8')] as const)),
  );
}

test('nothing a page marks private is in any file of a published board, nor in its picture', async ({ page }) => {
  const files = await publishedText();
  expect(Object.keys(files).sort()).toEqual(['board.json', 'drafts/card.html', 'shots/f_private.json']);
  for (const [name, text] of Object.entries(files)) expect(text, name).not.toMatch(/jane|okafor|t0k3n|4111/i);
  // What isn't marked is still there to read, and to find.
  expect(files['shots/f_private.json']).toContain('Nothing private');
  expect(files['board.json']).toContain('/private.html?customer=&token=');
  expect(files['drafts/card.html']).toContain('<h1>Card</h1>');
  const said = await fs.readFile(path.join(PUBLISHED_FOLDER, 'private.log'), 'utf8');
  expect(said).toMatch(
    /Left out as private:\n +\d+ parts of pictures covered in grey\n +4 fields of pictures drawn with nothing in them\n +2 parts of drafts/,
  );

  // The page draws what is private in plain red and nothing else: typed in a field that isn't marked, marked, named by the project, in a component, in a
  // dialog over the page, in a frame, in a box with no box of its own and in a line of an SVG's text.
  await openBoard(page, 'private');
  type Mapped = { tag: string; html: string; rect: { x: number; y: number; width: number; height: number } };
  const mapped: Mapped[] = JSON.parse(files['shots/f_private.json']).elements;
  // A marked block is one box in the map, and what is in it none; what has no box there is asked for by its place.
  const masked = mapped.filter((e) => /^<[^>]*data-canvas-masked/.test(e.html));
  expect(masked.map((e) => e.tag)).toEqual(['section', 'p', 'p']);
  const places = {
    ...Object.fromEntries(
      masked.map(({ rect: r }, i) => [`${masked[i].tag} ${i}`, [r.x + r.width / 2, r.y + r.height / 2]]),
    ),
    'text in a box with none of its own': [40, 361],
    'a line in an SVG': [75, 441],
    'a dialog over the page': [30, 508],
    'a frame': [100, 546],
  };
  const seen = await page.evaluate(async (spots) => {
    const image = new Image();
    image.src = 'shots/f_private.png';
    await image.decode();
    const canvas = new OffscreenCanvas(image.naturalWidth, image.naturalHeight);
    const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const counts = { red: 0, green: 0, cover: 0 };
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
      // The page's own red, not the reddish edge that Chrome on Linux gives letters of any colour.
      if (r > 200 && g < 60 && b < 60) counts.red++;
      if (g > 150 && r < 40 && b < 40) counts.green++;
      if (r === 0x9a && g === 0xa0 && b === 0xa6) counts.cover++;
    }
    // Each has its grey where it stood: a hole with nothing drawn in it would read as something wrong with the page.
    const scale = canvas.width / 390;
    const uncovered = Object.entries(spots).filter(
      ([, [x, y]]) => data[(Math.round(y * scale) * canvas.width + Math.round(x * scale)) * 4] !== 0x9a,
    );
    return { ...counts, uncovered: uncovered.map(([name]) => name) };
  }, places);
  expect(seen.uncovered).toEqual([]);
  expect(seen.red).toBe(0);
  expect(seen.green).toBeGreaterThan(1000);
  expect(seen.cover).toBeGreaterThan(1000);

  // Picked on the picture, it says what it is and nothing of what it says.
  await useTool(page, 'Inspect');
  const at = mapped.find((e) => e.tag === 'section')?.rect;
  if (!at) throw new Error('no section');
  const box = await page.locator('[data-screen-id=f_private] .device-picture img').boundingBox();
  if (!box) throw new Error('no picture');
  const scale = box.width / 390;
  await page.mouse.click(box.x + (at.x + at.width / 2) * scale, box.y + (at.y + 30) * scale);
  const panel = page.getByRole('region', { name: 'Inspected element' });
  await expect(panel).toContainText('Marked private');
  await expect(panel).not.toContainText(/jane|█/i);
  // The page as it is, not as it was covered.
  await expect(panel).toContainText('100%');
  if (process.env.CANVAS_SHOTS)
    await page.screenshot({ path: path.join(process.env.CANVAS_SHOTS, 'published-private.png') });
});
