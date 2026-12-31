import fs from 'node:fs/promises';
import { pickColor, wellOf } from './helpers.ts';
import { type APIRequestContext, expect, type Page, test } from './test.ts';

// The canvas in front of fixtures/tailwind-html, whose pages declare design tokens in tokens.css.
test.use({ baseURL: 'http://localhost:4411' });

const screen = (page: Page, i: number) => page.locator('.device iframe').nth(i).contentFrame();

async function clearEdits(request: APIRequestContext) {
  const held = await request.get('/__canvas/api/edits').then((r) => r.json());
  for (const e of held) await request.post('/__canvas/api/edits/withdraw', { data: { id: e.id } });
}

test.beforeEach(async ({ request }) => {
  await request.delete('/__canvas/api/board/saved');
  await clearEdits(request);
});

// A token edit sent and verified stays on the server, and the other specs on this project count the edits they see.
test.afterEach(async ({ request }) => {
  await clearEdits(request);
});

/** What a screen computes for a custom property on its root. */
const tokenIn = (page: Page, i: number, name: string) =>
  screen(page, i)
    .locator('html')
    .evaluate((el, n) => getComputedStyle(el).getPropertyValue(n).trim(), name);

const row = (page: Page, name: string) =>
  page.locator('.token-list li').filter({ has: page.locator('.token-name', { hasText: new RegExp(`^${name}$`) }) });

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

const setBrand = (page: Page, hex: string) => pickColor(row(page, '--brand'), hex);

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

