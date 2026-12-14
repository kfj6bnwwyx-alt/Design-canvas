import { expect, test } from '@playwright/test';
import { addFromMenu, clearBoardBeforeEach, connectClaude, open } from './helpers.ts';

clearBoardBeforeEach();

const boxes = (page: import('@playwright/test').Page) =>
  page.locator('.device').evaluateAll((els) =>
    els.map((el) => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return { x, y, width, height };
    }),
  );

test('Claude puts several pages on the board, clears up and lays them out to present', async ({ page }) => {
  await open(page);
  const claude = await connectClaude();
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = await claude.callTool({ name, arguments: args });
    return JSON.parse((r.content as { text: string }[])[0].text);
  };

  const { added, skipped, refused } = await call('add_screens', {
    pages: [
      { page: '/a', name: 'A' },
      { page: '/b', name: 'B' },
    ],
    devices: ['Laptop', 'Mobile'],
  });
  expect(added).toHaveLength(4);
  expect(skipped).toEqual([]);
  expect(refused).toEqual([]);
  await expect(page.locator('.device')).toHaveCount(5);

  // Asking again for a page that is there says it was skipped, and adds only the size that is new.
  const again = await call('add_screens', { pages: [{ page: '/a' }], devices: ['Laptop', 'Tablet'] });
  expect(again.added).toEqual([{ page: '/a', device: 'Tablet' }]);
  expect(again.skipped).toMatchObject([{ page: '/a', device: 'Laptop' }]);
  await expect(page.locator('.device')).toHaveCount(6);
  expect(await call('remove_screen', { page: '/a', device: 'Tablet' })).toEqual({ ok: true });
  await expect(page.locator('.device')).toHaveCount(5);
  // It's there as soon as the call comes back, for whoever asks next.
  expect(await call('list_screens', {})).toHaveLength(5);

  expect(await call('remove_screen', { page: '/' })).toEqual({ ok: true });
  await expect(page.locator('.device')).toHaveCount(4);
  expect(await call('list_screens', {})).toHaveLength(4);

  expect(await call('arrange_screens', { pages: ['/b', '/a'], hide_controls: true })).toEqual({ ok: true });
  await expect(page.locator('.app')).toHaveClass(/ui-hidden/);

  // In view, a row to a page, with the sizes in columns and the page asked for first.
  await expect(async () => {
    const [a1, a2, b1, b2] = await boxes(page);
    const viewport = page.viewportSize() ?? { width: 0, height: 0 };
    expect(Math.abs(a1.y - a2.y)).toBeLessThan(1);
    expect(Math.abs(b1.y - b2.y)).toBeLessThan(1);
    expect(b1.y + b1.height).toBeLessThan(a1.y);
    expect(Math.abs(a1.x - b1.x)).toBeLessThan(1);
    expect(a2.x).toBeGreaterThan(a1.x + a1.width);
    for (const box of [a1, a2, b1, b2]) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    }
  }).toPass({ timeout: 5000 });

  await page.keyboard.press('ControlOrMeta+\\');
  await expect(page.locator('.app')).not.toHaveClass(/ui-hidden/);
  await claude.close();
});

test('undo brings back a screen Claude took off, and the board always keeps one', async ({ page }) => {
  await open(page);
  const claude = await connectClaude();
  await claude.callTool({ name: 'add_screen', arguments: { page: '/a' } });
  await expect(page.locator('.device')).toHaveCount(2);
  await claude.callTool({ name: 'remove_screen', arguments: { page: '/a' } });
  await expect(page.locator('.device')).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.device')).toHaveCount(2);
  await expect
    .poll(async () => {
      const r = await claude.callTool({ name: 'list_screens', arguments: {} });
      return JSON.parse((r.content as { text: string }[])[0].text).length;
    })
    .toBe(2);

  await claude.callTool({ name: 'remove_screen', arguments: { page: '/a' } });
  await expect(page.locator('.device')).toHaveCount(1);
  const last = await claude.callTool({ name: 'remove_screen', arguments: { page: '/' } });
  expect(last.isError).toBe(true);
  await expect(page.locator('.device')).toHaveCount(1);
  await claude.close();
});

test('the page field suggests the pages a screen links to', async ({ page }) => {
  await open(page);
  await page.locator('.device-label').first().click();
  await expect(page.locator('#seen-pages option[value="/orders"]')).toHaveCount(1);
});

test('adds several linked pages at several sizes in one go, leaving the board where it was', async ({ page }) => {
  await open(page);
  await addFromMenu(page, 'Several pages');
  const menu = page.getByRole('dialog', { name: 'Add pages' });
  await menu.getByRole('checkbox', { name: '/orders' }).check();
  await menu.getByRole('checkbox', { name: 'Mobile' }).check();
  await menu.getByRole('button', { name: 'Add 2 screens' }).click();
  await expect(page.locator('.device')).toHaveCount(3);
  await expect(menu).toBeHidden();
  await expect(page.locator('.device-name').filter({ hasText: 'Orders' })).toHaveCount(2);

  // They share a row, to the right of what was there, and the one press takes both away again.
  await expect(async () => {
    const [first, laptop, mobile] = await boxes(page);
    expect(Math.abs(laptop.y - mobile.y)).toBeLessThan(1);
    expect(laptop.x).toBeGreaterThan(first.x + first.width);
    expect(mobile.x).toBeGreaterThan(laptop.x + laptop.width);
  }).toPass({ timeout: 5000 });
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.device')).toHaveCount(1);
});

