import { inspectorStarted, pickColor, screen, screenSettled, takeBackEdits } from './helpers.ts';
import { type APIRequestContext, expect, type Page, test } from './test.ts';

// The canvas in front of fixtures/tailwind-html: fields.html has a card whose fill, padding and corners are each one
// var() of a token that tokens.css declares, in a layer.
test.use({ baseURL: 'http://localhost:4411' });

async function clearEdits(request: APIRequestContext) {
  await takeBackEdits(request);
}

test.beforeEach(async ({ request }) => {
  await request.delete('/__canvas/api/board/saved');
  await clearEdits(request);
});

test.afterEach(async ({ request }) => {
  await request.delete('/__canvas/api/board/saved');
  await clearEdits(request);
});

/** The board with `path` as its second screen, and its element `selector` selected. */
async function selectOn(page: Page, path: string, selector: string, name: string) {
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4411/__canvas/mcp')));
  await client.callTool({ name: 'add_screens', arguments: { pages: [{ page: path }] } });
  await client.close();
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(screen(page, 1).locator(selector)).toBeVisible();
  await inspectorStarted(page, 1);
  await screenSettled(page, 1);
  await screen(page, 1).locator(selector).click();
  await expect(page.locator('.sel-name')).toHaveText(name);
}

/** The board with fields.html as its second screen, and its card selected. */
const selectCard = (page: Page) => selectOn(page, '/fields.html', '.token-card', 'div.token-card');

const card = (page: Page) => screen(page, 1).locator('.token-card');
const fill = (page: Page) => page.locator('.field.color').filter({ hasText: 'Fill' });
const textColour = (page: Page) => page.locator('.field.color').filter({ hasText: 'Text' });
const field = (page: Page, name: string) => page.locator(`input[aria-label="${name}"]`);
const fieldBox = (page: Page, name: string) => page.locator('label.field').filter({ has: field(page, name) });
const menuRow = (page: Page, token: string) =>
  page
    .locator('.token-choices [role="menuitemradio"]')
    .filter({ has: page.locator('.token-name', { hasText: new RegExp(`^${token}$`) }) });