// A dev server (Vite) puts a page's styles in from a script that arrives after the inspector has started, so a read
// at the start finds none: the panel waits for the page to load (late.html's script takes 0.7 s).
test('lists the tokens of a page whose styles a script puts in while it is loading', async ({ page }) => {
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4411/__canvas/mcp')));
  await client.callTool({ name: 'add_screens', arguments: { pages: [{ page: '/late.html' }] } });
  await client.close();
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(screen(page, 1).locator('.late-note')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(row(page, '--late-brand')).toBeVisible();
  await expect(row(page, '--brand')).toBeVisible();
});

test('a colour token changes in screens of different devices, survives a reload, and discarding it takes it back', async ({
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

  // Undo after a reload is not promised (the history starts over, and an edit already loaded is where it starts), so discard it.
  await page.getByRole('button', { name: 'Discard edit' }).click();
  for (const i of [0, 1]) await expect.poll(() => tokenIn(page, i, '--brand')).toBe('#1f6feb');
  await expect(page.locator('.edit-list > li')).toHaveCount(0);
});

/** The board with `path` added as its second screen, and the tokens listed. */
async function openWith(page: Page, path: string, ready: string) {
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4411/__canvas/mcp')));
  await client.callTool({ name: 'add_screens', arguments: { pages: [{ page: path }] } });
  await client.close();
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(screen(page, 1).locator(ready)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.tokens')).toBeVisible();
}

test('a named colour and a triplet the page wraps are colours, and a triplet is edited as one', async ({ page }) => {
  await openWith(page, '/colors.html', '.swatch');
  // The name is a colour the browser resolves, shown as written and painted as what it comes to.
  await expect(row(page, '--accent').locator('.color-value')).toHaveText('rebeccapurple');
  await expect(wellOf(row(page, '--accent'))).toHaveAccessibleName('--accent colour, #663399');
  // A triplet used as `hsl(var(--x) / .9)`, `rgb(var(--x))` and `oklch(var(--x))` is one, shown as written.
  await expect(row(page, '--primary').locator('.color-value')).toHaveText('222 47% 11%');
  await expect(wellOf(row(page, '--primary'))).toHaveAccessibleName('--primary colour, #0f1729');
  await expect(wellOf(row(page, '--edge'))).toHaveAccessibleName('--edge colour, #228b22');
  await expect(wellOf(row(page, '--ink'))).toHaveCount(1);
  // Three numbers the page never wraps are not a colour.
  await expect(wellOf(row(page, '--ratio'))).toHaveCount(0);

  // Picking writes the triplet form back, for the function the page uses, in every screen.
  await pickColor(row(page, '--primary'), '#ff0000');
  await expect.poll(() => tokenIn(page, 1, '--primary')).toBe('0 100% 50%');
  await pickColor(row(page, '--edge'), '#0000ff');
  await expect.poll(() => tokenIn(page, 1, '--edge')).toBe('0, 0, 255');
  await pickColor(row(page, '--accent'), '#00ff00');
  await expect.poll(() => tokenIn(page, 1, '--accent')).toBe('#00ff00');
  await expect(page.locator('.edit-list > li')).toHaveCount(3);
  // The triplet's panel row has no alpha: a triplet holds none.
  await expect(row(page, '--primary').locator('input[aria-label$="alpha"]')).toBeDisabled();
});

test('undo takes a token change back in every screen', async ({ page }) => {
  await openTwoSizes(page);
  await page.getByRole('heading', { name: /^Tokens/ }).click();
  await setBrand(page, '#ff0000');
  for (const i of [0, 1, 2, 3]) await expect.poll(() => tokenIn(page, i, '--brand')).toBe('#ff0000');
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

const sendOne = async (page: Page) => {
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  return (await pendingFromClaude()).edits[0];
};

const applied = (page: Page, id: string) =>
  page.request.post('/__canvas/api/edits/status', { data: { id, status: 'applied' } });

test('a value with a bracket left open is refused with its reason and never shown, tracked or sent', async ({
  page,
}) => {
  await openTwoSizes(page);
  await setBrand(page, '#ff0000');
  const stack = page.getByRole('textbox', { name: '--font-display' });
  await stack.fill('calc(1px');
  await stack.press('Enter');
  await expect(page.locator('.token-problem')).toHaveText('A bracket or quote isn’t closed.');
  // Only the colour edit is there, and it is still showing: a later token is never swallowed by a broken one.
  await expect(page.locator('.edit-list > li')).toHaveCount(1);
  for (const i of [0, 1]) await expect.poll(() => tokenIn(page, i, '--brand')).toBe('#ff0000');
  await expect.poll(() => tokenIn(page, 0, '--font-display')).toBe('Georgia, serif');
  await stack.fill('Verdana, sans-serif');
  await stack.press('Enter');
  await expect(page.locator('.token-problem')).toHaveCount(0);
  await expect.poll(() => tokenIn(page, 1, '--font-display')).toBe('Verdana, sans-serif');
  await expect(page.locator('.edit-list > li')).toHaveCount(2);
});

/** The page drops the canvas's sheet, as a framework that sets its own `adoptedStyleSheets` does. */
const dropSheets = (page: Page, i: number) =>
  screen(page, i)
    .locator('html')
    .evaluate(() => {
      document.adoptedStyleSheets = [];
    });

test('a page that replaces its adopted stylesheets does not lose the preview', async ({ page }) => {
  await openTwoSizes(page);
  await setBrand(page, '#ff0000');
  await expect.poll(() => tokenIn(page, 0, '--brand')).toBe('#ff0000');
  await dropSheets(page, 0);
  await expect.poll(() => tokenIn(page, 0, '--brand')).toBe('#1f6feb');
  // As the pointer comes over the page, the canvas puts its sheet back.
  await screen(page, 0).locator('.card-header').hover();
  await expect.poll(() => tokenIn(page, 0, '--brand')).toBe('#ff0000');
});

test('a pointer resting on the page gets the preview back when it moves, though it never left the element', async ({
  page,
}) => {
  await openTwoSizes(page);
  await setBrand(page, '#ff0000');
  await expect.poll(() => tokenIn(page, 0, '--brand')).toBe('#ff0000');
  const header = screen(page, 0).locator('.card-header');
  await header.hover();
  await dropSheets(page, 0);
  await expect.poll(() => tokenIn(page, 0, '--brand')).toBe('#1f6feb');
  // Within the same element no `pointerover` comes, only moves.
  const box = await header.boundingBox();
  if (!box) throw new Error('the header has no box');
  await page.mouse.move(box.x + box.width / 2 + 3, box.y + box.height / 2 + 1);
  await expect.poll(() => tokenIn(page, 0, '--brand')).toBe('#ff0000');
});

test('a page that drops the preview just after the pointer came over gets it back within a moment', async ({
  page,
}) => {
  await openTwoSizes(page);
  await setBrand(page, '#ff0000');
  await expect.poll(() => tokenIn(page, 0, '--brand')).toBe('#ff0000');
  // The first `pointerover` puts the sheet back and starts the throttle; the page drops it again inside the window
  // and the pointer comes over once more, which the throttle holds back. All in one task, so no clock is involved.
  await screen(page, 0)
    .locator('.card-header')
    .evaluate((el) => {
      el.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
      document.adoptedStyleSheets = [];
      el.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    });
  await expect.poll(() => tokenIn(page, 0, '--brand')).toBe('#ff0000');
});

test('a token declared as a reference is sent as the declaration says, with what it showed beside it', async ({
  page,
}) => {
  await openTwoSizes(page);
  await pickColor(row(page, '--link'), '#00ff00');
  const edit = await sendOne(page);
  expect(edit.token).toEqual({ name: '--link', declaredIn: ['tokens.css'], computed: '#1f6feb' });
  expect(edit.changes).toEqual([{ prop: '--link', from: 'var(--brand)', to: '#00ff00' }]);
});

test('redo puts a token back after undo', async ({ page }) => {
  await openTwoSizes(page);
  // A press ends the step the board was in, as a person's click on the panel would, so the token is a step of its own.
  await page.getByRole('heading', { name: /^Tokens/ }).click();
  await setBrand(page, '#ff0000');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(() => tokenIn(page, 1, '--brand')).toBe('#1f6feb');
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  for (const i of [0, 1, 2, 3]) await expect.poll(() => tokenIn(page, i, '--brand')).toBe('#ff0000');
  await expect(page.locator('.edit-list > li')).toHaveCount(1);
});

test('an apply that left the source unchanged fails with the difference and shows the preview again', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openTwoSizes(page);
  await setBrand(page, '#ff0000');
  const edit = await sendOne(page);
  await applied(page, edit.id);
  await expect(page.locator('.edit-state')).toHaveText(
    'Failed: --brand: wanted #ff0000, got #1f6feb (the page was reloaded after the apply and still shows this)',
    {
      timeout: 25_000,
    },
  );
  for (const i of [0, 1]) await expect.poll(() => tokenIn(page, i, '--brand')).toBe('#ff0000');
  await expect(page.getByRole('button', { name: /^Send 1 edit to Claude$/ })).toBeEnabled();
});

test('a change after a verified one starts from what the page now declares, and a change back is not dropped', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openTwoSizes(page);
  await setBrand(page, '#ff0000');
  const first = await sendOne(page);
  for (const i of [0, 1, 2, 3]) await screen(page, i).locator('html').evaluate(declareBrand, '#ff0000');
  await applied(page, first.id);
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 20_000 });

  // Source holds #ff0000 now. Back to the original is a change, not nothing.
  await setBrand(page, '#1f6feb');
  await expect(page.locator('.edit-state')).toHaveText('Changed since sent');
  const next = await sendOne(page);
  expect(next.id).toBe(first.id);
  expect(next.changes).toEqual([{ prop: '--brand', from: '#ff0000', to: '#1f6feb' }]);
});

test('a screen whose page does not declare the token is not asked, so it never fails the edit', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4411/__canvas/mcp')));
  await client.callTool({ name: 'add_screens', arguments: { pages: [{ page: '/bare.html' }] } });
  await client.close();
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(screen(page, 1).locator('p')).toBeVisible();
  await page.keyboard.press('Escape');
  await setBrand(page, '#ff0000');
  const edit = await sendOne(page);
  await screen(page, 0).locator('html').evaluate(declareBrand, '#ff0000');
  await applied(page, edit.id);
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 20_000 });
});

