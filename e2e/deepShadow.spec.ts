import fs from 'node:fs';
import path from 'node:path';
import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
import { inspectorStarted, screen, screenSettled } from './helpers.ts';

// An element deep inside two nested components' shadow roots (fixtures/tailwind-html/deep.html).
test.use({ baseURL: 'http://localhost:4411' });
test.setTimeout(60_000);

const source = path.resolve('fixtures/tailwind-html/deep.html');
const original = fs.readFileSync(source, 'utf8');

async function clearEdits(request: APIRequestContext) {
  const held = await request.get('/__canvas/api/edits').then((r) => r.json());
  for (const e of held) await request.post('/__canvas/api/edits/withdraw', { data: { id: e.id } });
}

test.beforeEach(async ({ request }) => {
  await request.delete('/__canvas/api/board/saved');
  await clearEdits(request);
});

test.afterEach(async ({ request }) => {
  fs.writeFileSync(source, original);
  await request.delete('/__canvas/api/board/saved');
  await clearEdits(request);
});

const row = (page: Page) => screen(page, 1).locator('.deep-row');

async function addDeepScreen(page: Page) {
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4411/__canvas/mcp')));
  await client.callTool({ name: 'add_screens', arguments: { pages: [{ page: '/deep.html' }] } });
  await client.close();
  await expect(row(page)).toBeVisible();
  await inspectorStarted(page, 1);
  await screenSettled(page, 1);
}

test('an edit on an element deep in nested shadow roots is found after a reload, and verified', async ({ page }) => {
  await addDeepScreen(page);
  await row(page).click();
  await expect(page.locator('.sel-name')).toHaveText('p.deep-row');
  const top = page.locator('.field[title^="padding-top"] input');
  await top.fill('20');
  await top.press('Enter');
  await expect(row(page)).toHaveCSS('padding-top', '20px');

  await page.reload();
  await expect(row(page)).toBeVisible();
  // The saved edit finds its element again: it is previewed on the freshly loaded page.
  await expect(row(page)).toHaveCSS('padding-top', '20px');

  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  const [held] = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  expect(held.element.selector).toContain('x-board >>> ');
  expect(held.element.selector).toContain('x-list >>> ');
  fs.writeFileSync(source, original.replace('padding-top: 12px', 'padding-top: 20px'));
  await page.request.post('/__canvas/api/edits/status', { data: { id: held.id, status: 'applied' } });
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 30_000 });
  await expect(row(page)).toHaveCSS('padding-top', '20px');
  await expect(row(page)).not.toHaveAttribute('style', /padding-top/);
});