async function pickToken(page: Page, label: string, token: string) {
  await page.getByRole('button', { name: new RegExp(`^${label} token,`) }).click();
  await menuRow(page, token).click();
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

const sendOne = async (page: Page) => {
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  return (await pendingFromClaude()).edits[0];
};

test('an element’s fields name the token each value comes from', async ({ page }) => {
  await selectCard(page);
  // The fill is `background: var(--brand)`, in a layer: its name is shown, and both it and the colour are in the tooltip.
  await expect(fill(page).locator('.color-value')).toHaveText('--brand');
  await expect(fill(page)).toHaveAttribute('title', 'background-color: rgb(31, 111, 235), from --brand');
  // A value that is no token's reads as before.
  await expect(textColour(page).locator('.color-value')).not.toHaveText(/^--/);
  await expect(textColour(page)).not.toHaveClass(/has-token/);

  // `padding: var(--card-pad)` and `border-radius: var(--card-radius)` mark each of their fields, with the token in the tooltip.
  for (const side of ['top', 'right', 'bottom', 'left']) {
    await expect(fieldBox(page, `Padding ${side}`)).toHaveClass(/has-token/);
    await expect(fieldBox(page, `Padding ${side}`)).toHaveAttribute('title', /from --card-pad$/);
  }
  await expect(field(page, 'Padding top')).toHaveAttribute('aria-description', 'from --card-pad');
  await expect(fieldBox(page, 'Border radius')).toHaveAttribute('title', /from --card-radius$/);
  await expect(fieldBox(page, 'Margin top')).not.toHaveClass(/has-token/);
});

test('a colour token is chosen from a menu, shown on the page, and sent by name with the one it replaced', async ({
  page,
}) => {
  await selectCard(page);
  await page.getByRole('button', { name: /^Fill token,/ }).click();
  // No name here says it is a fill, so the raw value `--brand`, which `--link` points at, is listed last.
  await expect(page.locator('.token-choices .token-group')).toHaveText(['Colours', 'Used by other tokens']);
  await expect(page.locator('.token-choices .token-name')).toHaveText(['--danger', '--link', '--brand']);
  await expect(menuRow(page, '--brand')).toHaveAttribute('aria-checked', 'true');
  await menuRow(page, '--danger').click();

  await expect(card(page)).toHaveCSS('background-color', 'rgb(209, 47, 47)');
  await expect(fill(page).locator('.color-value')).toHaveText('--danger');
  await expect(page.locator('.field.is-off-scale')).toHaveCount(0);

  const edit = await sendOne(page);
  expect(edit.css).toBe('tailwind');
  expect(edit.changes).toEqual([
    {
      prop: 'background-color',
      from: 'rgb(31, 111, 235)',
      to: 'bg-(--danger)',
      token: '--danger',
      fromToken: '--brand',
    },
  ]);
  expect(edit.changes[0].offScale).toBeUndefined();
});

test('an edit to a token verifies once the source has the card use it', async ({ page }) => {
  test.setTimeout(60_000);
  await selectCard(page);
  await pickToken(page, 'Fill', '--danger');
  const edit = await sendOne(page);

  // The source change, as HMR would deliver it: the component's rule now says `background: var(--danger)`.
  await screen(page, 1)
    .locator('html')
    .evaluate(() => {
      const sheet = Array.from(document.styleSheets).find((s) => s.href?.endsWith('/tokens.css'));
      const layer = Array.from(sheet?.cssRules ?? []).find(
        (r) => r.constructor.name === 'CSSLayerBlockRule' && (r as unknown as { name: string }).name === 'components',
      );
      const rule = Array.from((layer as CSSGroupingRule).cssRules).find(
        (r): r is CSSStyleRule => r instanceof CSSStyleRule && r.selectorText === '.token-card',
      );
      rule?.style.setProperty('background', 'var(--danger)');
    });
  await page.request.post('/__canvas/api/edits/status', { data: { id: edit.id, status: 'applied' } });
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 20_000 });
  // The preview came off and the card was measured again: the field names the token the source uses.
  await expect(fill(page).locator('.color-value')).toHaveText('--danger');
});

test('a plain value over a token warns that it replaces it, in the field and in the edits list', async ({ page }) => {
  await selectCard(page);
  const top = field(page, 'Padding top');
  await top.fill('20');
  await top.press('Enter');
  await expect(card(page)).toHaveCSS('padding-top', '20px');
  await expect(fieldBox(page, 'Padding top')).toHaveClass(/is-off-scale/);
  await expect(fieldBox(page, 'Padding top')).toHaveAttribute('title', /Replaces the token --card-pad/);
  await expect(page.locator('.changes .off-scale')).toHaveText('Replaces the token --card-pad');
  // A warning, never a block: it still goes.
  const edit = await sendOne(page);
  expect(edit.changes[0]).toMatchObject({ prop: 'padding-top', fromToken: '--card-pad' });
  expect(edit.changes[0].token).toBeUndefined();

  await pickColor(fill(page), '#00ff00');
  await expect(fill(page)).toHaveClass(/is-off-scale/);
  await expect(fill(page)).toHaveAttribute('title', /Replaces the token --brand/);
  // Choosing a token for it takes the warning away.
  await pickToken(page, 'Fill', '--danger');
  await expect(fill(page)).not.toHaveClass(/is-off-scale/);
});

test('typing a token’s name into a number field sets it, and a name the page does not have is ignored', async ({
  page,
}) => {
  await selectCard(page);
  const radius = field(page, 'Border radius');
  await radius.fill('--nope');
  await radius.press('Enter');
  await expect(page.locator('.edit-list > li')).toHaveCount(0);
  await expect(card(page)).toHaveCSS('border-top-left-radius', '8px');

  await radius.fill('--card-pad');
  await radius.press('Enter');
  await expect(card(page)).toHaveCSS('border-top-left-radius', '16px');
  await expect(fieldBox(page, 'Border radius')).toHaveAttribute('title', /from --card-pad$/);

  const edit = await sendOne(page);
  expect(edit.changes).toEqual([
    { prop: 'border-radius', from: '8px', to: 'rounded-(--card-pad)', token: '--card-pad', fromToken: '--card-radius' },
  ]);
});