test('an applied token edit with no screen that declares the token says why it is not being checked', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4411/__canvas/mcp')));
  await client.callTool({ name: 'add_screens', arguments: { pages: [{ page: '/bare.html' }] } });
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(screen(page, 1).locator('p')).toBeVisible();
  await page.keyboard.press('Escape');
  await setBrand(page, '#ff0000');
  const edit = await sendOne(page);
  // The only screen of the page that declares it goes: what is left, /bare.html, never reported the token.
  await client.callTool({ name: 'remove_screen', arguments: { page: '/' } });
  await client.close();
  await expect(page.locator('.device')).toHaveCount(1);
  await applied(page, edit.id);
  await expect(page.locator('.edit-unchecked')).toContainText('No open screen shows a page that declares this token');
  await expect(page.locator('.edit-state')).toHaveText('Applied, checking…');
});

// A read keeps 500 tokens (`MAX_TOKENS`): a page that declares more says how many the panel leaves out.
test('says how many tokens a page declares past the ones it lists', async ({ page }) => {
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.tokens')).toBeVisible();
  await expect(row(page, '--brand')).toBeVisible();
  await expect(page.locator('.tokens-omitted')).toHaveCount(0);
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4411/__canvas/mcp')));
  await client.callTool({ name: 'add_screens', arguments: { pages: [{ page: '/many.html' }] } });
  await client.close();
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(screen(page, 1).locator('.many-note')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.tokens-omitted')).toContainText('first 500 tokens');
  await expect(page.locator('.tokens-omitted')).toContainText('At least 20 more tokens are left out');
});

test('a size keeps its unit, a reference says what it follows, and a text value starts at the left', async ({
  page,
}) => {
  await openTwoSizes(page);
  const radius = row(page, '--card-radius').locator('input[type="text"]');
  await expect(radius).toHaveValue(/(px|rem|em|%)$/);
  // Stepping keeps the unit the token was declared in.
  const unit = ((await radius.inputValue()).match(/[a-z%]+$/) ?? [''])[0];
  await radius.focus();
  await page.keyboard.press('ArrowUp');
  await expect(radius).toHaveValue(new RegExp(`${unit}$`));

  // `--link: var(--brand)` says it follows, and says what typing there does.
  await expect(row(page, '--link').locator('.token-follows')).toHaveText('var(--brand)');
  await expect(row(page, '--link').locator('.token-follows')).toHaveAttribute('title', /literal/);

  // Text starts at the left and is whole in the field's title.
  const font = row(page, '--font-display').locator('input[type="text"]');
  expect(await font.evaluate((el) => getComputedStyle(el).textAlign)).toBe('left');
  expect(await font.locator('xpath=ancestor::label').getAttribute('title')).toContain(
    (await font.inputValue()).slice(0, 8),
  );
});

test('a token declared as Tailwind 4 compiles its theme (`@layer theme`, `:root, :host`) is read, changed in every screen and sent with its file', async ({
  page,
}) => {
  await openTwoSizes(page);
  const pad = row(page, '--card-pad').locator('input[type="text"]');
  await expect(pad).toHaveValue('16px');
  await pad.fill('24px');
  await pad.press('Enter');
  for (const i of [0, 1, 2, 3]) await expect.poll(() => tokenIn(page, i, '--card-pad')).toBe('24px');
  await expect(page.locator('.edit-target .edit-name')).toHaveText('--card-pad');
  const sent = await sendOne(page);
  expect(sent.changes).toEqual([{ prop: '--card-pad', from: '16px', to: '24px' }]);
  expect(sent.token.declaredIn).toContain('tokens.css');
});

test('the edits list names a token once', async ({ page }) => {
  await openTwoSizes(page);
  await setBrand(page, '#ff0000');
  await expect(page.locator('.edit-list > li')).toHaveCount(1);
  const text = await page.locator('.edit-list > li').textContent();
  expect(((text ?? '').match(/--brand/g) ?? []).length).toBe(1);
});

/** Send is in the edits' foot, and that foot ends where the panel does, with nothing under it. */
async function expectAtFoot(page: Page) {
  const foot = page.locator('.edits-foot');
  await expect(foot.getByRole('button', { name: /^Send 1 edit to Claude$/ })).toBeInViewport({ ratio: 1 });
  const [at, panel] = await Promise.all([foot.boundingBox(), page.locator('.app > .panel').boundingBox()]);
  if (!at || !panel) throw new Error('not drawn');
  expect(Math.abs(panel.y + panel.height - (at.y + at.height))).toBeLessThanOrEqual(1);
}

test('with the panel short, the tokens scroll and Send stays at the panel’s foot', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 560 });
  await openTwoSizes(page);
  await setBrand(page, '#ff0000');
  await expectAtFoot(page);
});

test('with no edits the whole token list shows at 900px, with no room taken by an empty Edits block', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openTwoSizes(page);
  await expect(row(page, '--card-shadow')).toBeInViewport({ ratio: 1 });
  const [last, edits] = await Promise.all([
    row(page, '--card-shadow').boundingBox(),
    page.locator('.edits-head').boundingBox(),
  ]);
  // The edits heading follows the list closely: nothing blank between them.
  expect(last && edits && edits.y - (last.y + last.height) < 60).toBe(true);
});

test('at 520px the panel body is one scroll area that reaches the last token, and Send stays at its foot', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 520 });
  await openTwoSizes(page);
  const body = page.locator('.panel-body');
  await expect(page.locator('.tokens-head h3')).toBeVisible();
  // No scroll area inside the body: the tokens don't scroll on their own.
  expect(await page.locator('.tokens').evaluate((el) => getComputedStyle(el).overflowY)).toBe('visible');
  expect(await body.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await row(page, '--card-shadow').scrollIntoViewIfNeeded();
  await expect(row(page, '--card-shadow')).toBeInViewport({ ratio: 1 });
  await setBrand(page, '#ff0000');
  await expectAtFoot(page);
});

/** Writes `value` over the token's declaration in refs.css, as the source change Claude would make. */
function declareRef(_html: HTMLElement, [name, value]: string[]) {
  const sheet = Array.from(document.styleSheets).find((s) => s.href?.endsWith('/refs.css'));
  const rules = Array.from(sheet?.cssRules ?? []).filter((r): r is CSSStyleRule => r instanceof CSSStyleRule);
  rules.find((r) => r.selectorText === ':root')?.style.setProperty(name, value);
}

