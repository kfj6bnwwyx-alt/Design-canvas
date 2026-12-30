import fs from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { inspectorStarted, screen } from './helpers.ts';
import { barOff, expect, type Page, test } from './test.ts';

// The canvas in front of fixtures/param-routes, whose code names /orders/:id: /orders/1 and /orders/2 are one page for
// edits, and /orders/new is another. Its pages load a changed stylesheet only when they load again.
test.use({ baseURL: 'http://localhost:4492' });
test.setTimeout(60_000);

const stylesheet = path.resolve('fixtures/param-routes/style.css');
const original = fs.readFileSync(stylesheet, 'utf8');

// Read as text by the canvas, never loaded: a test may write it so that it can't be read.
const routes = path.resolve('fixtures/param-routes/src/routes.js');
const routesOriginal = fs.readFileSync(routes, 'utf8');
const setting = path.resolve('fixtures/param-routes/.canvas/routes.json');

test.beforeEach(async ({ request }) => {
  fs.rmSync(setting, { force: true });
  await request.delete('/__canvas/api/board/saved');
});

test.afterEach(async ({ request }) => {
  fs.writeFileSync(stylesheet, original);
  fs.writeFileSync(routes, routesOriginal);
  fs.rmSync(setting, { force: true });
  const held = await request.get('/__canvas/api/edits').then((r) => r.json());
  for (const e of held) await request.post('/__canvas/api/edits/withdraw', { data: { id: e.id } });
});

/** A board with a phone-sized screen on each of these pages, all of them drawn. */
async function openScreens(page: Page, paths: string[]) {
  const frames = paths.map((path, i) => ({ id: `f${i}`, path, device: 'Mobile', x: i * 520, y: 0 }));
  await page.request.post('/__canvas/api/board/saved', { data: { version: 2, frames, notes: [], connectors: [] } });
  await page.goto('/__canvas/');
  for (const i of paths.keys()) {
    await expect(screen(page, i).locator('.title')).toBeVisible();
    await inspectorStarted(page, i);
  }
}

const title = (page: Page, i: number) => screen(page, i).locator('.title');
const row = (page: Page) => page.locator('.edit-list > li');

async function setPaddingTop(page: Page, value: string) {
  const top = page.locator('.field[title^="padding-top"] input');
  await top.fill(value);
  await top.press('Enter');
}

/** The title's padding on screen 0, from 12 to 20. */
async function editTitle(page: Page) {
  await title(page, 0).click();
  await expect(page.locator('.sel-name')).toHaveText('h1.title');
  await setPaddingTop(page, '20');
  await expect(title(page, 0)).toHaveCSS('padding-top', '20px');
}

async function sendEdit(page: Page) {
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  const [held] = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  return held;
}

const claudeSaysApplied = (page: Page, id: string) =>
  page.request.post('/__canvas/api/edits/status', { data: { id, status: 'applied' } });

test('an edit on one order shows on the others, is one edit, and is verified on both', async ({ page }) => {
  await openScreens(page, ['/orders/1', '/orders/2', '/orders/new']);
  await editTitle(page);
  await expect(title(page, 1)).toHaveCSS('padding-top', '20px');
  await expect(title(page, 2)).toHaveCSS('padding-top', '12px');
  await expect(row(page).locator('.edit-route')).toHaveText('Route /orders/:id · made on /orders/1');

  // Changed from the other order, it's the same edit.
  await title(page, 1).click();
  await expect(page.locator('.field[title^="padding-top"] input')).toHaveValue('20');
  await setPaddingTop(page, '24');
  await expect(title(page, 0)).toHaveCSS('padding-top', '24px');
  await expect(row(page)).toHaveCount(1);

  const held = await sendEdit(page);
  expect(held.element).toMatchObject({ page: '/orders/1', route: '/orders/:id', alsoOn: ['/orders/2'] });

  fs.writeFileSync(stylesheet, original.replace('padding-top: 12px', 'padding-top: 24px'));
  await claudeSaysApplied(page, held.id);
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 30_000 });
  await expect(row(page)).toContainText('Also shows on /orders/2.');
  // From the file each page loaded again, not from a preview.
  for (const i of [0, 1]) {
    await expect(title(page, i)).toHaveCSS('padding-top', '24px');
    await expect(title(page, i)).not.toHaveAttribute('style', /padding-top/);
  }
});

