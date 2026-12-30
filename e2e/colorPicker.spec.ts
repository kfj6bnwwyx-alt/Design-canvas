import { inspectorStarted, openPicker, pickColor, screen, screenSettled, wellOf } from './helpers.ts';
import { type APIRequestContext, expect, type Locator, type Page, test } from './test.ts';

// The canvas in front of fixtures/tailwind-html: oklch.html declares a colour written in OKLCH, one in hex and one
// past sRGB, and fills a card from them.
test.use({ baseURL: 'http://localhost:4411' });

async function clear(request: APIRequestContext) {
  await request.delete('/__canvas/api/board/saved');
  const held = await request.get('/__canvas/api/edits').then((r) => r.json());
  for (const e of held) await request.post('/__canvas/api/edits/withdraw', { data: { id: e.id } });
}
test.beforeEach(({ request }) => clear(request));
test.afterEach(({ request }) => clear(request));

async function claude<T>(run: (client: import('@modelcontextprotocol/sdk/client/index.js').Client) => Promise<T>) {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4411/__canvas/mcp')));
  const out = await run(client);
  await client.close();
  return out;
}

const pendingFromClaude = () =>
  claude(async (client) => {
    const reply = await client.callTool({ name: 'get_pending_edits', arguments: {} });
    return JSON.parse((reply.content as { text: string }[])[0].text).edits;
  });

/** The board with oklch.html as its second screen, and nothing chosen: the tokens are listed. */
async function openOklch(page: Page) {
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
  await claude((client) => client.callTool({ name: 'add_screens', arguments: { pages: [{ page: '/oklch.html' }] } }));
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(screen(page, 1).locator('.oklch-card')).toBeVisible();
  await inspectorStarted(page, 1);
  await screenSettled(page, 1);
  await page.keyboard.press('Escape');
  await expect(row(page, '--clay')).toBeVisible();
}

const row = (page: Page, name: string) =>
  page.locator('.token-list li').filter({ has: page.locator('.token-name', { hasText: new RegExp(`^${name}$`) }) });

const tokenIn = (page: Page, i: number, name: string) =>
  screen(page, i)
    .locator('html')
    .evaluate((el, n) => getComputedStyle(el).getPropertyValue(n).trim(), name);

const picker = (field: Locator) => field.getByRole('dialog');
const slider = (field: Locator, name: string) => field.getByRole('slider', { name });

/** What a screen's page declares a token as, changed as hot reloading would change the source. */
const declare = (page: Page, i: number, name: string, value: string) =>
  screen(page, i)
    .locator('html')
    .evaluate(
      (_el, [n, v]) => {
        const sheet = Array.from(document.styleSheets).find((s) => s.href?.endsWith('/oklch.css'));
        const rule = Array.from(sheet?.cssRules ?? []).find(
          (r) => r instanceof CSSStyleRule && r.selectorText === ':root',
        );
        (rule as CSSStyleRule).style.setProperty(n, v);
      },
      [name, value],
    );

test('a hue dragged in the picker shows in every screen, stays in OKLCH, and is one step of undo', async ({ page }) => {
  await openOklch(page);
  const clay = row(page, '--clay');
  await openPicker(clay);
  const box = await slider(clay, 'Hue').boundingBox();
  if (!box) throw new Error('no hue slider');
  const middle = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.2, middle);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, middle, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => tokenIn(page, 1, '--clay')).toMatch(/^oklch\(72% 0\.11 2\d\d(\.\d+)?\)$/);
  const picked = await tokenIn(page, 1, '--clay');
  await expect.poll(() => tokenIn(page, 0, '--clay')).toBe(picked);
  await slider(clay, 'Hue').press('Escape');
  await expect(picker(clay)).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => tokenIn(page, 1, '--clay')).toBe('oklch(72% 0.11 75)');
  await expect(page.locator('.edit-list > li')).toHaveCount(0);
});