/** The board with the Tokens page's screen and the page of tokens that follow tokens, nothing chosen. */
async function openRefs(page: Page) {
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4411/__canvas/mcp')));
  await client.callTool({ name: 'add_screens', arguments: { pages: [{ page: '/refs.html' }] } });
  await client.close();
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(screen(page, 1).locator('.ref-note')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(row(page, '--ref-b')).toBeVisible();
}

test('a token that points at another says so, goes to it, and takes a reference typed in place of a value', async ({
  page,
}) => {
  await openRefs(page);
  const b = row(page, '--ref-b');
  await expect(b.locator('.token-follows')).toHaveText('var(--ref-a)');
  // The way to the token it points at: its row is shown and its field has the focus.
  await b.getByRole('button', { name: 'Edit --ref-a' }).click();
  await expect(wellOf(row(page, '--ref-a'))).toBeFocused();

  // A reference to a token the page doesn't have, and one that comes back round to this token, are refused with a reason.
  const typed = b.getByRole('textbox', { name: '--ref-b points at' });
  await typed.fill('--nope');
  await typed.press('Enter');
  await expect(page.locator('.token-problem')).toHaveText('No token is called --nope.');
  await typed.fill('var(--ref-c)');
  await typed.press('Enter');
  await expect(page.locator('.token-problem')).toHaveText(
    '--ref-c follows --ref-b, so that would go round in a circle.',
  );
  await expect(page.locator('.edit-list > li')).toHaveCount(0);

  // Another token's name is a reference to it: shown at once, and sent as a reference over the old one.
  await typed.fill('--ref-d');
  await typed.press('Enter');
  await expect(page.locator('.token-problem')).toHaveCount(0);
  await expect.poll(() => tokenIn(page, 1, '--ref-b')).toBe('#123456');
  await expect(b.locator('.token-follows')).toHaveText('var(--ref-d)');
  const edit = await sendOne(page);
  expect(edit.changes).toEqual([{ prop: '--ref-b', from: 'var(--ref-a)', to: 'var(--ref-d)' }]);

  // Claude writes the reference: the page declares it, computes the same, and the edit is verified.
  for (const i of [0, 1]) await screen(page, i).locator('html').evaluate(declareRef, ['--ref-b', 'var(--ref-d)']);
  await applied(page, edit.id);
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 20_000 });
});

test('a literal that happens to equal the token it was to point at does not verify the edit', async ({ page }) => {
  test.setTimeout(60_000);
  await openRefs(page);
  const typed = row(page, '--ref-b').getByRole('textbox', { name: '--ref-b points at' });
  await typed.fill('var(--ref-d)');
  await typed.press('Enter');
  const edit = await sendOne(page);
  for (const i of [0, 1]) await screen(page, i).locator('html').evaluate(declareRef, ['--ref-b', '#123456']);
  await applied(page, edit.id);
  // Never verified, though the page computes the value asked for: it ends as failed, with the reference that was wanted.
  // The page is reloaded at the end of the check and then declares what its source does, which is what the message names.
  await expect(page.locator('.edit-state')).toContainText('Failed: --ref-b: wanted var(--ref-d), declared as', {
    timeout: 25_000,
  });
});

const chooseTheme = async (page: Page, name: string) => {
  await page.getByRole('button', { name: /^(Theme|App default|Dark|Light)$/ }).click();
  await page.getByRole('menuitemradio', { name }).click();
};

/** What a screen's page declares a theme's rule as: the text of `selector`'s custom property in tokens.css. */
const declaredUnder = (page: Page, i: number, selector: string, name: string) =>
  screen(page, i)
    .locator('html')
    .evaluate(
      (_el, [sel, n]) => {
        const sheet = Array.from(document.styleSheets).find((s) => s.href?.endsWith('/tokens.css'));
        const rule = Array.from(sheet?.cssRules ?? []).find((r) => r instanceof CSSStyleRule && r.selectorText === sel);
        return (rule as CSSStyleRule | undefined)?.style.getPropertyValue(n).trim();
      },
      [selector, name],
    );

const setDeclaredUnder = (page: Page, i: number, selector: string, name: string, value: string) =>
  screen(page, i)
    .locator('html')
    .evaluate(
      (_el, [sel, n, v]) => {
        const sheet = Array.from(document.styleSheets).find((s) => s.href?.endsWith('/tokens.css'));
        const rule = Array.from(sheet?.cssRules ?? []).find((r) => r instanceof CSSStyleRule && r.selectorText === sel);
        (rule as CSSStyleRule).style.setProperty(n, v);
      },
      [selector, name, value],
    );

test('with a theme showing, a token the theme sets again is edited for that theme, shown only where it applies, and sent with its selector', async ({
  page,
}) => {
  await openTwoSizes(page);
  await chooseTheme(page, 'Dark');
  for (const i of [0, 1]) await expect(screen(page, i).locator('html')).toHaveClass(/\bdark\b/);
  // The panel says which value it edits, and shows the dark one.
  await expect(row(page, '--brand').locator('.token-scope')).toHaveText('In .dark');
  await expect(row(page, '--brand').locator('.color-value')).toHaveText('#58a6ff');
  await setBrand(page, '#ff0000');
  for (const i of [0, 1, 2, 3]) await expect.poll(() => tokenIn(page, i, '--brand')).toBe('#ff0000');
  // Back on the light theme the page's own value shows: the dark edit never reached it.
  await chooseTheme(page, 'App default');
  for (const i of [0, 1, 2, 3]) await expect.poll(() => tokenIn(page, i, '--brand')).toBe('#1f6feb');
  await expect(row(page, '--brand').locator('.token-scope')).toHaveText('Also set in .dark');
  await expect(row(page, '--brand').locator('.color-value')).toHaveText('#1f6feb');
  // A value for the light theme is a second edit of the same token, and the dark one is where it was.
  await setBrand(page, '#00ff00');
  for (const i of [0, 1]) await expect.poll(() => tokenIn(page, i, '--brand')).toBe('#00ff00');
  await expect(page.locator('.edit-list > li')).toHaveCount(2);
  await chooseTheme(page, 'Dark');
  for (const i of [0, 1]) await expect.poll(() => tokenIn(page, i, '--brand')).toBe('#ff0000');
  await expect(row(page, '--brand').locator('.color-value')).toHaveText('#ff0000');

  await page.getByRole('button', { name: /^Send 2 edits to Claude$/ }).click();
  const { edits } = await pendingFromClaude();
  expect(edits.map((e: { token: unknown; changes: unknown }) => [e.token, e.changes])).toEqual(
    expect.arrayContaining([
      [
        { name: '--brand', selector: '.dark', declaredIn: ['tokens.css'] },
        [{ prop: '--brand', from: '#58a6ff', to: '#ff0000' }],
      ],
      [{ name: '--brand', declaredIn: ['tokens.css'] }, [{ prop: '--brand', from: '#1f6feb', to: '#00ff00' }]],
    ]),
  );
});