test('Add pages also offers what the project names: its sitemap, for pages nothing links to', async ({ page }) => {
  await open(page);
  await addFromMenu(page, 'Several pages');
  const menu = page.getByRole('dialog', { name: 'Add pages' });
  // /pricing and /team are in the app's sitemap; the entry for another site and the query are left out.
  const pricing = menu.locator('label', { has: page.getByRole('checkbox', { name: /\/pricing/ }) });
  await expect(pricing.getByText('in the sitemap')).toBeVisible();
  await expect(menu.getByRole('checkbox', { name: /\/team/ })).toHaveCount(1);
  await expect(menu.getByRole('checkbox', { name: /elsewhere/ })).toHaveCount(0);
  await menu.getByRole('checkbox', { name: /\/pricing/ }).check();
  await menu.getByRole('button', { name: 'Add 1 screen' }).click();
  await expect(page.locator('.device-name').filter({ hasText: 'Pricing' })).toHaveCount(1);
});

test('list_screens gives each screen the height it has on the board, and follows it as it changes', async ({
  page,
}) => {
  await open(page);
  const claude = await connectClaude();
  const screens = async (): Promise<{ page: string; device: string; height?: number }[]> => {
    const r = await claude.callTool({ name: 'list_screens', arguments: {} });
    return JSON.parse((r.content as { text: string }[])[0].text);
  };
  const agree = async () =>
    JSON.stringify((await screens()).map((s) => s.height)) === JSON.stringify(await boardHeights());
  const boardHeights = () =>
    page
      .locator('.device')
      .evaluateAll((els) => els.map((el) => Math.round(Number.parseFloat((el as HTMLElement).style.height))));

  await expect.poll(agree).toBe(true);
  // A screen at another size has that size's height, which the page isn't fitted to yet or has been.
  await claude.callTool({ name: 'add_screen', arguments: { page: '/a', device: 'Mobile' } });
  await expect(page.locator('.device')).toHaveCount(2);
  await expect.poll(agree).toBe(true);
  const [laptop, mobile] = await screens();
  expect(laptop.height).toBeGreaterThan(0);
  expect(mobile.height).toBeGreaterThan(0);
  await claude.close();
});

test("adds a screen's page at its other sizes, then has none left to add", async ({ page }) => {
  await open(page);
  await page.locator('.device-label').first().click();
  await page.getByRole('button', { name: 'Add other sizes' }).click();
  await expect(page.locator('.device')).toHaveCount(4);
  await expect(page.getByRole('button', { name: 'Add other sizes' })).toBeHidden();
});

test('hash routes are separate pages for Claude, and a plain anchor is the same page', async ({ page }) => {
  await open(page);
  const claude = await connectClaude();
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = await claude.callTool({ name, arguments: args });
    return JSON.parse((r.content as { text: string }[])[0].text);
  };
  const { added } = await call('add_screens', { pages: [{ page: '/#/orders' }, { page: '/#/settings' }] });
  expect(added).toHaveLength(2);
  await expect(page.locator('.device')).toHaveCount(3);

  // The same route again is already there, and so is the page with an anchor on it.
  await call('add_screens', { pages: [{ page: '/#/orders' }, { page: '/#pricing' }] });
  expect(await call('list_screens', {})).toHaveLength(3);
  await expect(page.locator('.device')).toHaveCount(3);

  // Taking one route off leaves the other.
  expect(await call('remove_screen', { page: '/#/orders' })).toEqual({ ok: true });
  await expect(page.locator('.device')).toHaveCount(2);
  const left = await call('list_screens', {});
  expect(left.map((s: { page: string }) => s.page).sort()).toEqual(['/', '/#/settings']);
  await claude.close();
});

test('list_screens numbers a set of sizes, and arranging by size says it split the set', async ({ page }) => {
  await open(page);
  const claude = await connectClaude();
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = await claude.callTool({ name, arguments: args });
    return JSON.parse((r.content as { text: string }[])[0].text);
  };
  await page.locator('.device-label').first().click();
  await page.getByRole('button', { name: 'Add other sizes' }).click();
  await expect(page.locator('.device')).toHaveCount(4);
  await expect
    .poll(async () => (await call('list_screens', {})).map((s: { set?: number }) => s.set))
    .toEqual([1, 1, 1, 1]);

  const by = await call('arrange_screens', { by: 'device' });
  expect(by.ok).toBe(true);
  expect(by.note).toMatch(/^1 set of sizes was split across rows/);
  // By page keeps the set together and has nothing to say.
  expect(await call('arrange_screens', {})).toEqual({ ok: true });
  await claude.close();
});
