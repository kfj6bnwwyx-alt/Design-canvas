import fs from 'node:fs';
import path from 'node:path';
import { inspectorStarted, screen, screenSettled, takeBackEdits } from './helpers.ts';
import { type APIRequestContext, expect, type Page, test } from './test.ts';

// A field for each corner of a radius: on fixtures/tailwind-html's card, whose radius is one token, and on the
// fixtures/vite-react app, whose corners are plain CSS in a file.
const TOKENS = 'http://localhost:4411';
const css = path.resolve('fixtures/vite-react/src/app.css');
const original = fs.readFileSync(css, 'utf8');

async function clear(request: APIRequestContext, base: string) {
  await request.delete(`${base}/__canvas/api/board/saved`);
  await takeBackEdits(request, base);
}

async function connect(base: string) {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/__canvas/mcp`)));
  return client;
}

async function sendOne(page: Page, base: string) {
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  const client = await connect(base);
  const reply = await client.callTool({ name: 'get_pending_edits', arguments: {} });
  await client.close();
  return JSON.parse((reply.content as { text: string }[])[0].text).edits[0];
}

const field = (page: Page, name: string) => page.locator(`input[aria-label="${name}"]`);
const corner = (page: Page, which: string) => field(page, `${which} radius`);
const each = (page: Page) => page.getByRole('button', { name: 'Set each corner' });

async function set(page: Page, name: string, value: string) {
  await field(page, name).fill(value);
  await field(page, name).press('Enter');
}

/** The page's four corners, as the browser has them. */
async function expectCorners(target: ReturnType<Page['locator']>, four: [string, string, string, string]) {
  const corners = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];
  for (const [i, c] of corners.entries()) await expect(target).toHaveCSS(`border-${c}-radius`, four[i]);
}

test.describe('on a card whose radius is a token', () => {
  test.use({ baseURL: TOKENS });
  test.beforeEach(({ request }) => clear(request, TOKENS));
  test.afterEach(({ request }) => clear(request, TOKENS));

  const card = (page: Page) => screen(page, 1).locator('.token-card');

  async function selectOn(page: Page, path: string, el: string) {
    const target = screen(page, 1).locator(el);
    await page.goto('/__canvas/');
    await expect(screen(page, 0).locator('.card-header')).toBeVisible();
    const client = await connect(TOKENS);
    await client.callTool({ name: 'add_screens', arguments: { pages: [{ page: path }] } });
    await client.close();
    await expect(page.locator('.device')).toHaveCount(2);
    // Loaded again, so that undo's history starts with both screens and holds only what the test does.
    await expect
      .poll(async () =>
        (await page.request.get('/__canvas/api/board/saved').then((r) => r.text())).includes(path.slice(1)),
      )
      .toBe(true);
    await page.reload();
    await expect(target).toBeVisible();
    await inspectorStarted(page, 1);
    await screenSettled(page, 1);
    await target.click();
    await expect(page.locator('.sel-name')).toHaveText(`div${el}`);
  }

  const selectCard = (page: Page) => selectOn(page, '/fields.html', '.token-card');

  // `--top: 8px 8px 0 0`: its name in one corner would be four values there, and no radius at all.
  test('a corner of a token holding four values copies the other three as values', async ({ page }) => {
    await selectOn(page, '/corner-list.html', '.tab');
    const tab = screen(page, 1).locator('.tab');
    await set(page, 'Top left radius', '2');
    await expectCorners(tab, ['2px', '8px', '0px', '0px']);
    const edit = await sendOne(page, TOKENS);
    expect(edit.changes[0]).toMatchObject({ fromToken: '--top' });
    expect(edit.changes[0].to).not.toContain('(--top)');
  });

  test('one corner set to zero leaves the others on their token, and is sent as two classes', async ({ page }) => {
    await selectCard(page);
    await each(page).click();
    await set(page, 'Top left radius', '0');
    await expectCorners(card(page), ['0px', '8px', '8px', '8px']);
    await expect(field(page, 'Border radius')).toHaveAttribute('placeholder', 'Mixed');
    await expect(page.locator('.changes .off-scale')).toHaveCount(0);
    const edit = await sendOne(page, TOKENS);
    expect(edit.changes).toEqual([
      { prop: 'border-radius', from: '8px', to: 'rounded-(--card-radius) rounded-tl-none' },
    ]);
  });

  test('a corner is given a token from its list', async ({ page }) => {
    await selectCard(page);
    await each(page).click();
    await page.getByRole('button', { name: 'Top left radius token' }).click();
    // `--card-pad` is no radius's name, so it is with the other sizes.
    await page.getByRole('menuitem', { name: 'Other sizes' }).click();
    await page
      .locator('.token-choices [role="menuitemradio"]')
      .filter({ has: page.locator('.token-name', { hasText: /^--card-pad$/ }) })
      .click();
    await expectCorners(card(page), ['16px', '8px', '8px', '8px']);
    await expect(page.locator('label.field').filter({ has: corner(page, 'Top left') })).toHaveAttribute(
      'title',
      /from --card-pad$/,
    );
    const edit = await sendOne(page, TOKENS);
    expect(edit.changes[0].to).toBe('rounded-(--card-radius) rounded-tl-(--card-pad)');
    expect(edit.changes[0].fromToken).toBeUndefined();
  });

  test('from Mixed, a value typed into the one field sets all four', async ({ page }) => {
    await selectCard(page);
    await each(page).click();
    await set(page, 'Top left radius', '0');
    await expectCorners(card(page), ['0px', '8px', '8px', '8px']);
    await field(page, 'Border radius').press('ArrowUp');
    await expectCorners(card(page), ['0px', '8px', '8px', '8px']);
    await set(page, 'Border radius', '12');
    await expectCorners(card(page), ['12px', '12px', '12px', '12px']);
    for (const which of ['Top left', 'Top right', 'Bottom left', 'Bottom right']) {
      await expect(corner(page, which)).toHaveValue('12');
    }
    const edit = await sendOne(page, TOKENS);
    expect(edit.changes[0]).toMatchObject({ to: 'rounded-xl', fromToken: '--card-radius' });
  });

  test('two corners are changed, undone and one redone', async ({ page }) => {
    await selectCard(page);
    await each(page).click();
    await set(page, 'Top left radius', '0');
    await expectCorners(card(page), ['0px', '8px', '8px', '8px']);
    // Pressed into, as a person would: the press ends the step before, however quickly the two changes follow.
    await corner(page, 'Top right').click();
    await set(page, 'Top right radius', '2');
    await expectCorners(card(page), ['0px', '2px', '8px', '8px']);
    await expect(page.locator('.changes .vals')).toContainText('rounded-(--card-radius) rounded-tl-none rounded-tr-xs');
    await page.keyboard.press('ControlOrMeta+z');
    await expectCorners(card(page), ['0px', '8px', '8px', '8px']);
    await page.keyboard.press('ControlOrMeta+z');
    await expectCorners(card(page), ['8px', '8px', '8px', '8px']);
    await expect(page.locator('.edit-list > li')).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expectCorners(card(page), ['0px', '8px', '8px', '8px']);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expectCorners(card(page), ['0px', '2px', '8px', '8px']);
  });

  test('at the panel’s narrowest the open fields fit, with their values readable', async ({ page }) => {
    await selectCard(page);
    const panel = page.getByRole('separator', { name: 'Resize the panel' });
    await panel.focus();
    await panel.press('Home');
    await each(page).click();
    await set(page, 'Top left radius', '0');
    for (const name of ['Border radius', 'Top left radius', 'Top right radius', 'Bottom left radius']) {
      const box = field(page, name);
      expect(await box.evaluate((el: HTMLInputElement) => el.scrollWidth <= el.clientWidth), name).toBe(true);
    }
    const group = page.locator('.group').filter({ has: each(page) });
    expect(await group.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });
});

test.describe('on a card whose radius is plain CSS', () => {
  test.beforeEach(({ request }) => clear(request, ''));
  test.afterEach(async ({ request }) => {
    fs.writeFileSync(css, original);
    await clear(request, '');
  });

  test('one corner is sent, applied to the file and verified', async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/__canvas/');
    const card = screen(page, 0).locator('.card').first();
    await expect(card).toBeVisible();
    await inspectorStarted(page, 0);
    await screenSettled(page, 0);
    await card.locator('.card-header').click();
    await page.getByRole('button', { name: 'Select parent' }).click();
    await expect(page.locator('.sel-name')).toHaveText('section.card');
    await each(page).click();
    await set(page, 'Top left radius', '0');
    await expectCorners(card, ['0px', '8px', '8px', '8px']);
    const radius = page.locator('label.field').filter({ has: field(page, 'Border radius') });
    await expect(radius).not.toHaveAttribute('title', /@media/);
    const edit = await sendOne(page, 'http://localhost:4410');
    expect(edit.changes).toEqual([{ prop: 'border-radius', from: '8px', to: '0px 8px 8px' }]);
    fs.writeFileSync(css, original.replace('border-radius: 8px;', 'border-radius: 0 8px 8px;'));
    await page.request.post('/__canvas/api/edits/status', { data: { id: edit.id, status: 'applied' } });
    await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 20_000 });
    await expect(corner(page, 'Top left')).toHaveValue('0');
  });

  async function pickPlainCard(page: Page) {
    await page.goto('/__canvas/');
    const card = screen(page, 0).locator('.card').first();
    await expect(card).toBeVisible();
    await inspectorStarted(page, 0);
    await screenSettled(page, 0);
    // A screen with a height of its own doesn't follow its page's, whose resize would measure the selection anyway.
    await page.locator('.device-label').first().click();
    const height = page.getByRole('textbox', { name: 'Screen height' });
    await height.fill('900');
    await height.press('Enter');
    await expect.poll(() => card.evaluate(() => innerHeight)).toBe(900);
    await screenSettled(page, 0);
    await card.locator('.card-header').click();
    await page.getByRole('button', { name: 'Select parent' }).click();
    await expect(page.locator('.sel-name')).toHaveText('section.card');
    await each(page).click();
    return card;
  }

  const writeRadius = (radius: string) =>
    fs.writeFileSync(css, original.replace('border-radius: 8px;', `border-radius: ${radius};`));

  test('a hot update that lands after the check has begun still reaches the fields', async ({ page }) => {
    test.setTimeout(60_000);
    const card = await pickPlainCard(page);
    await set(page, 'Top left radius', '0');
    const edit = await sendOne(page, 'http://localhost:4410');
    await page.request.post('/__canvas/api/edits/status', { data: { id: edit.id, status: 'applied' } });
    // The check has taken the preview away and the source says nothing new yet.
    await expectCorners(card, ['8px', '8px', '8px', '8px']);
    await expect(corner(page, 'Top left')).toHaveValue('8');
    writeRadius('0 8px 8px');
    await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 20_000 });
    await expect(corner(page, 'Top left')).toHaveValue('0');
  });

  test('a change to the styles keeps what is being typed, and is told once and no more', async ({ page }) => {
    const card = await pickPlainCard(page);
    await page.evaluate(() => {
      const counted = window as unknown as { reports: number };
      counted.reports = 0;
      addEventListener('message', (e) => {
        if (e.data?.type === 'selected' && e.data.again) counted.reports++;
      });
    });
    const reports = () => page.evaluate(() => (window as unknown as { reports: number }).reports);
    await field(page, 'Border radius').fill('3');
    writeRadius('12px');
    await expectCorners(card, ['12px', '12px', '12px', '12px']);
    await expect(corner(page, 'Top left')).toHaveValue('12');
    await expect(field(page, 'Border radius')).toHaveValue('3');
    await expect(field(page, 'Border radius')).toBeFocused();
    await page.waitForTimeout(1000);
    const told = await reports();
    expect(told).toBeLessThanOrEqual(2);
    await page.waitForTimeout(1500);
    expect(await reports()).toBe(told);
    await field(page, 'Border radius').press('Enter');
    await expectCorners(card, ['3px', '3px', '3px', '3px']);
  });

  test('a number over a corner’s own token is warned of, naming only that one', async ({ page }) => {
    await page.goto('/__canvas/');
    const card = screen(page, 0).locator('.card').first();
    await expect(card).toBeVisible();
    await inspectorStarted(page, 0);
    await screenSettled(page, 0);
    await card.evaluate((el) => {
      const style = el.ownerDocument.createElement('style');
      style.textContent = ':root { --a: 4px; --b: 6px } .card.card { border-radius: var(--a) 0 var(--b) 0 }';
      el.ownerDocument.head.append(style);
    });
    await card.locator('.card-header').click();
    await page.getByRole('button', { name: 'Select parent' }).click();
    await expect(page.locator('.sel-name')).toHaveText('section.card');
    const radius = page.locator('label.field').filter({ has: field(page, 'Border radius') });
    await set(page, 'Top left radius', '12');
    await expectCorners(card, ['12px', '0px', '6px', '0px']);
    await expect(radius).toHaveAttribute('title', /Replaces the token --a:/);
    await expect(page.locator('.changes .off-scale')).toHaveText('Replaces the token --a');
    await set(page, 'Border radius', '3');
    await expect(page.locator('.changes .off-scale')).toHaveText('Replaces the tokens --a, --b');
  });

  test('a radius that differs by width is warned of at all widths', async ({ page }) => {
    await page.goto('/__canvas/');
    const card = screen(page, 0).locator('.card').first();
    await expect(card).toBeVisible();
    await inspectorStarted(page, 0);
    await screenSettled(page, 0);
    await card.evaluate((el) => {
      const style = el.ownerDocument.createElement('style');
      style.textContent = '@media (min-width: 5000px) { .card { border-radius: 2px } }';
      el.ownerDocument.head.append(style);
    });
    await card.locator('.card-header').click();
    await page.getByRole('button', { name: 'Select parent' }).click();
    await expect(page.locator('.sel-name')).toHaveText('section.card');
    await each(page).click();
    await set(page, 'Top left radius', '0');
    await expectCorners(card, ['0px', '8px', '8px', '8px']);
    const radius = page.locator('label.field').filter({ has: field(page, 'Border radius') });
    await expect(radius).toHaveAttribute('title', /@media \(min-width: 5000px\) also sets this radius/);
    await expect(radius).toHaveClass(/is-off-scale/);
  });
});