test('a theme’s edit is checked against that theme’s rule, whatever theme the screens show, and undo keeps the two edits apart', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openTwoSizes(page);
  await chooseTheme(page, 'Dark');
  // The row is the dark rule's once the panel has read the page in the theme.
  await expect(row(page, '--brand').locator('.token-scope')).toHaveText('In .dark');
  await setBrand(page, '#ff0000');
  await chooseTheme(page, 'App default');
  await expect(row(page, '--brand').locator('.token-scope')).toHaveText('Also set in .dark');
  await page.getByRole('heading', { name: /^Tokens/ }).click();
  await setBrand(page, '#00ff00');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  // The light edit is undone and the dark one stays: it still shows in a screen forced dark.
  for (const i of [0, 1]) await expect.poll(() => tokenIn(page, i, '--brand')).toBe('#1f6feb');
  await expect(page.locator('.edit-list > li')).toHaveCount(1);
  const edit = await sendOne(page);
  expect(edit.token.selector).toBe('.dark');
  // Claude changes the `.dark` rule; the screens are on the light theme, so a read of what they show could not tell.
  for (const i of [0, 1, 2, 3]) await setDeclaredUnder(page, i, '.dark', '--brand', '#ff0000');
  await applied(page, edit.id);
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 20_000 });
  expect(await declaredUnder(page, 0, '.dark', '--brand')).toBe('#ff0000');
});

test('a base value is not forced over a theme that sets the token itself: the page’s own value shows in that theme', async ({
  page,
}) => {
  await openTwoSizes(page);
  await setBrand(page, '#00ff00');
  for (const i of [0, 1, 2, 3]) await expect.poll(() => tokenIn(page, i, '--brand')).toBe('#00ff00');
  await chooseTheme(page, 'Dark');
  // The base edit is for where the base declaration is in force; the dark rule's own value is.
  for (const i of [0, 1, 2, 3]) await expect.poll(() => tokenIn(page, i, '--brand')).toBe('#58a6ff');
  await expect(row(page, '--brand').locator('.token-scope')).toHaveText('In .dark');
  await expect(row(page, '--brand').locator('.color-value')).toHaveText('#58a6ff');
  await expect(row(page, '--brand')).not.toHaveClass(/is-edited/);
  await expect(page.locator('.edit-list > li')).toHaveCount(1);
  await chooseTheme(page, 'App default');
  for (const i of [0, 1, 2, 3]) await expect.poll(() => tokenIn(page, i, '--brand')).toBe('#00ff00');
});

test('a token a theme the page declares sets again says so before any edit is made in that theme', async ({ page }) => {
  await openTwoSizes(page);
  await expect(page.locator('.edit-list > li')).toHaveCount(0);
  await expect(row(page, '--brand').locator('.token-scope')).toHaveText('Also set in .dark');
  await expect(row(page, '--card-radius').locator('.token-scope')).toHaveCount(0);
  // Shown, the theme is the one the row edits; back on the default it is told again.
  await chooseTheme(page, 'Dark');
  await expect(row(page, '--brand').locator('.token-scope')).toHaveText('In .dark');
  await chooseTheme(page, 'App default');
  await expect(row(page, '--brand').locator('.token-scope')).toHaveText('Also set in .dark');
});

test('a theme the page puts on by itself is read again without a refresh, in the theme’s value and back', async ({
  page,
}) => {
  await openTwoSizes(page);
  await expect(row(page, '--brand').locator('.color-value')).toHaveText('#1f6feb');
  // The page's own script, not the Theme menu, puts the root in its dark theme.
  for (const i of [0, 1, 2, 3])
    await screen(page, i)
      .locator('html')
      .evaluate((el) => el.classList.add('dark'));
  await expect(row(page, '--brand').locator('.token-scope')).toHaveText('In .dark');
  await expect(row(page, '--brand').locator('.color-value')).toHaveText('#58a6ff');
  // A change now is the dark rule's.
  await setBrand(page, '#ff0000');
  for (const i of [0, 1]) await expect.poll(() => tokenIn(page, i, '--brand')).toBe('#ff0000');
  for (const i of [0, 1, 2, 3])
    await screen(page, i)
      .locator('html')
      .evaluate((el) => el.classList.remove('dark'));
  await expect(row(page, '--brand').locator('.token-scope')).toHaveText('Also set in .dark');
  await expect(row(page, '--brand').locator('.color-value')).toHaveText('#1f6feb');
  const edit = await sendOne(page);
  expect(edit.token.selector).toBe('.dark');
});

