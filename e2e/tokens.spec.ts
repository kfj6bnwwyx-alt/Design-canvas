import { expect, type Page, test } from '@playwright/test';

// The canvas in front of fixtures/tailwind-html, whose pages declare design tokens in tokens.css.
test.use({ baseURL: 'http://localhost:4411' });

const screen = (page: Page, i: number) => page.locator('.device iframe').nth(i).contentFrame();

test.beforeEach(async ({ request }) => {
  await request.delete('/__canvas/api/board/saved');
  const held = await request.get('/__canvas/api/edits').then((r) => r.json());
  for (const e of held) await request.post('/__canvas/api/edits/withdraw', { data: { id: e.id } });
});

/** What a screen computes for a custom property on its root. */
const tokenIn = (page: Page, i: number, name: string) =>
  screen(page, i)
    .locator('html')
    .evaluate((el, n) => getComputedStyle(el).getPropertyValue(n).trim(), name);

const row = (page: Page, name: string) => page.locator('.token-list li').filter({ hasText: name });

/** The board with the page at two sizes, so screens of different devices, and the tokens listed. */
async function openTwoSizes(page: Page) {
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
  await page.locator('.device-label').first().click();
  await page.getByRole('button', { name: 'Add other sizes' }).click();
  await expect(page.locator('.device')).toHaveCount(4);
  await expect(screen(page, 1).locator('.card-header')).toBeVisible();
  // Nothing chosen: the Design panel lists the tokens.
  await page.keyboard.press('Escape');
  await expect(page.locator('.tokens')).toBeVisible();
}

const setBrand = (page: Page, hex: string) => row(page, '--brand').locator('input[type="color"]').fill(hex);

test('lists the page’s tokens in groups, leaving out a component’s own', async ({ page }) => {
  await openTwoSizes(page);
  await expect(page.locator('.tokens-group')).toHaveText(['Colours', 'Sizes', 'Other']);
  for (const name of ['--brand', '--card-radius', '--card-pad', '--font-display', '--card-shadow']) {
    await expect(row(page, name)).toBeVisible();
  }
  await expect(row(page, '--local')).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Search tokens' }).fill('radius');
  await expect(page.locator('.token-list li')).toHaveCount(1);
});

test('a colour token changes in screens of different devices, survives a reload, and undo takes it back', async ({
  page,
}) => {
  await openTwoSizes(page);
  await setBrand(page, '#ff0000');
  for (const i of [0, 1, 2, 3]) await expect.poll(() => tokenIn(page, i, '--brand')).toBe('#ff0000');
  await expect(page.locator('.edit-list > li')).toHaveCount(1);
  await expect(page.locator('.edit-target .edit-name')).toHaveText('--brand');

  // The edit is kept in the project, so a reload shows it again, in the panel and in the screens.
  await expect(page.getByRole('button', { name: /^Send 1 edit to Claude$/ })).toBeEnabled();
  await page.reload();
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
  await expect(page.locator('.edit-list > li')).toHaveCount(1);
  for (const i of [0, 1]) await expect.poll(() => tokenIn(page, i, '--brand')).toBe('#ff0000');

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  for (const i of [0, 1, 2, 3]) await expect.poll(() => tokenIn(page, i, '--brand')).toBe('#1f6feb');
  await expect(page.locator('.edit-list > li')).toHaveCount(0);
});

/** Change the `:root` rule of tokens.css in the page, as the source change would once the page picks it up. */
function declareBrand(_html: HTMLElement, value: string) {
  const sheet = Array.from(document.styleSheets).find((s) => s.href?.endsWith('/tokens.css'));
  const rules = Array.from(sheet?.cssRules ?? []).filter((r): r is CSSStyleRule => r instanceof CSSStyleRule);
  rules.find((r) => r.selectorText === ':root')?.style.setProperty('--brand', value);
}

async function pendingFromClaude() {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4411/__canvas/mcp')));
  const reply = await client.callTool({ name: 'get_pending_edits', arguments: {} });
  await client.close();
  return JSON.parse((reply.content as { text: string }[])[0].text);
}

test('sending gives Claude the token’s name, values and file, then verifies once the source has the value', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openTwoSizes(page);
  await setBrand(page, '#ff0000');
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');

  const { edits } = await pendingFromClaude();
  expect(edits).toEqual([
    expect.objectContaining({
      token: { name: '--brand', declaredIn: ['tokens.css'] },
      changes: [{ prop: '--brand', from: '#1f6feb', to: '#ff0000' }],
    }),
  ]);
  expect(edits[0].element).toBeUndefined();

  // The source change, as HMR would deliver it: the declaration itself now holds the value.
  for (const i of [0, 1, 2, 3]) await screen(page, i).locator('html').evaluate(declareBrand, '#ff0000');
  await page.request.post('/__canvas/api/edits/status', { data: { id: edits[0].id, status: 'applied' } });
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 20_000 });
  for (const i of [0, 1]) expect(await tokenIn(page, i, '--brand')).toBe('#ff0000');
  await page.getByRole('button', { name: 'Discard edit' }).click();
});
