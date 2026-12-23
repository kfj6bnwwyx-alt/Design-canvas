import { expect, test } from '@playwright/test';
import { bumpHeaderFont, clearBoardBeforeEach, connectClaude, open, screen } from './helpers.ts';

clearBoardBeforeEach();

test('sends edits to Claude, then withdraws one that is discarded', async ({ page }) => {
  await open(page);
  await bumpHeaderFont(page);
  const send = page.getByRole('button', { name: /^Send 1 edit to Claude$/ });
  await expect(page.locator('.edit-state')).toHaveText('Not sent');
  // The row names the element as the Design header does; the CSS path is its tooltip.
  await expect(page.locator('.edit-target .edit-name')).not.toContainText('>');
  await expect(page.locator('.edit-target')).toHaveAttribute('title', /card-header/);
  await send.click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  await expect(page.getByRole('button', { name: 'All edits sent' })).toBeDisabled();

  const held = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  expect(held).toEqual([
    expect.objectContaining({ status: 'pending', changes: [{ prop: 'font-size', from: '14px', to: '24px' }] }),
  ]);

  // Changing it again needs a resend.
  const size = page.locator('.field[title="font-size"] input');
  await size.press('ArrowUp');
  await expect(page.locator('.edit-state')).toHaveText('Changed since sent');

  await page.getByRole('button', { name: 'Discard edit' }).click();
  await expect.poll(() => page.request.get('/__canvas/api/edits').then((r) => r.json())).toEqual([]);
});

test('an edit nobody picks up for a long while is flagged, and can be sent again or withdrawn', async ({ page }) => {
  // The page's clock runs 11 minutes ahead of the server's, so what was just sent has waited past the limit.
  await page.addInitScript(() => {
    const real = Date.now;
    Date.now = () => real() + 11 * 60_000;
  });
  await open(page);
  await bumpHeaderFont(page, 0);
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  const notice = page.locator('.edit-stale');
  await expect(notice).toContainText('Claude hasn’t picked this up');

  const sentAt = () =>
    page.request.get('/__canvas/api/edits').then((r) => r.json().then((list: { sentAt: number }[]) => list[0]?.sentAt));
  const first = await sentAt();
  await notice.getByRole('button', { name: 'Send again' }).click();
  await expect.poll(sentAt).toBeGreaterThan(first);

  await notice.getByRole('button', { name: 'Withdraw' }).click();
  await expect.poll(() => page.request.get('/__canvas/api/edits').then((r) => r.json())).toEqual([]);
  await expect(page.locator('.edit-state')).toHaveText('Not sent');
  await expect(notice).toHaveCount(0);

  await page.getByRole('button', { name: 'Discard edit' }).click();
});

test('a sent edit says who is applying it, naming no session', async ({ page }) => {
  await open(page);
  await bumpHeaderFont(page, 0);
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  const state = page.locator('.edit-state');
  await expect(state).toHaveText('Waiting for Claude');

  const session = await connectClaude();
  await session.callTool({ name: 'get_pending_edits', arguments: {} });
  await expect(state).toHaveText('Being applied by a connected session');
  // A tab opened later is told too.
  await page.reload();
  await expect(state).toHaveText('Being applied by a connected session');

  await page.getByRole('button', { name: 'Discard edit' }).click();
  await expect.poll(() => page.request.get('/__canvas/api/edits').then((r) => r.json())).toEqual([]);
  await session.close();
});

test('edits survive a reload, previewed again and with their status', async ({ page }) => {
  await open(page);
  await bumpHeaderFont(page, 0);
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');

  await page.reload();
  await expect(screen(page, 0).locator('.card-header')).toHaveCSS('font-size', '24px');
  await expect(page.locator('.edit-list > li')).toHaveCount(1);
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  await expect(page.locator('.edits-earlier')).toHaveCount(0);

  await page.getByRole('button', { name: 'Discard edit' }).click();
  await expect.poll(() => page.request.get('/__canvas/api/edits').then((r) => r.json())).toEqual([]);
  await page.reload();
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
  await expect(page.locator('.edit-list > li')).toHaveCount(0);
});

test('an edit not sent yet is in the project, so another browser opens the board with it', async ({
  page,
  browser,
}) => {
  await open(page);
  await bumpHeaderFont(page, 0);
  await expect(page.locator('.edit-state')).toHaveText('Not sent');
  await expect
    .poll(() => page.request.get('/__canvas/api/edits/tracked').then((r) => r.json()))
    .toMatchObject({ edits: [{ edit: { changes: [{ prop: 'font-size', to: '24px' }] } }] });

  // Another browser: nothing of the first one's storage.
  const other = await browser.newContext();
  const second = await other.newPage();
  await open(second);
  await expect(second.locator('.edit-list > li')).toHaveCount(1);
  await expect(second.locator('.edit-state')).toHaveText('Not sent');
  await expect(screen(second, 0).locator('.card-header')).toHaveCSS('font-size', '24px');

  // Discarded there, it is gone from the project, and from the first browser when it loads again.
  await second.getByRole('button', { name: 'Discard edit' }).click();
  await expect.poll(() => page.request.get('/__canvas/api/edits/tracked').then((r) => r.json())).toBeNull();
  await other.close();
  await page.reload();
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
  await expect(page.locator('.edit-list > li')).toHaveCount(0);
});