test('a literal colour or size points at another token, from the list or by name, and a name that can’t be is refused', async ({
  page,
}) => {
  await openTwoSizes(page);
  const danger = row(page, '--danger');
  await danger.hover();
  await danger.getByRole('button', { name: 'Point --danger at a token' }).click();
  const menu = page.getByRole('menu', { name: 'Point --danger at' });
  // Colours only, never the token itself.
  await expect(menu.getByRole('menuitem', { name: '--brand' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: '--card-radius' })).toHaveCount(0);
  await expect(menu.getByRole('menuitem', { name: '--danger' })).toHaveCount(0);
  await menu.getByRole('menuitem', { name: '--brand' }).click();
  await expect(menu).toHaveCount(0);
  for (const i of [0, 1]) await expect.poll(() => tokenIn(page, i, '--danger')).toBe('#1f6feb');
  await expect(danger.locator('.token-follows')).toHaveText('var(--brand)');

  // A size, by name: one the page doesn't have, and one that would come back round, are refused with the reason.
  const radius = row(page, '--card-radius');
  await radius.hover();
  await radius.getByRole('button', { name: 'Point --card-radius at a token' }).click();
  const typed = page.getByRole('textbox', { name: 'Token for --card-radius to point at' });
  await typed.fill('16px');
  await typed.press('Enter');
  await expect(page.getByRole('menu').locator('.token-problem')).toHaveText('Type a token’s name, as --name.');
  await typed.fill('--nope');
  await typed.press('Enter');
  await expect(page.getByRole('menu').locator('.token-problem')).toHaveText('No token is called --nope.');
  await typed.fill('--card-pad');
  await typed.press('Enter');
  for (const i of [0, 1]) await expect.poll(() => tokenIn(page, i, '--card-radius')).toBe('16px');

  const brand = row(page, '--brand');
  await brand.hover();
  await brand.getByRole('button', { name: 'Point --brand at a token' }).click();
  await page.getByRole('textbox', { name: 'Token for --brand to point at' }).fill('var(--danger)');
  await page.getByRole('textbox', { name: 'Token for --brand to point at' }).press('Enter');
  await expect(page.getByRole('menu').locator('.token-problem')).toHaveText(
    '--danger follows --brand, so that would go round in a circle.',
  );
  await expect(page.locator('.edit-list > li')).toHaveCount(2);
});

test('a token the page declares again for some widths says so, is edited for its base declaration, and tells Claude of the other', async ({
  page,
}) => {
  await openRefs(page);
  await expect(row(page, '--ref-a').locator('.token-widths')).toHaveText('At (min-width: 5000px): #00ffff');
  await expect(row(page, '--ref-d').locator('.token-widths')).toHaveCount(0);
  // The value shown is the one these screens have, and a change is made to that one.
  await expect(row(page, '--ref-a').locator('.color-value')).toHaveText('#ff8800');
  await pickColor(row(page, '--ref-a'), '#112233');
  for (const i of [0, 1]) await expect.poll(() => tokenIn(page, i, '--ref-a')).toBe('#112233');
  const edit = await sendOne(page);
  expect(edit.token).toMatchObject({ name: '--ref-a', media: ['(min-width: 5000px)'] });
  expect(edit.token.selector).toBeUndefined();
  expect(edit.changes).toEqual([{ prop: '--ref-a', from: '#ff8800', to: '#112233' }]);
});

/** Adds a fixture page to the board and waits for its screen, then lists its tokens with nothing chosen. */
async function openPage(page: Page, path: string, ready: string) {
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4411/__canvas/mcp')));
  await client.callTool({ name: 'add_screens', arguments: { pages: [{ page: path }] } });
  await client.close();
  await expect(screen(page, 1).locator(ready)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.tokens')).toBeVisible();
}

test('a token’s value at each width that sets it again is shown in its row, to be read and not changed', async ({
  page,
}) => {
  await openPage(page, '/widths.html', '.widths-note');
  const gap = row(page, '--gap');
  await expect(gap.locator('.token-width')).toHaveText(['At (min-width: 5000px): 2rem', 'At print: var(--same)']);
  // Text only: the row's one field is the base declaration's.
  await expect(gap.locator('.token-widths').locator('input, button')).toHaveCount(0);
  await expect(gap.getByRole('textbox', { name: '--gap', exact: true })).toHaveValue('1rem');
  // A value a token can't carry (it fetches) is not said: only where there is one.
  await expect(row(page, '--pic').locator('.token-width')).toHaveText('At (min-width: 5000px): another value');
  await expect(row(page, '--same').locator('.token-width')).toHaveCount(0);
});

test('names a stylesheet from another origin that can’t be read, and how to let it be', async ({ page }) => {
  await openPage(page, '/cdn.html', '.cdn-note');
  await expect(page.locator('.tokens-unreadable')).toContainText('127.0.0.1');
  await expect(page.locator('.tokens-unreadable')).toContainText('crossorigin="anonymous"');
  await expect(row(page, '--cdn-brand')).toHaveCount(0);
});

test('an element’s fields say when a stylesheet couldn’t be read, so a token’s name may be missing', async ({
  page,
}) => {
  await openPage(page, '/cdn.html', '.cdn-note');
  await screen(page, 1).locator('.cdn-note').click();
  await expect(page.locator('.sel-name')).toHaveText('p.cdn-note');
  await expect(page.locator('.sel-unread')).toContainText('127.0.0.1');
  // An element of a page whose sheets are all read says nothing of it.
  await screen(page, 0).locator('.card-header').click();
  await expect(page.locator('.sel-name')).toHaveText('div.card-header');
  await expect(page.locator('.sel-unread')).toHaveCount(0);
});

test('names a stylesheet another one imports from another origin, which can’t be read', async ({ page }) => {
  await openPage(page, '/cdn-import.html', '.cdn-note');
  await expect(page.locator('.tokens-unreadable')).toContainText('127.0.0.1');
  await expect(page.locator('.tokens-unreadable')).toContainText('@import');
  await expect(row(page, '--cdn-brand')).toHaveCount(0);
});

test('a theme switched on the body, or by enabling a stylesheet, is read again', async ({ page }) => {
  await openPage(page, '/switch.html', '.switch-note');
  const value = (name: string) => wellOf(row(page, name));
  await expect(value('--switch-brand')).toHaveAccessibleName('--switch-brand colour, #111111');
  await expect(value('--switch-surface')).toHaveAccessibleName('--switch-surface colour, #eeeeee');
  await screen(page, 1)
    .locator('body')
    .evaluate((el) => el.classList.add('night'));
  await expect(value('--switch-brand')).toHaveAccessibleName('--switch-brand colour, #222222');
  await screen(page, 1)
    .locator('#alt')
    .evaluate((el) => el.removeAttribute('disabled'));
  await expect(value('--switch-surface')).toHaveAccessibleName('--switch-surface colour, #333333');
});

/** What the page's text is painted in: the body's `--tone`, where the body declares it. */
const toneOn = (page: Page) =>
  screen(page, 0)
    .locator('.tone-note')
    .evaluate((el) => getComputedStyle(el).color);

/** The board showing only the page whose body declares its tokens. */
async function openBodyTokens(page: Page) {
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4411/__canvas/mcp')));
  await client.callTool({ name: 'add_screens', arguments: { pages: [{ page: '/body-tokens.html' }] } });
  await expect(page.locator('.device')).toHaveCount(2);
  await client.callTool({ name: 'remove_screen', arguments: { page: '/' } });
  await client.close();
  await expect(page.locator('.device')).toHaveCount(1);
  await expect(screen(page, 0).locator('.tone-note')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.tokens')).toBeVisible();
}

const bodyClass = (page: Page, on: boolean) =>
  screen(page, 0)
    .locator('body')
    .evaluate((el, night) => el.classList.toggle('night', night), on);

/** Change the `body` rule of body-tokens.css in the page, as the source change would once the page picks it up. */
function declareTone(_html: HTMLElement, value: string) {
  const sheet = Array.from(document.styleSheets).find((s) => s.href?.endsWith('/body-tokens.css'));
  const rules = Array.from(sheet?.cssRules ?? []).filter((r): r is CSSStyleRule => r instanceof CSSStyleRule);
  rules.find((r) => r.selectorText === 'body')?.style.setProperty('--tone', value);
}

const toneColor = (page: Page) => wellOf(row(page, '--tone'));

test('a token the body declares is read, previewed on the body, sent as its rule and verified', async ({ page }) => {
  test.setTimeout(60_000);
  await openBodyTokens(page);
  await expect(toneColor(page)).toHaveAccessibleName('--tone colour, #2da44e');
  await expect(row(page, '--tone').locator('.token-scope')).toHaveText('On body');
  // A token only the root declares says nothing of the body.
  await expect(row(page, '--tone-pad').locator('.token-scope')).toHaveCount(0);

  await pickColor(row(page, '--tone'), '#ff0000');
  await expect.poll(() => toneOn(page)).toBe('rgb(255, 0, 0)');
  // The root's own declaration is left as it is.
  await expect.poll(() => tokenIn(page, 0, '--tone')).toBe('#1f6feb');

  const edit = await sendOne(page);
  expect(edit.token).toEqual({ name: '--tone', selector: 'body', declaredIn: ['body-tokens.css'] });
  expect(edit.changes).toEqual([{ prop: '--tone', from: '#2da44e', to: '#ff0000' }]);

  await screen(page, 0).locator('html').evaluate(declareTone, '#ff0000');
  await applied(page, edit.id);
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 20_000 });
  await expect.poll(() => toneOn(page)).toBe('rgb(255, 0, 0)');
  await page.getByRole('button', { name: 'Discard edit' }).click();
});

