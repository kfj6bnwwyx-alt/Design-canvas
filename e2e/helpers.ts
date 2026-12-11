import { expect, type Page, test } from '@playwright/test';

/** The page inside screen `i` (0-based). */
export const screen = (page: Page, i: number) => page.locator('.device iframe').nth(i).contentFrame();

export async function open(page: Page) {
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
}

/** Select the card header in screen `i` and bump its font size by 10px. */
export async function bumpHeaderFont(page: Page, i = 0) {
  await screen(page, i).locator('.card-header').click();
  await expect(page.locator('.sel-name')).toHaveText('div.card-header');
  const size = page.locator('.field[title="font-size"] input');
  await size.click();
  await size.press('Shift+ArrowUp');
}

/** A thing's middle on screen. */
export async function middle(page: Page, selector: string) {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} isn't on screen`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

export async function dragTo(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
}

/** The world transform: changes whenever the canvas pans or zooms. */
export const view = (page: Page) => page.locator('.world').evaluate((el) => (el as HTMLElement).style.transform);

export async function connectClaude() {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4410/__canvas/mcp')));
  return client;
}

/** Delete every comment thread on the shared server. */
export async function clearComments(page: Page) {
  const { threads } = await page.request.get('/__canvas/api/comments').then((r) => r.json());
  for (const t of threads) await page.request.post('/__canvas/api/comments/delete', { data: { id: t.id } });
}

// The board is saved in the project, not per browser, so each test starts by clearing it.
export function clearBoardBeforeEach() {
  test.beforeEach(async ({ request }) => {
    await request.delete('/__canvas/api/board/saved');
  });
}

/** Add something from the toolbar's Add menu: several pages (which opens their list), a draft, a note or a doc. */
export async function addFromMenu(page: Page, what: 'Several pages' | 'Draft' | 'Note' | 'Doc') {
  await page.getByRole('button', { name: 'Add more' }).click();
  await page.getByRole('menuitem', { name: new RegExp(`^${what}`) }).click();
}