test('a size token is picked from a menu opened by the keyboard, smallest first, and Esc gives the field back', async ({
  page,
}) => {
  await selectCard(page);
  const radius = field(page, 'Border radius');
  await radius.focus();
  await radius.press('Alt+ArrowDown');
  // `--local` is the card's own, declared by its rule and not on the root.
  // The radius token alone, with the other sizes closed, and the field's own token under the keyboard.
  const names = page.locator('.token-choices .token-name');
  await expect(names).toHaveText(['No token', '--card-radius']);
  await expect(menuRow(page, '--card-radius')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(names).toHaveText(['No token', '--card-radius', '--local', '--card-pad']);
  await expect(menuRow(page, '--local').locator('.token-part')).toHaveText('set in .token-card');
  await expect(menuRow(page, '--card-radius')).toHaveAttribute('aria-checked', 'true');
  await expect(menuRow(page, '--card-radius').locator('.token-size')).toHaveText('8px');
  await page.keyboard.press('Escape');
  await expect(page.locator('.token-choices')).toHaveCount(0);
  await expect(radius).toBeFocused();

  // Open the list again: from the field's token, down to the other sizes, open them, and down to the second.
  await radius.press('Alt+ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  for (let row = 0; row < 2; row++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(card(page)).toHaveCSS('border-top-left-radius', '16px');
  await expect(radius).toBeFocused();
  await expect(fieldBox(page, 'Border radius')).toHaveAttribute('title', /from --card-pad$/);

  // The button does the same with the pointer.
  await fieldBox(page, 'Padding top').hover();
  await fieldBox(page, 'Padding top').getByRole('button', { name: 'Padding top token' }).click();
  await page.getByRole('menuitem', { name: /^Other sizes/ }).click();
  await menuRow(page, '--card-radius').click();
  await expect(card(page)).toHaveCSS('padding-top', '8px');
  const edit = await sendOne(page);
  expect(edit.changes.find((c: { prop: string }) => c.prop === 'padding-top')).toMatchObject({
    to: 'pt-(--card-radius)',
    token: '--card-radius',
    fromToken: '--card-pad',
  });
});

test('undo takes a chosen token back, and the field names the token the page had', async ({ page }) => {
  await selectCard(page);
  await pickToken(page, 'Fill', '--danger');
  await expect(card(page)).toHaveCSS('background-color', 'rgb(209, 47, 47)');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(card(page)).toHaveCSS('background-color', 'rgb(31, 111, 235)');
  await expect(page.locator('.edit-list > li')).toHaveCount(0);
  await expect(fill(page).locator('.color-value')).toHaveText('--brand');
});

test('choosing the token a value started from is no change, and the edit goes', async ({ page }) => {
  await selectCard(page);
  await pickToken(page, 'Fill', '--danger');
  await expect(page.locator('.edit-list > li')).toHaveCount(1);
  await pickToken(page, 'Fill', '--brand');
  await expect(card(page)).toHaveCSS('background-color', 'rgb(31, 111, 235)');
  await expect(page.locator('.edit-list > li')).toHaveCount(0);
  await expect(fill(page).locator('.color-value')).toHaveText('--brand');
  await expect(fill(page)).not.toHaveClass(/is-changed/);
});

test('an edit’s row says the token it was and the one it is', async ({ page }) => {
  await selectCard(page);
  await pickToken(page, 'Fill', '--danger');
  await expect(page.locator('.changes li .from')).toHaveText('--brand');
  await expect(page.locator('.changes li .from')).toHaveAttribute('title', 'rgb(31, 111, 235)');
  await expect(page.locator('.changes li .to')).toHaveText('bg-(--danger)');
});

test('a named colour keeps its name when only its alpha changes', async ({ page }) => {
  await selectOn(page, '/named.html', '.badge', 'div.badge');
  const alpha = page.locator('.field[title^="background-color"] input[aria-label="background-color alpha"]');
  await expect(alpha).toHaveValue('50%');
  await alpha.fill('30');
  await alpha.press('Enter');

  const edit = await sendOne(page);
  expect(edit.changes).toHaveLength(1);
  expect(edit.changes[0]).toMatchObject({ prop: 'background-color', from: 'bg-brand/50', to: 'bg-brand/30' });
});

test('a token in a multi-value shorthand names the side it lands in', async ({ page }) => {
  await selectOn(page, '/shorthand.html', '.multi', 'div.multi');
  // `padding: var(--pad-y) var(--pad-x)`: top and bottom take the first, right and left the second.
  for (const [side, token] of [
    ['top', '--pad-y'],
    ['bottom', '--pad-y'],
    ['right', '--pad-x'],
    ['left', '--pad-x'],
  ]) {
    await expect(fieldBox(page, `Padding ${side}`)).toHaveAttribute('title', new RegExp(`from ${token}$`));
  }
  // `margin: 4px var(--pad-y) 6px`: only right and left are the token's.
  await expect(fieldBox(page, 'Margin right')).toHaveAttribute('title', /from --pad-y$/);
  await expect(fieldBox(page, 'Margin left')).toHaveAttribute('title', /from --pad-y$/);
  await expect(fieldBox(page, 'Margin top')).not.toHaveClass(/has-token/);
  await expect(fieldBox(page, 'Margin bottom')).not.toHaveClass(/has-token/);
});

test('a token in a nested rule is named, with the nested selector read as the browser reads it', async ({ page }) => {
  await selectOn(page, '/shorthand.html', '.nest', 'div.nest');
  await expect(fieldBox(page, 'Padding top')).toHaveAttribute('title', /from --nest-pad$/);
  await expect(fieldBox(page, 'Padding bottom')).not.toHaveClass(/has-token/);
});

test('a token in a nested media block, and in a descendant’s nested rule', async ({ page }) => {
  await selectOn(page, '/shorthand.html', '.nest-plain', 'div.nest-plain');
  await expect(fieldBox(page, 'Padding bottom')).toHaveAttribute('title', /from --nest-pad$/);
  await screen(page, 1).locator('.inner').click();
  await expect(page.locator('.sel-name')).toHaveText('span.inner');
  await expect(fieldBox(page, 'Margin left')).toHaveAttribute('title', /from --nest-pad$/);
});

test('a shadow host is named from its own :host rule', async ({ page }) => {
  await selectOn(page, '/shorthand.html', 'token-host', 'token-host');
  await expect(fieldBox(page, 'Padding left')).toHaveAttribute('title', /from --host-pad$/);
});

test('rules that reach across a shadow root name their tokens', async ({ page }) => {
  await selectOn(page, '/shorthand.html', '.lit', 'p.lit');
  // `::slotted(.lit)`, from inside the root the paragraph is shown through.
  await expect(fieldBox(page, 'Margin left')).toHaveAttribute('title', /from --pad-x$/);
  // Inside the root: a rule nested in `:host`, and one that starts at `:host(.on)`.
  await screen(page, 1).locator('.line').click();
  await expect(page.locator('.sel-name')).toHaveText('div.line');
  await expect(fieldBox(page, 'Margin left')).toHaveAttribute('title', /from --host-pad$/);
  await expect(fieldBox(page, 'Padding bottom')).toHaveAttribute('title', /from --pad-y$/);
  // The host itself, its parent: a condition with a pseudo-class, inside `:host()`.
  await page.getByRole('button', { name: 'Select parent' }).click();
  await expect(page.locator('.sel-name')).toHaveText('shade-box.on');
  await expect(fieldBox(page, 'Padding top')).toHaveAttribute('title', /from --nest-pad$/);
});

test('arrows go through a family of size tokens, and Alt steps the value instead', async ({ page }) => {
  await selectOn(page, '/steps.html', '.stepped', 'div.stepped');
  const top = field(page, 'Padding top');
  const stepped = screen(page, 1).locator('.stepped');
  await top.focus();
  await expect(fieldBox(page, 'Padding top')).toHaveAttribute('title', /--step tokens/);
  await top.press('ArrowUp');
  await expect(stepped).toHaveCSS('padding-top', '12px');
  // The family ends at --step-3: another arrow does nothing.
  await top.press('ArrowUp');
  await expect(stepped).toHaveCSS('padding-top', '12px');
  const edit = await sendOne(page);
  expect(edit.changes).toEqual([
    { prop: 'padding-top', from: '8px', to: 'pt-(--step-3)', token: '--step-3', fromToken: '--step-2' },
  ]);
  await top.press('Alt+ArrowUp');
  await expect(stepped).toHaveCSS('padding-top', '14px');
});

test('an opacity field takes a token from the menu and by name, and sends it as opacity-(--name)', async ({ page }) => {
  await selectOn(page, '/steps.html', '.faded', 'p.faded');
  const opacity = field(page, 'Opacity');
  const faded = screen(page, 1).locator('.faded');
  await expect(fieldBox(page, 'Opacity')).toHaveClass(/has-token/);
  await opacity.focus();
  await opacity.press('Alt+ArrowDown');
  await expect(page.locator('.token-choices .token-name')).toHaveText(['No token', '--dim', '--fade']);
  await expect(page.locator('.token-choices .token-size')).toHaveText(['25%', '50%']);
  await menuRow(page, '--dim').click();
  await expect(faded).toHaveCSS('opacity', '0.25');
  const edit = await sendOne(page);
  expect(edit.changes).toEqual([
    { prop: 'opacity', from: '0.5', to: 'opacity-(--dim)', token: '--dim', fromToken: '--fade' },
  ]);
});

test('a spacing token the theme names is written as its class, whatever the theme gives it', async ({ page }) => {
  await selectOn(page, '/steps.html', '.stepped', 'div.stepped');
  await fieldBox(page, 'Padding top').hover();
  await fieldBox(page, 'Padding top').getByRole('button', { name: 'Padding top token' }).click();
  await menuRow(page, '--spacing-wide').click();
  await expect(screen(page, 1).locator('.stepped')).toHaveCSS('padding-top', '80px');
  const edit = await sendOne(page);
  expect(edit.changes).toEqual([
    { prop: 'padding-top', from: '8px', to: 'pt-wide', token: '--spacing-wide', fromToken: '--step-2' },
  ]);
});

test('a token inside a font shorthand is named on the size and line height it lands in', async ({ page }) => {
  await selectOn(page, '/steps.html', '.typed', 'p.typed');
  await expect(fieldBox(page, 'Font size')).toHaveAttribute('title', /from --text-size$/);
  await expect(fieldBox(page, 'Line height')).toHaveAttribute('title', /from --text-lh$/);
  await expect(fieldBox(page, 'Font size')).toHaveClass(/has-token/);
});

test('a whole font token is named in the Text group, and changing a field of it warns', async ({ page }) => {
  await selectOn(page, '/steps.html', '.whole', 'p.whole');
  const text = page.locator('.group h3', { hasText: 'Text' });
  await expect(text).toContainText('--font-body');
  await expect(text).toHaveAttribute('title', /comes from --font-body, as a whole font/);
  await expect(fieldBox(page, 'Font size')).not.toHaveClass(/has-token/);
  const size = field(page, 'Font size');
  await size.fill('18');
  await size.press('Enter');
  await expect(screen(page, 1).locator('.whole')).toHaveCSS('font-size', '18px');
  await expect(fieldBox(page, 'Font size')).toHaveClass(/is-off-scale/);
  await expect(fieldBox(page, 'Font size')).toHaveAttribute('title', /Replaces part of the token --font-body/);
});

test('a theme the page puts on by itself names the tokens in force without choosing the element again', async ({
  page,
}) => {
  await selectCard(page);
  await expect(fill(page).locator('.color-value')).toHaveText('--brand');
  // In the dark theme tokens.css gives the card's fill from another token.
  await screen(page, 1)
    .locator('html')
    .evaluate((el) => el.classList.add('dark'));
  await expect(fill(page).locator('.color-value')).toHaveText('--danger');
  await expect(page.locator('.sel-name')).toHaveText('div.token-card');
  await screen(page, 1)
    .locator('html')
    .evaluate((el) => el.classList.remove('dark'));
  await expect(fill(page).locator('.color-value')).toHaveText('--brand');
});

test('of two tokens that compute alike, the one whose rule the cascade takes is named', async ({ page }) => {
  // `--surface` is on a heavier selector, `--card` on an unlayered one, which beats every layer.
  await selectOn(page, '/tie.html', '.tie', 'div.tie');
  await expect(fill(page).locator('.color-value')).toHaveText('--card');
});

test('tokens set on part of the page are offered to an element inside it, said to be that part’s, and sent as any other', async ({
  page,
}) => {
  await selectOn(page, '/part-tokens.html', '.part-card >> nth=0', 'div.part-card');
  const partCard = screen(page, 1).locator('.part-card').first();

  // The part's own colours come first, over which part; the page's follow with nothing said.
  await page.getByRole('button', { name: /^Fill token,/ }).click();
  await expect(menuRow(page, '--part-tone').locator('.token-part')).toHaveText('set in #part-app');
  await expect(menuRow(page, '--part-ink').locator('.token-part')).toHaveText('set in .part-card');
  await expect(menuRow(page, '--part-brand').locator('.token-part')).toHaveCount(0);
  await expect(menuRow(page, '--part-tone')).toHaveAttribute('title', '--part-tone: #8250df, set in #part-app');
  if (process.env.CANVAS_SHOTS)
    await page.locator('.panel').screenshot({ path: `${process.env.CANVAS_SHOTS}/part-token-menu.png` });
  await menuRow(page, '--part-tone').click();
  await expect(partCard).toHaveCSS('background-color', 'rgb(130, 80, 223)');
  await expect(fill(page).locator('.color-value')).toHaveText('--part-tone');

  // A number field takes one by name.
  await field(page, 'Margin top').fill('--part-pad');
  await field(page, 'Margin top').press('Enter');
  await expect(partCard).toHaveCSS('margin-top', '12px');

  const edit = await sendOne(page);
  expect(edit.changes).toEqual([
    expect.objectContaining({ prop: 'background-color', token: '--part-tone', to: 'bg-(--part-tone)' }),
    expect.objectContaining({ prop: 'margin-top', token: '--part-pad', to: 'mt-(--part-pad)' }),
  ]);
});

test('an element in one part of the page is not offered another part’s tokens', async ({ page }) => {
  await selectOn(page, '/part-tokens.html', '.part-note', 'p.part-note');
  await page.getByRole('button', { name: /^Fill token,/ }).click();
  await expect(menuRow(page, '--part-tone')).toHaveCount(1);
  await expect(menuRow(page, '--part-ink')).toHaveCount(0);
  await page.keyboard.press('Escape');
  // Nor by name: `--part-pad` is the cards', and the field drops what it can't read.
  await field(page, 'Margin top').fill('--part-pad');
  await field(page, 'Margin top').press('Enter');
  await expect(field(page, 'Margin top')).not.toHaveValue('--part-pad');
  await expect(page.locator('.edit-list li')).toHaveCount(0);
});

test('a radius field’s list opens on radius tokens, with the other sizes a click or a search away', async ({
  page,
}) => {
  await selectOn(page, '/scope.html', '.scoped', 'div.scoped');
  const radius = field(page, 'Border radius');
  const list = page.locator('.token-choices');
  await radius.focus();
  await radius.press('Alt+ArrowDown');
  // `--card-radius` is the first screen's, which this page doesn't declare: it is one of the other sizes.
  const radii = ['--radius-sm', '--radius-lg'];
  await expect(list.locator('[role="menuitemradio"] .token-name')).toHaveText(radii);

  await page.getByRole('menuitem', { name: /^Other sizes/ }).click();
  const last = menuRow(page, '--hero');
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  await last.click();
  await expect(screen(page, 1).locator('.scoped')).toHaveCSS('border-top-left-radius', '90px');

  // Reopened, the list is scrolled to the field's own token, which is at its end.
  await radius.focus();
  await radius.press('Alt+ArrowDown');
  await expect(last).toHaveAttribute('aria-checked', 'true');
  await expect(last).toBeInViewport();
  await menuRow(page, '--space-2').click();
  await expect(screen(page, 1).locator('.scoped')).toHaveCSS('border-top-left-radius', '10px');

  // Another field, so *Other sizes* is closed: the search looks through it all the same.
  const top = field(page, 'Padding top');
  await top.focus();
  await top.press('Alt+ArrowDown');
  await page.getByRole('searchbox', { name: 'Search padding top tokens' }).fill('hero');
  await expect(list.locator('.token-name')).toHaveText(['--hero']);
  await expect(list.locator('.token-group, .token-others')).toHaveCount(0);
});

test('a fill field lists background colours first, with every other colour open below', async ({ page }) => {
  await selectOn(page, '/scope.html', '.scoped', 'div.scoped');
  await page.getByRole('button', { name: /^Fill token,/ }).click();
  const headings = ['Background colours', 'Other colours', 'Other pages'];
  await expect(page.locator('.token-choices .token-group')).toHaveText(headings);
  // The first screen's colours are offered too, last, under *Other pages*.
  await expect(page.locator('.token-choices .token-name')).toHaveText(['--surface', '--brand', '--danger', '--link']);
  await menuRow(page, '--surface').click();
  await expect(screen(page, 1).locator('.scoped')).toHaveCSS('background-color', 'rgb(255, 238, 221)');
});

test('a token written in OKLCH is named on the field it fills, and sent with a change that replaces it', async ({
  page,
}) => {
  await selectOn(page, '/oklch.html', '.oklch-card', 'div.oklch-card');
  await expect(textColour(page).locator('.color-value')).toHaveText('--sea');
  await expect(fill(page).locator('.color-value')).toHaveText('--clay');
  await pickColor(fill(page), '#d12f2f');
  const edit = await sendOne(page);
  expect(edit.changes).toEqual([
    { prop: 'background-color', from: 'oklch(0.72 0.11 75)', to: 'bg-[#d12f2f]', fromToken: '--clay' },
  ]);
});

test('a raw value offers the token that names its use, and one undo goes back to it', async ({ page }) => {
  await selectOn(page, '/layers.html', '.layered', 'div.layered');
  const box = screen(page, 1).locator('.layered');
  await field(page, 'Border radius').press('Alt+ArrowDown');
  await page.getByRole('menuitem', { name: /Used by other tokens/ }).click();
  await menuRow(page, '--radius-8').click();
  await expect(box).toHaveCSS('border-top-left-radius', '8px');
  await page.getByRole('button', { name: 'Use --radius-control' }).click();
  await expect(fieldBox(page, 'Border radius')).toHaveAttribute('title', /--radius-control/);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(fieldBox(page, 'Border radius')).toHaveAttribute('title', /--radius-8/);
  await expect(box).toHaveCSS('border-top-left-radius', '8px');
});

test('the heading over the raw values is one line in a panel at its narrowest, and in a field’s list', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('canvas:panel-sizes', JSON.stringify({ panel: 200 })));
  await selectOn(page, '/layers.html', '.layered', 'div.layered');
  // How many lines the words take, and whether any of them are cut.
  const laid = (el: Element) => {
    const words = document.createRange();
    words.selectNodeContents(el);
    return { lines: words.getClientRects().length, cut: el.scrollWidth > el.clientWidth };
  };
  await page.keyboard.press('Escape');
  const heading = page.getByRole('region', { name: 'Design tokens' }).locator('.tokens-raw').first();
  await expect(heading).toHaveText('Used by other tokens');
  expect(await heading.evaluate(laid)).toEqual({ lines: 1, cut: false });
  await selectOn(page, '/layers.html', '.layered', 'div.layered');
  await field(page, 'Border radius').press('Alt+ArrowDown');
  const fold = page.locator('.token-others-words', { hasText: 'Used by other tokens' });
  expect(await fold.evaluate(laid)).toEqual({ lines: 1, cut: false });
});