test('the row follows a class a script puts on the body, and each body rule is changed by itself', async ({ page }) => {
  await openBodyTokens(page);
  await expect(toneColor(page)).toHaveAccessibleName('--tone colour, #2da44e');
  await bodyClass(page, true);
  await expect(toneColor(page)).toHaveAccessibleName('--tone colour, #8250df');
  await expect(row(page, '--tone').locator('.token-scope')).toHaveText('On body.night');

  await pickColor(row(page, '--tone'), '#ff0000');
  await expect.poll(() => toneOn(page)).toBe('rgb(255, 0, 0)');
  // The page leaves the night: the value for `body.night` is not shown in the day.
  await bodyClass(page, false);
  await expect.poll(() => toneOn(page)).toBe('rgb(45, 164, 78)');
  await expect(toneColor(page)).toHaveAccessibleName('--tone colour, #2da44e');
  await bodyClass(page, true);
  await expect.poll(() => toneOn(page)).toBe('rgb(255, 0, 0)');
});

// `:root.dark` outweighs the later `.contrast`, and the unlayered `body` the layered `body.night`.
test('two themes, and two body rules, that match at once show and edit the one the cascade takes', async ({ page }) => {
  await openPage(page, '/cascade.html', '.cascade-note');
  const value = (name: string) => wellOf(row(page, name));
  await expect(value('--mood')).toHaveAccessibleName('--mood colour, #00aa00');
  await expect(row(page, '--mood').locator('.token-scope')).toHaveText('In :root.dark');
  await expect(value('--floor')).toHaveAccessibleName('--floor colour, #0000aa');
  await expect(row(page, '--floor').locator('.token-scope')).toHaveText('On body');
  await pickColor(row(page, '--mood'), '#ff8800');
  await pickColor(row(page, '--floor'), '#00ffff');
  const note = screen(page, 1).locator('.cascade-note');
  await expect(note).toHaveCSS('color', 'rgb(255, 136, 0)');
  await expect(note).toHaveCSS('background-color', 'rgb(0, 255, 255)');
  await page.getByRole('button', { name: /^Send 2 edits to Claude$/ }).click();
  const { edits } = await pendingFromClaude();
  expect(edits.map((e: { token: { selector?: string } }) => e.token.selector).sort()).toEqual([':root.dark', 'body']);
});