test('a row only one order has is said to be missing from the other, and is no failure', async ({ page }) => {
  await openScreens(page, ['/orders/2', '/orders/1']);
  await screen(page, 0).locator('.row').nth(2).click();
  await expect(page.locator('.sel-name')).toHaveText('li.row');
  await setPaddingTop(page, '14');
  await expect(row(page)).toContainText('Not on /orders/1: no element like it there.', { timeout: 20_000 });
  await expect(row(page).locator('.edit-detached')).toHaveCount(0);

  const held = await sendEdit(page);
  expect(held.element).not.toHaveProperty('alsoOn');
  fs.writeFileSync(stylesheet, original.replace('padding-top: 8px', 'padding-top: 14px'));
  await claudeSaysApplied(page, held.id);
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 30_000 });
  await expect(row(page)).toContainText('Not on /orders/1: no element like it there.');
});

test('a page that goes to another order by a link in it gets the edit there too', async ({ page }) => {
  await openScreens(page, ['/orders/1']);
  await editTitle(page);
  await page.getByRole('radio', { name: 'Interact' }).click();
  await screen(page, 0).getByRole('link', { name: 'Next order' }).click();
  await expect(title(page, 0)).toHaveText('Order #2');
  await expect(title(page, 0)).toHaveCSS('padding-top', '20px');
  await expect(row(page).locator('.edit-route')).toHaveText('Route /orders/:id · made on /orders/1');
});

test('an order still open verifies an edit whose own page is not', async ({ page }) => {
  await openScreens(page, ['/orders/1', '/orders/2']);
  await editTitle(page);
  const held = await sendEdit(page);
  // The screen it was made on goes elsewhere.
  await page.keyboard.press('Escape');
  await page.locator('.device-label').first().click();
  const path = page.getByRole('combobox', { name: 'Page path' });
  await path.fill('/orders/new');
  await path.press('Enter');
  await expect(title(page, 0)).toHaveText('New order');
  fs.writeFileSync(stylesheet, original.replace('padding-top: 12px', 'padding-top: 20px'));
  await claudeSaysApplied(page, held.id);
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 30_000 });
  await expect(title(page, 1)).not.toHaveAttribute('style', /padding-top/);
});

test("the screen's panel says the route and how many screens share its edits", async ({ page }) => {
  await openScreens(page, ['/orders/1', '/orders/2', '/orders/new']);
  await page.locator('.device-label').first().click();
  const said = page.getByText('Route /orders/:id · edits are shared with 1 other screen');
  await expect(said).toBeVisible();
  await page.locator('.device-label').nth(2).click();
  await expect(said).toHaveCount(0);
});

test('a route can be kept apart from its line in the panel, and shared again', async ({ page }) => {
  await openScreens(page, ['/orders/1', '/orders/2']);
  await editTitle(page);
  await expect(title(page, 1)).toHaveCSS('padding-top', '20px');
  await page.keyboard.press('Escape');
  await page.locator('.device-label').first().click();
  const shared = page.getByRole('switch', { name: 'Edits apply to every /orders/:id page' });
  await expect(shared).toBeChecked();
  await shared.click();
  await expect(shared).not.toBeChecked();
  await expect(page.getByText('Route /orders/:id · each page has its own edits')).toBeVisible();
  // The other order goes back to how it's written; the one the edit was made on keeps it.
  await expect(title(page, 1)).toHaveCSS('padding-top', '12px');
  await expect(title(page, 0)).toHaveCSS('padding-top', '20px');
  expect(JSON.parse(fs.readFileSync(setting, 'utf8'))).toEqual({ apart: ['/orders/:id'], same: [] });

  // It holds for the next time the board opens, and the file changed by hand is followed.
  await page.reload();
  await page.locator('.device-label').first().click();
  await expect(shared).not.toBeChecked();
  await expect(title(page, 1)).toHaveCSS('padding-top', '12px');
  fs.writeFileSync(setting, '{}');
  await expect(shared).toBeChecked();
  await expect(title(page, 1)).toHaveCSS('padding-top', '20px');
});

test("where the routes can't be read, two pages are one route once the person says so", async ({ page }) => {
  // A router with a base path isn't read: its routes would be listed at addresses they don't have.
  fs.writeFileSync(routes, routesOriginal.replace(']);', "], { basename: '/' });"));
  await openScreens(page, ['/orders/1', '/orders/2']);
  await editTitle(page);
  await page.keyboard.press('Escape');
  await page.locator('.device-label').first().click();
  const offer = page.getByRole('button', { name: 'Same route as /orders/2?' });
  await expect(offer).toBeVisible();
  // Asking changes nothing.
  await expect(title(page, 1)).toHaveCSS('padding-top', '12px');
  expect(fs.existsSync(setting)).toBe(false);

  await offer.click();
  await expect(title(page, 1)).toHaveCSS('padding-top', '20px');
  await expect(offer).toHaveCount(0);
  await expect(page.getByRole('switch', { name: 'Edits apply to every /orders/:id page' })).toBeChecked();
  expect(JSON.parse(fs.readFileSync(setting, 'utf8'))).toEqual({ apart: [], same: ['/orders/:id'] });
});