test('the activity log shows who sent, applied and withdrew an edit', async ({ page }) => {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  await open(page);
  await bumpHeaderFont(page, 0);
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await page.getByRole('button', { name: /^Activity/ }).click();
  const newest = page.locator('.activity-list li').first();
  await expect(newest).toContainText('sent: font-size 14px → 24px');

  const [held] = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4410/__canvas/mcp')));
  await client.callTool({ name: 'mark_applied', arguments: { id: held.id, note: 'src/App.tsx:20' } });
  await client.close();
  await expect(page.locator('.activity-list li').filter({ hasText: 'Claude applied' }).first()).toContainText(
    'src/App.tsx:20',
  );

  // Clean up the shared server; withdrawing is logged too.
  await page.getByRole('button', { name: 'Discard edit' }).click();
  await expect(newest).toContainText('withdrawn');
});

test('a box can be changed beyond text and spacing: clip, size, flex, colour, opacity', async ({ page }) => {
  await open(page);
  const card = screen(page, 0).locator('.card');
  await card.locator('.card-header').click();
  await page.getByRole('button', { name: 'Select parent' }).click();
  // The panel is the header's until the screen has answered with the parent: a change made before it would go to the header.
  await expect(page.locator('.sel-name')).toHaveText('section.card');

  const field = (prop: string) => page.locator(`.field[title^="${prop}"]`);
  const clip = page.getByRole('switch', { name: 'Clip' });
  const before = await clip.isChecked();
  await clip.click();
  await expect(clip).toBeChecked({ checked: !before });
  await expect(card).toHaveCSS('overflow', before ? 'visible' : 'hidden');
  await expect(field('overflow')).toHaveClass(/is-changed/);

  const width = field('width').locator('input');
  await width.fill('400');
  await width.press('Enter');
  await expect(card).toHaveCSS('width', '400px');

  // Flex's own controls come with it.
  await expect(page.getByLabel('Direction')).toHaveCount(0);
  await page.getByLabel('Display').selectOption('flex');
  await expect(card).toHaveCSS('display', 'flex');
  await page.getByLabel('Direction').selectOption('column');
  await expect(card).toHaveCSS('flex-direction', 'column');

  await page.getByRole('textbox', { name: 'Fill' }).or(page.getByLabel('Fill')).fill('#1f6feb');
  await expect(card).toHaveCSS('background-color', 'rgb(31, 111, 235)');

  const opacity = field('opacity').locator('input');
  await opacity.fill('50');
  await opacity.press('Enter');
  await expect(card).toHaveCSS('opacity', '0.5');
  await expect(field('opacity').locator('input')).toHaveValue('50');

  const show = page.getByRole('switch', { name: 'Show', exact: true });
  await show.click();
  await expect(card).toHaveCSS('visibility', 'hidden');
  await show.click();

  // They're edits like any other, and go when it's reset.
  await expect(page.locator('.edit-list > li')).toHaveCount(1);
  await page.getByRole('button', { name: 'Reset this element' }).click();
  await expect(card).toHaveCSS('opacity', '1');
  await expect(page.locator('.edit-list > li')).toHaveCount(0);
});

test("a field keeps its unit, and a box that can't be sized says so", async ({ page }) => {
  await open(page);
  const card = screen(page, 0).locator('.card');
  await card.locator('.card-header').click();
  await page.getByRole('button', { name: 'Select parent' }).click();
  await expect(page.locator('.sel-name')).toHaveText('section.card');
  const field = (prop: string) => page.locator(`.field[title^="${prop}"]`);

  const radius = field('border-radius').locator('input');
  await radius.fill('50%');
  await radius.press('Enter');
  await expect(card).toHaveCSS('border-radius', '50%');
  await expect(radius).toHaveValue('50%');
  await radius.press('ArrowUp');
  await expect(card).toHaveCSS('border-radius', '51%');

  await expect(field('width').locator('input')).toBeEnabled();
  await page.getByLabel('Display').selectOption('inline');
  await expect(field('width').locator('input')).toBeDisabled();
  await expect(field('height').locator('input')).toBeDisabled();
  await expect(field('width')).toHaveAttribute('title', /does nothing/);

  await page.getByRole('button', { name: 'Reset this element' }).click();
  await expect(page.locator('.edit-list > li')).toHaveCount(0);
});

test("a click the page makes itself isn't selected from, and does what the page meant (Design mode)", async ({
  page,
}) => {
  await page.request.post('/__canvas/api/board/saved', {
    data: {
      version: 2,
      frames: [{ id: 'f_pop', path: '/popover.html', device: 'Laptop', x: 0, y: 0 }],
      notes: [],
      connectors: [],
    },
  });
  await page.goto('/__canvas/');
  const inner = screen(page, 0);
  await expect(inner.locator('#open')).toBeVisible();
  // The page's own script clicks its button, as a carousel does on a timer: the popover opens, nothing is selected.
  await inner.locator('#open').evaluate((el) => (el as HTMLElement).click());
  await expect(inner.locator('#sheet')).toBeVisible();
  await expect(page.locator('.sel-name')).toHaveCount(0);
  await inner.locator('#close').evaluate((el) => (el as HTMLElement).click());
  await expect(inner.locator('#sheet')).toBeHidden();

  // A person's click on the same button is the inspector's: it selects, and the page doesn't get it.
  await inner.locator('#open').click();
  await expect(page.locator('.sel-name')).toHaveText('button');
  await expect(inner.locator('#sheet')).toBeHidden();
});
