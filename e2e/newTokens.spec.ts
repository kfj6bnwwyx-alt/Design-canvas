import fs from 'node:fs';
import path from 'node:path';
import { inspectorStarted, screen, screenSettled } from './helpers.ts';
import { type APIRequestContext, expect, type Page, test } from './test.ts';

// Making a colour token from the Tokens list or a field. Adding one is an edit, which Claude applies: the flows that
// follow it into the source play Claude's part on fixtures/static-edit (a static server, no live reload), and put the
// stylesheet back. The others run on fixtures/tailwind-html, which reads as a Tailwind 4 project.
const TAILWIND = 'http://localhost:4411';
const STATIC = 'http://localhost:4460';

const stylesheet = path.resolve('fixtures/static-edit/tokens.css');
const original = fs.readFileSync(stylesheet, 'utf8');

async function reset(request: APIRequestContext) {
  await request.delete('/__canvas/api/board/saved');
  const held = await request.get('/__canvas/api/edits').then((r) => r.json());
  for (const e of held) await request.post('/__canvas/api/edits/withdraw', { data: { id: e.id } });
}

test.beforeEach(async ({ request }) => {
  await reset(request);
});

test.afterEach(async ({ request }) => {
  fs.writeFileSync(stylesheet, original);
  await reset(request);
});