/** What Claude is answered by one of the canvas's tools. */
async function askTool(name: string, args: Record<string, unknown> = {}) {
  const claude = new Client({ name: 'e2e', version: '1.0.0' });
  await claude.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4492/__canvas/mcp')));
  const r = await claude.callTool({ name, arguments: args });
  await claude.close();
  return r.content as { type: string; text: string }[];
}

test('an edit says how many are like its element with each route counted once, and screens name theirs', async ({
  page,
}) => {
  await openScreens(page, ['/orders/1', '/orders/2', '/orders/new']);
  await title(page, 0).click();
  await page.getByRole('switch', { name: /Show similar/ }).click();
  // Every screen is still listed by itself: one other title on each of the other two.
  await expect(page.locator('.similar-screens .similar-count')).toHaveText(['0', '1', '1']);
  await expect(page.locator('.similar-status')).toHaveCount(0);
  await setPaddingTop(page, '20');
  const held = await sendEdit(page);
  // The two orders are one component's page: one title there, and one on /orders/new.
  expect(held.similar).toEqual({ count: 2, screens: 3 });

  const screens = JSON.parse((await askTool('list_screens'))[0].text) as { page: string; route?: string }[];
  expect(screens.map((s) => [s.page, s.route])).toEqual([
    ['/orders/1', '/orders/:id'],
    ['/orders/2', '/orders/:id'],
    ['/orders/new', undefined],
  ]);
});

/** The project's saved edits: the page each was made on, and the props it changes. */
async function savedEdits(page: Page) {
  const held = await page.request.get('/__canvas/api/edits/tracked').then((r) => r.json());
  return (held?.edits ?? []).map((t: { edit: { element: { page: string }; changes: { prop: string }[] } }) => [
    t.edit.element.page,
    ...t.edit.changes.map((c) => c.prop).sort(),
  ]);
}

test("a picture of one order wears the edit waiting on another, and a page off the route doesn't", async ({ page }) => {
  // Three pictures, each in a browser started for it: 3 s apiece at best, and over 15 on a busy machine.
  test.setTimeout(150_000);
  await openScreens(page, ['/orders/1', '/orders/2']);
  await editTitle(page);
  // Claude is shown what the project holds.
  await expect.poll(() => savedEdits(page)).toEqual([['/orders/1', 'padding-top']]);
  const picture = async (at: string, edits: boolean) => {
    const parts = (await askTool('screenshot_page', { page: at, device: 'Mobile', edits })) as {
      type: string;
      text?: string;
      data?: string;
    }[];
    return {
      said: parts.map((p) => p.text ?? '').join(' '),
      image: parts.find((p) => p.type === 'image')?.data,
    };
  };
  const [worn, plain] = [await picture('/orders/2', true), await picture('/orders/2', false)];
  expect(worn.said).toContain('wears 1 edit waiting');
  expect(worn.image).toBeTruthy();
  expect(worn.image).not.toBe(plain.image);
  expect((await picture('/orders/new', true)).said).not.toContain('wears');
});

test('edits made in two browsers on two orders, at the same time, are one edit of the page they share', async ({
  page,
  browser,
}) => {
  await openScreens(page, ['/orders/1', '/orders/2']);
  const context = await browser.newContext({ baseURL: 'http://localhost:4492' });
  await barOff(context);
  const other = await context.newPage();
  // This one is never told of anything: it learns of the other's edit as its own save is held back.
  await other.route('**/__canvas/api/events*', (route) => route.abort());
  await other.goto('/__canvas/');
  await expect(title(other, 1)).toBeVisible();
  await inspectorStarted(other, 1);

  await editTitle(page);
  await expect.poll(() => savedEdits(page)).toEqual([['/orders/1', 'padding-top']]);
  await expect(row(other)).toHaveCount(0);

  await title(other, 1).click();
  const bottom = other.locator('.field[title^="padding-bottom"] input');
  await bottom.fill('28');
  await bottom.press('Enter');
  await expect.poll(() => savedEdits(page)).toEqual([['/orders/1', 'padding-bottom', 'padding-top']]);
  for (const tab of [page, other]) {
    await expect(row(tab)).toHaveCount(1);
    for (const i of [0, 1]) {
      await expect(title(tab, i)).toHaveCSS('padding-top', '20px');
      await expect(title(tab, i)).toHaveCSS('padding-bottom', '28px');
    }
  }
  await context.close();
});
