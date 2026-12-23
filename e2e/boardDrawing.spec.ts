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

/** Saves of the board's file from now on. */
function fileSaves(page: Page) {
  const bodies: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/__canvas/api/board/saved')) bodies.push(r.postData() ?? '');
  });
  return bodies;
}

/** Waits for the camera to stop: a drag follows the board as it moves under the pointer. */
async function still(page: Page) {
  let last = '';
  await expect
    .poll(async () => {
      const now = await page.locator('.world').evaluate((el) => (el as HTMLElement).style.transform);
      const same = now === last;
      last = now;
      return same;
    })
    .toBe(true);
}

const box = async (page: Page, selector: string) => {
  const b = await page.locator(selector).boundingBox();
  if (!b) throw new Error(`${selector} isn't on screen`);
  return b;
};

test('a dragged note moves its line as it goes, and the board takes the move once, on release', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Shift+Digit0');
  await still(page);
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
  // The board's file, not the report of its notes: that one holds no places, so a move need not change it.
  const saves = fileSaves(page);
  const note = page.locator('.note').nth(0);
  const start = await box(page, '.note >> nth=0');

  await page.mouse.move(first.x, first.y);
  await page.mouse.down();
  await page.mouse.move(first.x, first.y - 120, { steps: 8 });
  await page.mouse.move(first.x, first.y - 200, { steps: 8 });
  // Mid-drag: the note and its line have moved; nothing has been saved yet.
  await expect.poll(async () => (await box(page, '.note >> nth=0')).y - start.y).toBeCloseTo(-200, 0);
  expect(await line.getAttribute('d')).not.toBe(lineBefore);
  await page.waitForTimeout(500);
  expect(saves).toHaveLength(0);
  await page.mouse.up();

  // Released: saved, at the new place, in one save.
  await expect.poll(() => saves.length).toBe(1);
  const style = (await note.getAttribute('style')) ?? '';
  expect(style).not.toContain('translate');
  expect((await box(page, '.note >> nth=0')).y - start.y).toBeCloseTo(-200, 0);
  await page.waitForTimeout(800);
  expect(saves).toHaveLength(1);

  // One step of undo puts it back, line and all.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await box(page, '.note >> nth=0')).y).toBeCloseTo(start.y, 0);
  await expect.poll(() => line.getAttribute('d')).toBe(lineBefore);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(async () => (await box(page, '.note >> nth=0')).y - start.y).toBeCloseTo(-200, 0);
});

test('a screen dragged by its name moves by a transform until it is let go', async ({ page }) => {
  await open(page);
  // The whole board in sight, so the name isn't under the toolbar.
  await page.keyboard.press('Shift+Digit1');
  await still(page);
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

test('a press on a screen name that moves a pixel is a click: nothing moves and nothing is saved', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Shift+Digit1');
  await still(page);
  const device = page.locator('.device').first();
  const label = await box(page, '.device-label >> nth=0');
  const left = await device.evaluate((el) => (el as HTMLElement).style.left);
  const top = await device.evaluate((el) => (el as HTMLElement).style.top);
  const saves = boardSaves(page);
  const at = { x: label.x + 6, y: label.y + label.height / 2 };
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 1, at.y, { steps: 2 });
  await page.mouse.move(at.x, at.y + 1, { steps: 2 });
  // Not a drag: no transform on it while held, and nothing on the board after.
  expect(await device.evaluate((el) => (el as HTMLElement).style.transform)).toBe('');
  await page.mouse.up();
  await page.waitForTimeout(300);
  expect(await device.evaluate((el) => (el as HTMLElement).style.left)).toBe(left);
  expect(await device.evaluate((el) => (el as HTMLElement).style.top)).toBe(top);
  expect(saves.filter((b) => b.includes('"frames"'))).toHaveLength(0);
});

test('Esc during the first pixels of a press cancels it, as it does mid-drag: the note stays put', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Shift+Digit0');
  await still(page);
  await page.keyboard.press('n');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1200);
  const start = await box(page, '.note >> nth=0');
  const saves = boardSaves(page);
  const centre = await middle(page, '.note');
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.down();
  await page.mouse.move(centre.x + 1, centre.y);
  await page.keyboard.press('Escape');
  await page.mouse.move(centre.x + 60, centre.y + 60, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(500);
  const now = await box(page, '.note >> nth=0');
  expect([now.x, now.y]).toEqual([start.x, start.y]);
  expect(saves.filter((b) => b.includes('"notes"'))).toHaveLength(0);
});