async function claude(base: string) {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/__canvas/mcp`)));
  return client;
}

/** The board with `pagePath` as its second screen. */
async function openWith(page: Page, base: string, pagePath: string, ready: string) {
  await page.goto(`${base}/__canvas/`);
  await expect(page.locator('.device')).toHaveCount(1);
  const client = await claude(base);
  await client.callTool({ name: 'add_screens', arguments: { pages: [{ page: pagePath }] } });
  await client.close();
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(screen(page, 1).locator(ready)).toBeVisible();
  await inspectorStarted(page, 1);
  await screenSettled(page, 1);
}

async function selectCard(page: Page, base: string, pagePath: string, selector: string) {
  await openWith(page, base, pagePath, selector);
  await screen(page, 1).locator(selector).click();
  await expect(page.locator('.sel-name')).toHaveText(`div${selector}`);
}

const form = (page: Page) => page.getByRole('dialog', { name: 'New colour token' });
const nameBox = (page: Page) => form(page).getByRole('textbox', { name: 'Name' });
const addButton = (page: Page) => form(page).getByRole('button', { name: 'Add token' });
const plus = (page: Page) => page.getByRole('button', { name: 'New colour token', exact: true });
const row = (page: Page, name: string) =>
  page.locator('.token-list li').filter({ has: page.locator('.token-name', { hasText: new RegExp(`^${name}$`) }) });
const fillToken = (page: Page) => page.getByRole('button', { name: /^Fill token,/ });
const newFromFill = async (page: Page) => {
  await fillToken(page).click();
  await page.getByRole('menuitem', { name: 'New token from this colour…' }).click();
};
const undo = (page: Page) => page.getByRole('button', { name: 'Undo', exact: true });

const rootValue = (page: Page, i: number, name: string) =>
  screen(page, i)
    .locator('html')
    .evaluate((el, n) => getComputedStyle(el).getPropertyValue(n).trim(), name);

async function addFromList(page: Page, name: string) {
  await plus(page).click();
  await nameBox(page).fill(name);
  // In the project's format, which is its stylesheet's.
  const value = await form(page).getByRole('textbox', { name: 'Colour value' }).inputValue();
  await addButton(page).click();
  await expect(row(page, name)).toBeVisible();
  return value;
}

/** Sends what's waiting and gives the edits as Claude reads them. */
async function send(page: Page, base: string, count: number) {
  await page.getByRole('button', { name: new RegExp(`^Send ${count} edits? to Claude$`) }).click();
  await expect(page.locator('.edit-state')).toHaveText(Array(count).fill('Waiting for Claude'));
  const client = await claude(base);
  const reply = await client.callTool({ name: 'get_pending_edits', arguments: {} });
  await client.close();
  return JSON.parse((reply.content as { text: string }[])[0].text).edits as { id: string }[];
}

async function applied(page: Page, base: string, edits: { id: string }[]) {
  for (const { id } of edits) {
    await page.request.post(`${base}/__canvas/api/edits/status`, { data: { id, status: 'applied' } });
  }
}

/** The stylesheet as Claude leaves it. */
const claudeWrites = (from: string, to: string) => fs.writeFileSync(stylesheet, original.replace(from, to));
const addToRoot = (value: string) => claudeWrites('--brand: #1f6feb;', `--brand: #1f6feb;\n  --clay: ${value};`);

test.describe('in the tokens list and the fields', () => {
  test.use({ baseURL: TAILWIND });

  test('the + makes a token, listed and on every screen, and it is still there after a reload', async ({ page }) => {
    await openWith(page, TAILWIND, '/bare.html', 'p');
    await page.keyboard.press('Escape');
    const value = await addFromList(page, '--color-clay');
    await expect(row(page, '--color-clay').locator('.token-new')).toHaveText('New');
    for (const i of [0, 1]) await expect.poll(() => rootValue(page, i, '--color-clay')).toBe(value);
    await expect(page.locator('.edit-list')).toContainText(`New: ${value}`);

    await page.reload();
    for (const i of [0, 1]) await expect.poll(() => rootValue(page, i, '--color-clay')).toBe(value);
    await expect(row(page, '--color-clay').locator('.token-new')).toHaveText('New');
  });

  test('a token made from a card’s fill is given to it, and one undo takes both back', async ({ page }) => {
    await selectCard(page, TAILWIND, '/fields.html', '.token-card');
    const before = await screen(page, 1)
      .locator('.token-card')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    await newFromFill(page);
    // Over the panel, and inside a field: it has a ground of its own, and its name reads as a text box.
    await expect(form(page)).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(nameBox(page)).toHaveCSS('text-align', 'left');
    await nameBox(page).fill('--color-clay');
    await addButton(page).click();
    await expect(form(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Fill token, --color-clay' })).toBeVisible();
    await expect(screen(page, 1).locator('.token-card')).toHaveCSS('background-color', before);
    await expect(page.locator('.edit-list > li')).toHaveCount(2);

    await undo(page).click();
    await expect(page.locator('.edit-list > li')).toHaveCount(0);
    await expect.poll(() => rootValue(page, 1, '--color-clay')).toBe('');
  });

  test('a name that is taken, on the page or by Tailwind, is refused', async ({ page }) => {
    await openWith(page, TAILWIND, '/bare.html', 'p');
    await page.keyboard.press('Escape');
    await plus(page).click();
    for (const [typed, reason] of [
      ['--brand', 'There is already a token called --brand.'],
      ['--color-red-500', 'Tailwind already has --color-red-500.'],
    ]) {
      await nameBox(page).fill(typed);
      await expect(form(page).locator('.new-token-problem')).toHaveText(reason);
      await expect(addButton(page)).toBeDisabled();
    }
    await nameBox(page).press('Escape');
    await expect(form(page)).toHaveCount(0);
    await expect(plus(page)).toBeFocused();
  });
});

test.describe('followed into the source', () => {
  test.use({ baseURL: STATIC });
  test.setTimeout(90_000);

  async function sendNewToken(page: Page, name = '--clay') {
    await openWith(page, STATIC, '/tokens.html', '.swatch-card');
    await page.keyboard.press('Escape');
    const value = await addFromList(page, name);
    return { value, edits: await send(page, STATIC, 1) };
  }

  test('added to :root and applied, it is verified', async ({ page }) => {
    const { value, edits } = await sendNewToken(page);
    addToRoot(value);
    await applied(page, STATIC, edits);
    await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 30_000 });
    await expect(row(page, '--clay').locator('.token-new')).toHaveCount(0);
  });

  test('added where no open page reads it, it is verified from the stylesheet, and says so', async ({ page }) => {
    const { value, edits } = await sendNewToken(page);
    claudeWrites('--spacing: 4px;', `--spacing: 4px;\n  --clay: ${value};`);
    await applied(page, STATIC, edits);
    await expect(page.locator('.edit-state')).toHaveText('Verified: Added. No open page uses it yet.', {
      timeout: 30_000,
    });
  });

  test('marked applied with nothing written, it stays applied and says it wasn’t found', async ({ page }) => {
    // A name of its own: the flow before wrote --clay, which the canvas may still hold for a few seconds.
    const { edits } = await sendNewToken(page, '--fog');
    await applied(page, STATIC, edits);
    await expect(page.locator('.edit-unchecked')).toHaveText(
      'Not found in the stylesheets the canvas reads. Open a page that uses it to check it.',
      { timeout: 30_000 },
    );
    // Applied still, as any edit held for something is: never Failed.
    await expect(page.locator('.edit-state')).toHaveText('Applied, checking…');
  });

  test('verified with no page using it, it still shows where a field is given it', async ({ page }) => {
    // A name of its own: the next flow loads while the canvas may still hold what this one wrote.
    const { value, edits } = await sendNewToken(page, '--mist');
    claudeWrites('--spacing: 4px;', `--spacing: 4px;\n  --mist: ${value};`);
    await applied(page, STATIC, edits);
    await expect(page.locator('.edit-state')).toHaveText('Verified: Added. No open page uses it yet.', {
      timeout: 30_000,
    });
    // A screen loaded again after that has it too.
    await page.reload();
    await expect(screen(page, 1).locator('.swatch-card')).toBeVisible();
    await inspectorStarted(page, 1);
    await screenSettled(page, 1);
    await screen(page, 1).locator('.swatch-card').click();
    await fillToken(page).click();
    await page.getByRole('menuitemradio', { name: /--mist/ }).click();
    const wanted = await screen(page, 1)
      .locator('body')
      .evaluate((body, color) => {
        const probe = body.appendChild(document.createElement('i'));
        probe.style.color = color;
        const computed = getComputedStyle(probe).color;
        probe.remove();
        return computed;
      }, value);
    await expect(screen(page, 1).locator('.swatch-card')).toHaveCSS('background-color', wanted);
  });

  test('undo after it is verified leaves the token, and the field’s change waits to be sent back', async ({ page }) => {
    await selectCard(page, STATIC, '/tokens.html', '.swatch-card');
    await newFromFill(page);
    await nameBox(page).fill('--clay');
    const value = await form(page).getByRole('textbox', { name: 'Colour value' }).inputValue();
    await addButton(page).click();
    await expect(page.locator('.edit-list > li')).toHaveCount(2);
    const edits = await send(page, STATIC, 2);
    fs.writeFileSync(
      stylesheet,
      original
        .replace('--brand: #1f6feb;', `--brand: #1f6feb;\n  --clay: ${value};`)
        .replace('background-color: #c96442;', 'background-color: var(--clay);'),
    );
    await applied(page, STATIC, edits);
    await expect(page.locator('.edit-state')).toHaveText(['Verified', 'Verified'], { timeout: 30_000 });

    await undo(page).click();
    await expect(page.locator('.edit-put-back')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(row(page, '--clay')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Send 1 edit to Claude$/ })).toBeEnabled();
  });
});