test('the list keeps raw values apart, and a new token can point at another', async ({ page }) => {
  await selectOn(page, '/layers.html', '.layered', 'div.layered');
  await page.keyboard.press('Escape');
  const tokens = page.getByRole('region', { name: 'Design tokens' });
  await expect(tokens.locator('li[data-token="--clay-500"] .token-users')).toHaveText('Used by 1');
  await expect(tokens.locator('.tokens-raw').first()).toHaveText('Used by other tokens');
  await tokens.getByRole('button', { name: 'New colour token' }).click();
  const form = page.getByRole('dialog', { name: 'New colour token' });
  await form.getByRole('textbox', { name: 'Name' }).fill('--action-soft');
  await form.getByRole('radio', { name: 'Another token' }).check();
  await form.getByRole('combobox', { name: 'Points at' }).fill('--clay-500');
  await form.getByRole('button', { name: 'Add token' }).click();
  await expect(form).toHaveCount(0);
  const sent = await sendOne(page);
  expect(sent.token).toMatchObject({ name: '--action-soft', added: true });
  expect(sent.changes).toEqual([{ prop: '--action-soft', from: '', to: 'var(--clay-500)' }]);
});

test('a token the element’s page doesn’t declare is listed after those it does, and said so', async ({ page }) => {
  // scope.html has its own radius and colour tokens; the first screen's `--card-radius` and `--danger` aren't among them.
  await selectOn(page, '/scope.html', '.scoped', 'div.scoped');
  await field(page, 'Border radius').press('Alt+ArrowDown');
  const list = page.locator('.token-choices');
  await expect(list.locator('[role="menuitemradio"] .token-name')).toHaveText(['--radius-sm', '--radius-lg']);
  await page.getByRole('menuitem', { name: /^Other sizes/ }).click();
  await expect(menuRow(page, '--card-radius')).toHaveAttribute('title', /Not on this page$/);
  await expect(menuRow(page, '--hero')).not.toHaveAttribute('title', /Not on this page/);
  await expect(list.getByRole('group', { name: 'Other sizes' }).locator('.token-name').last()).toHaveText(
    /^--card-(pad|radius)$/,
  );
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Fill token,/ }).click();
  await expect(menuRow(page, '--danger')).toHaveAttribute('title', /Not on this page$/);
  await expect(menuRow(page, '--brand')).not.toHaveAttribute('title', /Not on this page/);
  // Said in the row too, for a keyboard or a finger, which see no tooltip.
  await expect(menuRow(page, '--danger').locator('.token-part')).toHaveText('Not on this page');
  await expect(menuRow(page, '--brand').locator('.token-part')).toHaveCount(0);
});

test('at the narrowest panel the new token’s two choices each stay on one line', async ({ page }) => {
  await selectOn(page, '/layers.html', '.layered', 'div.layered');
  await page.keyboard.press('Escape');
  await page.getByRole('separator', { name: 'Resize the panel' }).press('Home');
  await page.getByRole('region', { name: 'Design tokens' }).getByRole('button', { name: 'New colour token' }).click();
  const form = page.getByRole('dialog', { name: 'New colour token' });
  await form.getByRole('textbox', { name: 'Name' }).fill('--action-soft');
  await expect(form).toBeInViewport();
  const inside = await form.boundingBox();
  for (const words of ['A colour', 'Another token']) {
    const label = form.locator('.new-token-kind label').filter({ hasText: words });
    const box = await label.boundingBox();
    // One line of the small type, the radio beside it.
    expect(box?.height, words).toBeLessThan(22);
    expect((box?.x ?? 0) + (box?.width ?? 0), words).toBeLessThanOrEqual((inside?.x ?? 0) + (inside?.width ?? 0));
  }
  await form.screenshot({ path: 'test-results/shots/7-form-200.png' });
  await page.locator('.app > .panel').screenshot({ path: 'test-results/shots/8-panel-200.png' });
});
