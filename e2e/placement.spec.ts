import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, screen } from './helpers.ts';

clearBoardBeforeEach();

// Screens the canvas places before their pages are measured are laid out again once they are (src/shell/placed.ts).

const TALL = 2000;

/** Every screen's box on the board, in the world's own px (the style the board gives it). */
const boxes = (page: Page) =>
  page.locator('.device').evaluateAll((els) =>
    els.map((el) => {
      const s = (el as HTMLElement).style;
      return {
        x: Number.parseFloat(s.left),
        y: Number.parseFloat(s.top),
        w: Number.parseFloat(s.width),
        h: Number.parseFloat(s.height),
      };
    }),
  );

/** How many pairs of screens cover each other, and how many are as tall as their tall page. */
async function state(page: Page) {
  const all = await boxes(page);
  let covering = 0;
  for (const [i, a] of all.entries()) {
    for (const b of all.slice(i + 1)) {
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) covering++;
    }
  }
  return { screens: all.length, covering, tall: all.filter((b) => b.h > TALL).length };
}

async function saveBoard(page: Page, frames: object[]) {
  await page.request.post('/__canvas/api/board/saved', { data: { version: 2, frames, notes: [], connectors: [] } });
}

async function openTall(page: Page, frames: object[]) {
  await saveBoard(page, frames);
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('.long')).toBeVisible();
  await expect.poll(async () => (await state(page)).tall).toBeGreaterThan(0);
}

test('pages added together are laid out again when they turn out tall, and undo is still one step', async ({
  page,
}) => {
  await openTall(page, [{ id: 'f_one', path: '/tall.html', device: 'Laptop', x: 0, y: 0 }]);
  await page.getByRole('button', { name: 'Add pages' }).click();
  const menu = page.getByRole('dialog', { name: 'Add pages' });
  await menu.getByRole('checkbox', { name: '/tall.html?n=1' }).check();
  await menu.getByRole('checkbox', { name: '/tall.html?n=2' }).check();
  await menu.getByRole('button', { name: 'Add 2 screens' }).click();
  await expect(page.locator('.device')).toHaveCount(3);

  // Each new page fits to its page's height, and the rows are far enough apart for it.
  await expect.poll(() => state(page)).toEqual({ screens: 3, covering: 0, tall: 3 });
  const [, second, third] = await boxes(page);
  expect(third.y).toBeGreaterThanOrEqual(second.y + second.h);

  // One undo takes the whole addition back: the laying out again was not a step of its own.
  await page.waitForTimeout(500);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.device')).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(page.locator('.device')).toHaveCount(3);
  await expect.poll(() => state(page)).toEqual({ screens: 3, covering: 0, tall: 3 });
});

test('pages added, then undone and done again before they are measured, are laid out once they are', async ({
  page,
}) => {
  await openTall(page, [{ id: 'f_one', path: '/tall.html', device: 'Laptop', x: 0, y: 0 }]);
  await page.getByRole('button', { name: 'Add pages' }).click();
  const menu = page.getByRole('dialog', { name: 'Add pages' });
  await menu.getByRole('checkbox', { name: '/tall.html?n=1' }).check();
  await menu.getByRole('checkbox', { name: '/tall.html?n=2' }).check();
  await menu.getByRole('button', { name: 'Add 2 screens' }).click();
  await expect(page.locator('.device')).toHaveCount(3);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.device')).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(page.locator('.device')).toHaveCount(3);
  await expect.poll(() => state(page)).toEqual({ screens: 3, covering: 0, tall: 3 });
});

test('a page shown at other sizes moves clear of a screen below it when it fits, and leaves that screen where it is', async ({
  page,
}) => {
  const below = { id: 'f_below', path: '/frames.html', device: 'Laptop', x: 1400, y: 1100 };
  await openTall(page, [{ id: 'f_one', path: '/tall.html', device: 'Laptop', x: 0, y: 0 }, below]);
  await page.locator('.device-label').first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Show at other sizes', exact: true }).hover();
  await page.getByRole('menuitemcheckbox', { name: 'Tablet', exact: true }).click();
  await expect(page.locator('.device')).toHaveCount(3);

  await expect.poll(() => state(page)).toEqual({ screens: 3, covering: 0, tall: 2 });
  const after = await boxes(page);
  expect(after.find((b) => b.x === below.x && b.y === below.y)).toBeTruthy();
});

test('a board opened as it was saved is not laid out again, whatever its pages measure', async ({ page }) => {
  // Two screens that cover each other, as an older board may have them: nothing moves them but their owner.
  const frames = [
    { id: 'f_one', path: '/tall.html', device: 'Laptop', x: 0, y: 0 },
    { id: 'f_two', path: '/tall.html?n=1', device: 'Laptop', x: 0, y: 988 },
  ];
  await openTall(page, frames);
  await expect.poll(() => state(page)).toMatchObject({ screens: 2, tall: 2 });
  await page.waitForTimeout(1500);
  expect((await state(page)).covering).toBe(1);
  expect((await boxes(page)).map((b) => [b.x, b.y])).toEqual([
    [0, 0],
    [0, 988],
  ]);
});