test.describe('from the bar at the element', () => {
  test.use({ baseURL: TAILWIND, elementBar: 'on', viewport: { width: 1280, height: 700 } });

  test('opened from the list at the narrowest panel, the form is scrolled whole into view', async ({ page }) => {
    await page.goto('/__canvas/');
    const grabber = page.getByRole('separator', { name: 'Resize the panel' });
    await grabber.focus();
    await page.keyboard.press('Home');
    await expect(grabber).toHaveAttribute('aria-valuenow', '200');
    await openWith(page, TAILWIND, '/bare.html', 'p');
    await page.keyboard.press('Escape');
    await plus(page).click();
    await expect(nameBox(page)).toBeFocused();
    await expect
      .poll(async () => {
        const box = await form(page).boundingBox();
        // A scroll lands on a fraction of a pixel.
        return !!box && box.y >= 0 && box.y + box.height < 701;
      })
      .toBe(true);
    await expect(form(page).getByRole('button', { name: 'Add token' })).toBeInViewport({ ratio: 1 });
    await expect(form(page).getByRole('button', { name: 'Cancel' })).toBeInViewport({ ratio: 1 });
  });

  test('is made with the keyboard alone, the whole form on screen beside the narrowest panel', async ({ page }) => {
    await page.goto('/__canvas/');
    const grabber = page.getByRole('separator', { name: 'Resize the panel' });
    await grabber.focus();
    await page.keyboard.press('Home');
    await expect(grabber).toHaveAttribute('aria-valuenow', '200');
    await selectCard(page, TAILWIND, '/fields.html', '.token-card');
    const bar = page.getByRole('group', { name: 'Quick controls' });
    await bar.getByRole('button', { name: /^Colour token,/ }).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('End');
    await expect(bar.getByRole('menuitem', { name: 'New token from this colour…' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(nameBox(page)).toBeFocused();
    // The bar's own fields are a few letters wide; a name is not.
    expect((await nameBox(page).boundingBox())?.width).toBeGreaterThan(150);
    const box = await form(page).boundingBox();
    expect(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 1280 && box.y + box.height <= 700).toBe(true);
    await page.keyboard.type('clay');
    await page.keyboard.press('Enter');
    await expect(form(page)).toHaveCount(0);
    await expect(bar.getByRole('button', { name: 'Colour token, --color-clay' })).toBeVisible();
  });
});