test('undo during the first pixels of a press cancels the press, and leaves the earlier step to the next undo', async ({
  page,
}) => {
  await open(page);
  await page.keyboard.press('Shift+Digit0');
  await still(page);
  await page.keyboard.press('n');
  await page.keyboard.press('Escape');
  const start = await box(page, '.note >> nth=0');
  const centre = await middle(page, '.note');
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.down();
  await page.mouse.move(centre.x - 200, centre.y, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await box(page, '.note >> nth=0')).x).toBeCloseTo(start.x - 200, 0);
  await page.waitForTimeout(800);
  const moved = await box(page, '.note >> nth=0');
  const at = await middle(page, '.note');
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 1, at.y);
  await page.keyboard.press('ControlOrMeta+z');
  await page.mouse.move(at.x + 60, at.y + 60, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(500);
  // Neither moved by the press nor undone by the key: the press took the undo, as it would mid-drag.
  const now = await box(page, '.note >> nth=0');
  expect([now.x, now.y]).toEqual([moved.x, moved.y]);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await box(page, '.note >> nth=0')).x).toBeCloseTo(start.x, 0);
});

test("a screen's name is the same size on screen at every zoom, just above its screen", async ({ page }) => {
  await open(page);
  await page.keyboard.press('Shift+Digit0');
  await still(page);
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

/** The id of screen `i`, from its element. */
const frameId = async (page: Page, i: number) =>
  ((await page.locator('.device').nth(i).getAttribute('data-canvas-item')) ?? '').replace('frame:', '');

test("a screen's bottom edge stays over a screen drawn after it, to drag", async ({ page }) => {
  await open(page);
  await page.keyboard.press('f');
  await expect(page.locator('.device')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+Digit1');
  await page.waitForTimeout(600);
  const first = await box(page, '.device >> nth=0');
  const label = await box(page, '.device-label >> nth=1');
  // The second screen dragged by its name over the bottom of the first.
  await page.mouse.move(label.x + 4, label.y + label.height / 2);
  await page.mouse.down();
  const to = { x: first.x + 40, y: first.y + first.height - 60 };
  await page.mouse.move(to.x + 4, to.y - label.height / 2, { steps: 6 });
  await page.mouse.up();
  const second = await box(page, '.device >> nth=1');
  expect(second.y).toBeLessThan(first.y + first.height);
  const id = await frameId(page, 0);
  const x = second.x + 20;
  const y = first.y + first.height;
  const hit = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x, y)?.closest('[data-canvas-edge]')?.getAttribute('data-canvas-edge'),
    [x, y],
  );
  expect(hit).toBe(`frame:${id}`);
});

test("a screen's height follows its edge, and the board takes it once, on release, as one step to undo", async ({
  page,
}) => {
  await open(page);
  await page.keyboard.press('Shift+Digit0');
  await still(page);
  await page.keyboard.press('Shift+Digit1');
  await page.waitForTimeout(600);
  const device = page.locator('.device').first();
  const height = () => device.evaluate((el) => Number.parseFloat((el as HTMLElement).style.height));
  const before = await height();
  const edge = await middle(page, '.device-height >> nth=0');
  await page.waitForTimeout(1200);
  const saves = fileSaves(page);
  await page.mouse.move(edge.x, edge.y);
  await page.mouse.down();
  await page.mouse.move(edge.x, edge.y - 80, { steps: 6 });
  // Mid-drag: the screen, its edge and the panel's field have the new height; nothing is saved.
  await expect.poll(height).toBeLessThan(before - 40);
  const live = await height();
  const edgeNow = await middle(page, '.device-height >> nth=0');
  expect(edgeNow.y).toBeCloseTo(edge.y - 80, 0);
  await expect(page.getByRole('textbox', { name: 'Screen height' })).toHaveValue(String(Math.round(live)));
  await page.waitForTimeout(500);
  expect(saves).toHaveLength(0);
  await page.mouse.up();
  await expect.poll(() => saves.length).toBe(1);
  expect(await height()).toBe(live);
  await page.waitForTimeout(800);
  expect(saves).toHaveLength(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(height).toBe(before);
});

test('Esc or undo mid-drag puts the thing back where it started, and undoes nothing before it', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Shift+Digit0');
  await still(page);
  await page.keyboard.press('n');
  await page.keyboard.press('Escape');
  const note = page.locator('.note').first();
  // A finished move, which undo mid-drag must leave alone.
  const centre = await middle(page, '.note');
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.down();
  await page.mouse.move(centre.x - 200, centre.y, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(600);
  const start = await box(page, '.note');
  const left = () => note.evaluate((el) => (el as HTMLElement).style.left);
  const placed = await left();

  for (const key of ['Escape', 'ControlOrMeta+z']) {
    const at = await middle(page, '.note');
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x, at.y + 150, { steps: 6 });
    await expect.poll(async () => (await box(page, '.note')).y - start.y).toBeCloseTo(150, 0);
    await page.keyboard.press(key);
    // Back where it started, at once; letting go afterwards moves nothing.
    await expect.poll(async () => (await box(page, '.note')).y).toBeCloseTo(start.y, 0);
    await page.mouse.move(at.x, at.y + 220, { steps: 3 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    expect((await box(page, '.note')).y).toBeCloseTo(start.y, 0);
    expect(await left()).toBe(placed);
    await expect(note).toHaveClass(/is-selected/);
  }
  // The move before is still there to undo.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(left).not.toBe(placed);
});

/**
 * What's on top where things overlap, at the edge of a screen `a` (800px tall) that a later screen `b`, a note, a
 * document card and a line cross. 36a8b17 had the edge over everything but Claude's marker and the comment pins (it was
 * a z-index of 2 in the world); f3d44c1 had it under the next screen too (each screen keeps its painting to itself).
 * Now it's over every screen and under everything else, so a note on the line moves rather than resizing the screen.
 */
const STACKING: [string, { x: number; y: number }, string][] = [
  ['the edge of a, under the page of b', { x: 650, y: 800 }, 'edge'],
  ['the edge of a, under a note', { x: 150, y: 800 }, 'note'],
  ['the edge of a, under a document card', { x: 20, y: 800 }, 'doc'],
  ['the edge of a, under a line', { x: 0, y: 800 }, 'line'],
  ['the page of a, under a note', { x: 150, y: 770 }, 'note'],
  ['the page of a, under a document card', { x: 30, y: 770 }, 'doc'],
];

test('the edge of a screen is over the screens and under the notes, cards and lines', async ({ page }) => {
  const frame = (id: string, x: number, y: number) => ({ id, path: '/', device: 'Laptop', x, y, height: 800 });
  const note = (id: string, x: number, y: number) => ({ id, x, y, runs: [{ text: id }] });
  await page.request.post('/__canvas/api/board/saved', {
    data: {
      version: 2,
      frames: [frame('f_a', 0, 0), frame('f_b', 600, 700)],
      notes: [note('n_1', 100, 760), note('n_2', 400, 300), note('n_3', 400, 1300)],
      docs: [{ id: 'd_1', x: -200, y: 740, slug: 'stacking-card', width: 260 }],
      connectors: [{ id: 'c_1', from: { item: 'n_2' }, to: { item: 'n_3' } }],
    },
  });
  await open(page);
  await page.keyboard.press('Shift+Digit1');
  await page.waitForTimeout(800);
  // The line runs down from one note to the other: where it crosses the edge is read off its path.
  const crossing = await page.locator('.connector-line').evaluate((line: SVGPathElement) => {
    for (let s = 0; s < line.getTotalLength(); s += 0.5) {
      const p = line.getPointAtLength(s);
      if (Math.abs(p.y - 800) < 0.5) return p.x;
    }
    return null;
  });
  expect(crossing).not.toBeNull();
  const table = STACKING.map(([where, at, top]): [string, { x: number; y: number }, string] =>
    where.endsWith('a line') ? [where, { x: crossing ?? 0, y: at.y }, top] : [where, at, top],
  );
  const found = await page.evaluate((points) => {
    const world = document.querySelector('.world') as HTMLElement;
    const [, tx, ty, z] = /translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([\d.]+)\)/.exec(world.style.transform) ?? [];
    const stage = (document.querySelector('.stage') as HTMLElement).getBoundingClientRect();
    const what = (el: Element | null) => {
      if (el?.closest('.device-height')) return 'edge';
      if (el?.closest('.note')) return 'note';
      if (el?.closest('.doc-card')) return 'doc';
      if (el?.closest('[data-connector]')) return 'line';
      return el?.closest('.device')?.getAttribute('data-canvas-item') ?? el?.className ?? 'nothing';
    };
    return points.map(([where, p]) => {
      const x = stage.left + Number(tx) + p.x * Number(z);
      const y = stage.top + Number(ty) + p.y * Number(z);
      return [where, what(document.elementFromPoint(x, y))];
    });
  }, table);
  expect(found).toEqual(table.map(([where, , top]) => [where, top]));
});

test('a thing dragged while the board pans under it stays under the pointer', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Shift+Digit0');
  await still(page);
  await page.keyboard.press('n');
  await page.keyboard.press('Escape');
  const note = page.locator('.note').first();
  const start = await middle(page, '.note');
  const grab = await box(page, '.note');
  const offset = { x: start.x - grab.x, y: start.y - grab.y };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 40, start.y + 30, { steps: 4 });
  // The wheel pans the board mid-drag; the note keeps its place under the pointer.
  await page.mouse.wheel(200, 0);
  await page.waitForTimeout(400);
  const under = async () => {
    const b = await box(page, '.note');
    return Math.round(Math.hypot(b.x + offset.x - (start.x + 40), b.y + offset.y - (start.y + 30)));
  };
  await expect.poll(under).toBeLessThanOrEqual(1);
  await page.mouse.move(start.x + 60, start.y + 30, { steps: 2 });
  await page.mouse.up();
  await expect.poll(() => note.evaluate((el) => (el as HTMLElement).style.transform)).not.toContain('translate(');
  const b = await box(page, '.note');
  expect(Math.round(Math.hypot(b.x + offset.x - (start.x + 60), b.y + offset.y - (start.y + 30)))).toBeLessThanOrEqual(
    1,
  );
});