test('a thumb never jumps back to an in-between colour of an element’s own transition', async ({ page }) => {
  await openOklch(page);
  const card = screen(page, 1).locator('.oklch-card');
  await card.evaluate((el) => {
    (el as HTMLElement).style.transition = 'background-color 2s linear';
  });
  await card.click();
  await expect(page.locator('.sel-name')).toHaveText('div.oklch-card');
  const fill = page.locator('.field.color[title^="background-color"]');
  await openPicker(fill);
  const hue = slider(fill, 'Hue');
  // Every value the thumb is drawn at, frame by frame.
  await hue.evaluate((el: HTMLInputElement) => {
    const seen = [Number(el.value)];
    (window as { hues?: number[] }).hues = seen;
    const look = () => {
      if (Number(el.value) !== seen.at(-1)) seen.push(Number(el.value));
      requestAnimationFrame(look);
    };
    look();
  });
  const box = await hue.boundingBox();
  if (!box) throw new Error('no hue slider');
  const middle = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.3, middle);
  await page.mouse.down();
  for (let step = 1; step <= 40; step++) await page.mouse.move(box.x + box.width * (0.3 + step * 0.01), middle);
  await page.mouse.up();
  const end = Number(await hue.inputValue());
  // The page arrives at the colour, past any transition, with the thumb watched all the way.
  await expect.poll(() => card.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(`oklch(0.72 0.11 ${end})`);
  const seen = await page.evaluate(() => (window as { hues?: number[] }).hues ?? []);
  expect(seen).toEqual([...seen].sort((a, b) => a - b));
  await expect(hue).toHaveValue(String(end));
});

test('alpha set beside the well keeps the notation the colour is written in', async ({ page }) => {
  await openOklch(page);
  for (const [name, wanted] of [
    ['--clay', 'oklch(72% 0.11 75 / 0.5)'],
    ['--sea', '#1f6feb80'],
  ]) {
    const alpha = row(page, name).getByRole('textbox', { name: `${name} alpha` });
    await alpha.fill('50');
    await alpha.press('Enter');
    await expect.poll(() => tokenIn(page, 1, name)).toBe(wanted);
  }
});

test('an element filled in OKLCH is picked in OKLCH, and sent as an oklch class', async ({ page }) => {
  await openOklch(page);
  await screen(page, 1).locator('.oklch-card').click();
  await expect(page.locator('.sel-name')).toHaveText('div.oklch-card');
  const fill = page.locator('.field.color[title^="background-color"]');
  await expect(fill.locator('.color-value')).toHaveText('--clay');
  await openPicker(fill);
  await expect(fill.getByRole('combobox', { name: 'Format' })).toHaveValue('oklch');
  await slider(fill, 'Hue').press('ArrowRight');
  await expect(fill.getByRole('textbox', { name: 'Colour value' })).toHaveValue('oklch(72% 0.11 76)');
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  const [edit] = await pendingFromClaude();
  expect(edit.changes[0]).toMatchObject({ to: 'bg-[oklch(72%_0.11_76)]', fromToken: '--clay' });
});

/** --lime's chroma taken to 0.24 and sent: the edit, waiting. */
async function sendLime(page: Page) {
  await openOklch(page);
  const lime = row(page, '--lime');
  await openPicker(lime);
  for (let i = 0; i < 4; i++) await slider(lime, 'Chroma').press('ArrowRight');
  await slider(lime, 'Chroma').press('Escape');
  await expect.poll(() => tokenIn(page, 1, '--lime')).toBe('oklch(0.5 0.24 120)');
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  const [edit] = await pendingFromClaude();
  expect(edit.changes).toEqual([{ prop: '--lime', from: 'oklch(0.5 0.2 120)', to: 'oklch(0.5 0.24 120)' }]);
  return edit.id as string;
}

const applied = (page: Page, id: string) =>
  page.request.post('/__canvas/api/edits/status', { data: { id, status: 'applied' } });