// Nothing in the tree changes for any of these: the panel hears the system's scheme, and looks at the sheet lists.
test('a change of the system’s colour scheme, a sheet disabled from script and one outside the head are read again', async ({
  page,
}) => {
  await openPage(page, '/scheme.html', '.scheme-note');
  const value = (name: string) => wellOf(row(page, name));
  await expect(value('--scheme-ink')).toHaveAccessibleName('--scheme-ink colour, #111111');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(value('--scheme-ink')).toHaveAccessibleName('--scheme-ink colour, #eeeeee');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(value('--scheme-ink')).toHaveAccessibleName('--scheme-ink colour, #111111');
  await screen(page, 1)
    .locator('html')
    .evaluate(() => {
      const sheet = (document.querySelector('#off') as HTMLStyleElement).sheet;
      if (sheet) sheet.disabled = true;
    });
  await expect(value('--scheme-mark')).toHaveAccessibleName('--scheme-mark colour, #0000ff');
  await screen(page, 1)
    .locator('body')
    .evaluate((el) => el.insertAdjacentHTML('beforeend', '<style>:root { --scheme-mark: #00ff00 }</style>'));
  await expect(value('--scheme-mark')).toHaveAccessibleName('--scheme-mark colour, #00ff00');
});

const partRow = (page: Page, name: string) =>
  page.locator('.part-list li').filter({ has: page.locator('.token-name', { hasText: new RegExp(`^${name}$`) }) });

test('tokens set on part of the page are listed with where and what they are, to be read only', async ({ page }) => {
  await openPage(page, '/part-tokens.html', '.part-note');
  await expect(partRow(page, '--part-tone')).toContainText('In #part-app');
  await expect(partRow(page, '--part-tone').locator('.part-text')).toHaveText('#8250df');
  await expect(partRow(page, '--part-pad')).toContainText('In .part-card');
  // One that points at a token of the page says what it comes to there, and how it is declared.
  await expect(partRow(page, '--part-ink').locator('.part-text')).toHaveText('#1f6feb');
  await expect(partRow(page, '--part-ink')).toContainText('var(--part-brand)');
  await expect(partRow(page, '--part-gone')).toHaveCount(0);
  await expect(page.locator('.part-list').locator('input, button')).toHaveCount(0);
  // The rows that can be changed are the page's own.
  await expect(row(page, '--part-brand')).toHaveCount(1);
  await expect(row(page, '--part-tone')).toHaveCount(0);

  await page.getByRole('searchbox', { name: 'Search tokens' }).fill('part-card');
  await expect(page.locator('.part-list li')).toHaveCount(2);
});

test('a token set on part of the page is not offered to an element outside it', async ({ page }) => {
  await openPage(page, '/part-tokens.html', '.part-note');
  await expect(partRow(page, '--part-tone')).toBeVisible();
  await screen(page, 1).locator('.part-outside').click();
  await expect(page.locator('.tokens')).toHaveCount(0);
  await page.locator('.token-pick').first().click();
  const choices = page.locator('.token-choices');
  await expect(choices).toContainText('--part-brand');
  await expect(choices).not.toContainText('--part-tone');
  await expect(choices).not.toContainText('--part-ink');
});

/** How many pixels of a picture are pure red, or the colour given. */
const redIn = (page: Page, png: string, rgb = [255, 0, 0]) =>
  page.evaluate(
    async ({ data, rgb }) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height).getContext(
        '2d',
      ) as OffscreenCanvasRenderingContext2D;
      canvas.drawImage(bitmap, 0, 0);
      const pixels = canvas.getImageData(0, 0, bitmap.width, bitmap.height).data;
      let red = 0;
      const near = (i: number, c: number) => Math.abs(pixels[i + c] - rgb[c]) < 5;
      for (let i = 0; i < pixels.length; i += 4) if (near(i, 0) && near(i, 1) && near(i, 2)) red++;
      return red;
    },
    { data: png, rgb },
  );

/** A client of the canvas's MCP server, and `screenshot_page` as it answers, the picture and its words. */
async function screenshotClient() {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4411/__canvas/mcp')));
  const shot = async (args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name: 'screenshot_page', arguments: { page: '/fields.html', ...args } });
    const content = r.content as { type: string; data?: string; text?: string }[];
    expect(r.isError, JSON.stringify(content).slice(0, 300)).toBeFalsy();
    return { png: content[0].data ?? '', said: content.find((c) => c.type === 'text')?.text ?? '' };
  };
  return { shot, close: () => client.close() };
}

test('a screenshot wears a token edit that is waiting, and leaves it off the plain page', async ({ page }) => {
  // The token is changed with one page on the board and worn on another that paints with it: it is the board's.
  await openTwoSizes(page);
  const { shot, close } = await screenshotClient();
  await setBrand(page, '#ff0000');
  await expect.poll(async () => (await shot()).said, { timeout: 20_000 }).toContain('wears 1 edit waiting');
  const worn = await shot();
  expect(worn.said).not.toContain('aren’t in the picture');
  expect(await redIn(page, worn.png)).toBeGreaterThan(100);
  expect(await redIn(page, (await shot({ edits: false })).png)).toBe(0);
  await close();
});

test('a screenshot keeps a theme’s own value of a token on a page that wears the theme by itself, as the canvas does', async ({
  page,
}) => {
  await openTwoSizes(page);
  const { shot, close } = await screenshotClient();
  await setBrand(page, '#ff0000');
  // `dark.html` has `.dark` on its root, which sets `--brand` again: the edit is of the base value.
  await expect
    .poll(async () => (await shot({ page: '/dark.html' })).said, { timeout: 20_000 })
    .toContain('wears 1 edit waiting');
  const picture = (await shot({ page: '/dark.html' })).png;
  expect(await redIn(page, picture)).toBe(0);
  // The dark theme's own `--brand`, #58a6ff, is what's painted.
  expect(await redIn(page, picture, [88, 166, 255])).toBeGreaterThan(10_000);
  await close();
});

test('an edit of a token declared in a generated file says so on its row', async ({ page, request }) => {
  // A source beside tokens.css makes it look made from it.
  const source = 'fixtures/tailwind-html/tokens.scss';
  await fs.writeFile(source, '');
  try {
    await expect.poll(() => request.get('/__canvas/api/context').then((r) => r.text())).toContain('tokens.scss');
    await openTwoSizes(page);
    const value = row(page, '--card-radius').locator('input[type="text"]');
    await value.fill('12px');
    await value.press('Enter');
    await expect(page.locator('.edit-generated')).toContainText('tokens.css (looks made from tokens.scss, beside it)');
  } finally {
    await fs.rm(source, { force: true });
  }
});
