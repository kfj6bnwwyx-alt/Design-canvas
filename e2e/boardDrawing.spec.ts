import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, middle, open } from './helpers.ts';

clearBoardBeforeEach();

/** Saves of the board from now on. */
function boardSaves(page: Page) {
  const bodies: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/__canvas/api/board')) bodies.push(r.postData() ?? '');
  });
  return bodies;
}

const box = async (page: Page, selector: string) => {
  const b = await page.locator(selector).boundingBox();
  if (!b) throw new Error(`${selector} isn't on screen`);
  return b;
};

test('a dragged note moves its line as it goes, and the board takes the move once, on release', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Shift+Digit0');
  // Two notes apart, and a line between them.
  await page.keyboard.press('n');
  await page.keyboard.press('Escape');
  const centre = await middle(page, '.note');
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.down();
  await page.mouse.move(centre.x - 300, centre.y, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.press('n');
  await page.keyboard.press('Escape');
  const first = await middle(page, '.note >> nth=0');
  const second = await middle(page, '.note >> nth=1');
  await page.keyboard.press('l');
  await page.mouse.move(first.x, first.y);
  await page.mouse.down();
  await page.mouse.move(second.x, second.y, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('.connector')).toHaveCount(1);
  await page.keyboard.press('v');
  const line = page.locator('.connector-line');
  const lineBefore = await line.getAttribute('d');
  // Let saves from making them settle, then watch.
  await page.waitForTimeout(1200);
  const saves = boardSaves(page);
  const note = page.locator('.note').nth(0);
  const start = await box(page, '.note >> nth=0');

  await page.mouse.move(first.x, first.y);
  await page.mouse.down();
  await page.mouse.move(first.x, first.y + 120, { steps: 8 });
  await page.mouse.move(first.x, first.y + 200, { steps: 8 });
  // Mid-drag: the note and its line have moved; nothing has been saved yet.
  await expect.poll(async () => (await box(page, '.note >> nth=0')).y - start.y).toBeCloseTo(200, 0);
  expect(await line.getAttribute('d')).not.toBe(lineBefore);
  await page.waitForTimeout(500);
  expect(saves).toHaveLength(0);
  await page.mouse.up();

  // Released: saved, at the new place, in one save.
  await expect.poll(() => saves.length).toBe(1);
  const style = (await note.getAttribute('style')) ?? '';
  expect(style).not.toContain('translate');
  expect((await box(page, '.note >> nth=0')).y - start.y).toBeCloseTo(200, 0);
  await page.waitForTimeout(800);
  expect(saves).toHaveLength(1);

  // One step of undo puts it back, line and all.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await box(page, '.note >> nth=0')).y).toBeCloseTo(start.y, 0);
  await expect.poll(() => line.getAttribute('d')).toBe(lineBefore);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(async () => (await box(page, '.note >> nth=0')).y - start.y).toBeCloseTo(200, 0);
});

test('a screen dragged by its name moves by a transform until it is let go', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Shift+Digit0');
  const device = page.locator('.device').first();
  const label = await box(page, '.device-label >> nth=0');
  const left = await device.evaluate((el) => (el as HTMLElement).style.left);
  const saves = boardSaves(page);
  await page.mouse.move(label.x + 6, label.y + label.height / 2);
  await page.mouse.down();
  await page.mouse.move(label.x + 106, label.y + label.height / 2, { steps: 6 });
  // On its way: drawn moved, its place on the board as it was.
  const transform = () => device.evaluate((el) => (el as HTMLElement).style.transform);
  await expect.poll(transform).toMatch(/^translate\([\d.]+px, 0px\)$/);
  const dx = Number.parseFloat((await transform()).slice('translate('.length));
  expect(dx).toBeGreaterThan(50);
  expect(await device.evaluate((el) => (el as HTMLElement).style.left)).toBe(left);
  expect(saves.filter((b) => b.includes('"frames"'))).toHaveLength(0);
  await page.mouse.up();
  await expect
    .poll(async () => Number.parseFloat(await device.evaluate((el) => (el as HTMLElement).style.left)))
    .toBeCloseTo(Number.parseFloat(left) + dx, 0);
  await expect.poll(() => device.evaluate((el) => (el as HTMLElement).style.transform)).toBe('');
});

test("a screen's name is the same size on screen at every zoom, just above its screen", async ({ page }) => {
  await open(page);
  await page.keyboard.press('Shift+Digit0');
  const sizes: number[] = [];
  for (const steps of [0, 3, 3, 3]) {
    for (let i = 0; i < steps; i++) await page.keyboard.press('Minus');
    await page.waitForTimeout(600);
    const name = await box(page, '.device-label >> nth=0');
    const screen = await box(page, '.device >> nth=0');
    sizes.push(name.height);
    // Its bottom left corner is the screen's top left.
    expect(Math.abs(name.x - screen.x)).toBeLessThan(1);
    expect(Math.abs(name.y + name.height - screen.y)).toBeLessThan(1);
    // No wider than its screen.
    expect(name.width).toBeLessThanOrEqual(screen.width + 1);
    expect(
      await page
        .locator('.device-meta')
        .first()
        .evaluate((el) => getComputedStyle(el).fontSize),
    ).toBe('11px');
  }
  for (const h of sizes) expect(Math.abs(h - sizes[0])).toBeLessThan(1);
});