test('a vivid colour is verified once the source has it', async ({ page }) => {
  test.setTimeout(60_000);
  const id = await sendLime(page);
  // Only the second screen's page declares it.
  await declare(page, 1, '--lime', 'oklch(0.5 0.24 120)');
  await applied(page, id);
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 20_000 });
});

test('a vivid colour the source never got fails, though a standard screen draws both alike', async ({ page }) => {
  test.setTimeout(60_000);
  const id = await sendLime(page);
  await applied(page, id);
  await expect(page.locator('.edit-state')).toContainText('Failed: --lime', { timeout: 25_000 });
});

test('the keyboard opens the picker, picks, undoes and leaves it, deleting nothing', async ({ page }) => {
  await openOklch(page);
  const sea = row(page, '--sea');
  await page.getByRole('searchbox', { name: 'Search tokens' }).focus();
  const focused = () => wellOf(sea).evaluate((el) => el === document.activeElement);
  for (let presses = 0; presses < 30 && !(await focused()); presses++) await page.keyboard.press('Tab');
  await expect(wellOf(sea)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(slider(sea, 'Lightness')).toBeFocused();
  await page.keyboard.press('Shift+ArrowLeft');
  await expect.poll(() => tokenIn(page, 1, '--sea')).not.toBe('#1f6feb');
  // Nothing on the board can be selected while its tokens are listed, so what the board does with ⌫ is watched: it
  // takes the key from the browser whenever it acts on it.
  await page.evaluate(() =>
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace') document.body.dataset.boardTook = String(e.defaultPrevented);
    }),
  );
  await page.keyboard.press('Backspace');
  await expect(page.locator('body')).toHaveAttribute('data-board-took', 'false');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => tokenIn(page, 1, '--sea')).toBe('#1f6feb');
  await expect(page.locator('.device')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(picker(sea)).toHaveCount(0);
  await expect(wellOf(sea)).toBeFocused();
});

test('at the panel’s narrowest, in a short window, the picker is all on screen', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 700 });
  await openOklch(page);
  await page.getByRole('separator', { name: 'Resize the panel' }).focus();
  await page.keyboard.press('Home');
  await expect.poll(async () => (await page.locator('aside.panel').boundingBox())?.width).toBe(200);
  const lime = row(page, '--lime');
  await openPicker(lime);
  const box = await picker(lime).boundingBox();
  if (!box) throw new Error('no picker');
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(1100);
  expect(box.y + box.height).toBeLessThanOrEqual(700);
  await expect(picker(lime).getByText('Too vivid for some screens')).toBeVisible();
});

test('picking from the screen is offered where the browser can', async ({ page }) => {
  await openOklch(page);
  const sea = row(page, '--sea');
  await openPicker(sea);
  await expect(picker(sea).getByRole('button', { name: 'Pick from the screen' })).toBeVisible();
});

test.describe('from the bar at the element', () => {
  test.use({ elementBar: 'on', viewport: { width: 1440, height: 900 } });

  test('the picker opens clear of the element, and picks for it', async ({ page }) => {
    await openOklch(page);
    const card = screen(page, 1).locator('.oklch-card');

    await card.click();
    await expect(page.locator('.sel-name')).toHaveText('div.oklch-card');
    const bar = page.getByRole('group', { name: 'Quick controls' });
    const fill = bar.locator('.field.color').filter({ hasText: 'Fill' });
    await openPicker(fill);
    const [dialog, element] = [await picker(fill).boundingBox(), await card.boundingBox()];
    if (!dialog || !element) throw new Error('not on screen');
    expect(dialog.y + dialog.height).toBeLessThanOrEqual(element.y);
    await picker(fill).getByRole('textbox', { name: 'Colour value' }).press('Escape');
    await pickColor(fill, 'oklch(72% 0.11 200)');
    await expect(card).toHaveCSS('background-color', 'oklch(0.72 0.11 200)');
  });
});