test('adding a screen beside a scatter of notes and cards keeps it near, and brings it into view', async ({ page }) => {
  const notes = Array.from({ length: 12 }, (_, i) => ({ id: `n${i}`, x: 1500 + i * 300, y: 150, runs: [] }));
  const docs = Array.from({ length: 4 }, (_, i) => ({
    id: `d${i}`,
    x: 5300 + i * 500,
    y: 100,
    slug: 'nope',
    width: 400,
  }));
  await page.request.post('/__canvas/api/board/saved', {
    data: {
      version: 2,
      frames: [{ id: 'f_one', path: '/', device: 'Laptop', x: 0, y: 0 }],
      notes,
      docs,
      connectors: [],
    },
  });
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
  await page.locator('.device').first().locator('.device-label').click();
  const stage = page.locator('main.stage');
  for (let press = 1; press <= 3; press++) {
    await page.keyboard.press('f');
    await expect(page.locator('.device')).toHaveCount(1 + press);
    // The new screen is selected, near the others, and wholly in the stage once the camera has settled.
    await expect
      .poll(async () => {
        const mine = await page.locator('.device.is-selected').boundingBox();
        const now = await stage.boundingBox();
        if (!mine || !now) return false;
        return (
          mine.x >= now.x &&
          mine.y >= now.y &&
          mine.x + mine.width <= now.x + now.width &&
          mine.y + mine.height <= now.y + now.height
        );
      })
      .toBe(true);
  }
  const all = await boxes(page);
  expect(Math.max(...all.map((b) => b.x))).toBeLessThan(3000);
  expect((await state(page)).covering).toBe(0);
});

test('a duplicate of a screen in a grid goes near it, not past the whole row, and is brought into view', async ({
  page,
}) => {
  // Two rows of four screens, as Arrange makes.
  const frames = Array.from({ length: 8 }, (_, i) => ({
    id: `g${i}`,
    path: '/',
    device: 'Laptop',
    x: (i % 4) * 1360,
    y: Math.floor(i / 4) * 900,
    height: 800,
  }));
  await saveBoard(page, frames);
  await page.goto('/__canvas/');
  await expect(page.locator('.device')).toHaveCount(8);
  // Zoom in on the first screen, so most of the board is out of view.
  await page.locator('.device-label').first().click();
  await page.keyboard.press('Shift+2');
  await page.waitForTimeout(600);
  await page.keyboard.press('ControlOrMeta+d');
  await expect(page.locator('.device')).toHaveCount(9);
  const all = await boxes(page);
  const copy = all[8];
  // By the first screen: its column, in the row below, in line with the rest.
  expect(copy.x).toBe(0);
  expect(copy.y).toBeGreaterThan(900);
  expect(copy.y).toBeLessThan(3000);
  expect((await state(page)).covering).toBe(0);
  // And in view, wholly in the stage once the camera has settled.
  const stage = page.locator('main.stage');
  await expect
    .poll(async () => {
      const mine = await page.locator('.device.is-selected').boundingBox();
      const now = await stage.boundingBox();
      if (!mine || !now) return false;
      return (
        mine.x >= now.x - 2 &&
        mine.y >= now.y - 2 &&
        mine.x + mine.width <= now.x + now.width + 2 &&
        mine.y + mine.height <= now.y + now.height + 2
      );
    })
    .toBe(true);
});

test('a duplicate of a measured-tall screen on a board small enough to be fitted whole is in view whole', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 1500 });
  const frames = [
    { id: 'a', path: '/tall.html', device: 'Mobile', x: 0, y: 0 },
    { id: 'b', path: '/', device: 'Mobile', x: 430, y: 0, height: 600 },
  ];
  await saveBoard(page, frames);
  await page.goto('/__canvas/');
  await expect(page.locator('.device')).toHaveCount(2);
  // Its page measured, so the screen is as tall as the page.
  await expect.poll(async () => (await boxes(page))[0].h).toBeGreaterThan(TALL);
  await page.locator('.device-label').first().click();
  await page.keyboard.press('ControlOrMeta+d');
  await expect(page.locator('.device')).toHaveCount(3);
  const stage = page.locator('main.stage');
  await expect
    .poll(async () => {
      const mine = await page.locator('.device.is-selected').boundingBox();
      const now = await stage.boundingBox();
      if (!mine || !now) return false;
      return mine.y >= now.y - 2 && mine.y + mine.height <= now.y + now.height + 2;
    })
    .toBe(true);
});

test('F on a screen of a tall page that lands below is brought into view for the height its page is known to have', async ({
  page,
}) => {
  // Notes fill the row to its right, so the copy goes below.
  const notes = Array.from({ length: 16 }, (_, i) => ({
    id: `n${i}`,
    x: 430 + i * 320,
    y: 0,
    runs: [{ text: `note ${i}` }],
  }));
  await page.request.post('/__canvas/api/board/saved', {
    data: {
      version: 2,
      frames: [{ id: 'a', path: '/tall.html', device: 'Mobile', x: 0, y: 0 }],
      notes,
      connectors: [],
    },
  });
  await page.goto('/__canvas/');
  await expect(page.locator('.device')).toHaveCount(1);
  await expect.poll(async () => (await boxes(page))[0].h).toBeGreaterThan(TALL);
  const known = (await boxes(page))[0].h;
  await page.locator('.device-label').first().click();
  // Held, the copy's page isn't measured: it is drawn at its device's height, and what is in view is what was asked for.
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/tall.html*', async (route) => {
    await held;
    await route.continue();
  });
  await page.keyboard.press('f');
  await expect(page.locator('.device')).toHaveCount(2);
  const top = await page
    .locator('.device.is-selected')
    .evaluate((el) => Number.parseFloat((el as HTMLElement).style.top));
  const inView = () =>
    page.evaluate(
      ([y0, y1]) => {
        const world = (document.querySelector('.world') as HTMLElement).style.transform;
        const m = world.match(/translate\(([-\d.e]+)px, ([-\d.e]+)px\) scale\(([-\d.e]+)\)/);
        const stage = document.querySelector('main.stage')?.getBoundingClientRect();
        if (!m || !stage) return false;
        const [ty, z] = [Number(m[2]), Number(m[3])];
        return y0 >= (stage.top - stage.top - ty) / z - 1 && y1 <= (stage.height - ty) / z + 1;
      },
      [top, top + known],
    );
  await expect.poll(inView).toBe(true);
  release();
});
