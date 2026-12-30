import { inspectorStarted, pickColor, screen as screenAt, screenSettled, showComments } from './helpers.ts';
import { expect, type Page, test } from './test.ts';

// The canvas in front of fixtures/tailwind-html, which detection reads as a Tailwind 4 project.
test.use({ baseURL: 'http://localhost:4411' });

const screen = (page: Page) => page.locator('.device iframe').first().contentFrame();

// The board is saved in the project, not per browser, so each test starts by clearing it.
test.beforeEach(async ({ request }) => {
  await request.delete('/__canvas/api/board/saved');
});

async function selectHeader(page: Page) {
  await page.goto('/__canvas/');
  await expect(screen(page).locator('.card-header')).toBeVisible();
  await screen(page).locator('.card-header').click();
  await expect(page.locator('.sel-name')).toHaveText('div.card-header');
}

const change = (page: Page, prop: string) =>
  page.locator('.changes li').filter({ has: page.locator('.prop', { hasText: new RegExp(`^${prop}`) }) });

test('detects Tailwind and steps through its scale, recording class swaps', async ({ page }) => {
  await selectHeader(page);
  await expect(page.locator('.board-title')).toHaveText(/Tailwind 4$/);

  // Padding top is 12px from `py-3`; one step up is the scale's next value, 14px.
  const top = page.locator('.field[title^="padding-top"] input');
  await top.click();
  await top.press('ArrowUp');
  await expect(screen(page).locator('.card-header')).toHaveCSS('padding-top', '14px');
  await expect(change(page, 'padding-top')).toHaveText(/py-3\s*pt-3\.5/);

  // Font size 14px (`text-sm`) steps to the next named size, not 15px.
  const size = page.locator('.field[title^="font-size"] input');
  await size.click();
  await size.press('ArrowUp');
  await expect(screen(page).locator('.card-header')).toHaveCSS('font-size', '16px');
  await expect(change(page, 'font-size')).toHaveText(/text-sm\s*text-base/);
});

test('writes a device-only change with the matching breakpoint prefix', async ({ page }) => {
  await selectHeader(page);
  const only = page.getByRole('radio', { name: /only$/ });
  await only.click();
  await expect(only).toBeChecked();
  // Read once it has arrived: a colour halfway through its change is unlike any other.
  const ground = (el: Element) => {
    for (const change of el.getAnimations()) change.finish();
    return getComputedStyle(el).backgroundColor;
  };
  const limited = await only.evaluate(ground);
  // A choice that limits what an edit reaches stays apart from one that only filters a list, as Comments' Open does.
  await showComments(page);
  expect(limited).not.toBe(await page.getByRole('radio', { name: 'Open' }).evaluate(ground));
  await page.getByRole('tab', { name: 'Controls' }).click();
  const left = page.locator('.field[title^="padding-left"] input');
  await left.click();
  await left.press('ArrowUp');
  // The default screen is Laptop (1280–1439px): Tailwind's `xl` up to 1440px.
  await expect(change(page, 'padding-left')).toHaveText(/16px\s*xl:max-\[1440px\]:pl-5/);
});

test('steps back to the original and drops the change, even though the payload holds classes', async ({ page }) => {
  await selectHeader(page);
  const top = page.locator('.field[title^="padding-top"] input');
  await top.click();
  await top.press('ArrowUp');
  await expect(page.locator('.changes li')).toHaveCount(1);
  await top.press('ArrowDown');
  await expect(page.locator('.changes li')).toHaveCount(0);
  await expect(screen(page).locator('.card-header')).toHaveCSS('padding-top', '12px');
});

test('warns when a typed value is off the scale, and still records it', async ({ page }) => {
  await selectHeader(page);
  const top = page.locator('.field[title^="padding-top"]');
  await top.locator('input').fill('13.5');
  await top.locator('input').press('Enter');
  await expect(screen(page).locator('.card-header')).toHaveCSS('padding-top', '13.5px');
  await expect(top).toHaveClass(/is-off-scale/);
  await expect(change(page, 'padding-top')).toHaveText(/py-3\s*pt-\[13\.5px\]\s*Off the Tailwind scale/);

  // One step snaps back onto the scale and the warning goes.
  await top.locator('input').press('ArrowUp');
  await expect(change(page, 'padding-top')).toHaveText(/py-3\s*pt-3\.5$/);
  await expect(top).not.toHaveClass(/is-off-scale/);
});

test('writes a step the theme names, and calls it on the scale', async ({ page }) => {
  await selectHeader(page);
  const top = page.locator('.field[title^="padding-top"]');
  await top.locator('input').fill('40');
  await top.locator('input').press('Enter');
  await expect(screen(page).locator('.card-header')).toHaveCSS('padding-top', '40px');
  await expect(change(page, 'padding-top')).toHaveText(/py-3\s*pt-gutter$/);
  await expect(top).not.toHaveClass(/is-off-scale/);
});

/** Play Claude's part: report the edit applied, as `mark_applied` would. */
async function claudeApplies(page: Page) {
  const [held] = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  await page.request.post('/__canvas/api/edits/status', { data: { id: held.id, status: 'applied' } });
}

async function sendPaddingStep(page: Page) {
  await selectHeader(page);
  const top = page.locator('.field[title^="padding-top"] input');
  await top.click();
  await top.press('ArrowUp');
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
}

test('verifies an applied edit by measuring the page, even after its classes change', async ({ page }) => {
  await sendPaddingStep(page);
  // The source change, as HMR would deliver it: py-3 becomes pt-3.5 pb-3, so the old selector no longer matches.
  await screen(page)
    .locator('.card-header')
    .evaluate((el) => {
      el.classList.replace('py-3', 'pt-3.5');
      el.classList.add('pb-3');
    });
  await claudeApplies(page);
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 15_000 });
  // The preview is gone: the 14px now comes from the class.
  await expect(screen(page).locator('.card-header')).toHaveCSS('padding-top', '14px');
  await expect(screen(page).locator('.card-header')).not.toHaveAttribute('style', /padding-top/);
  await page.getByRole('button', { name: 'Discard edit' }).click();
});

/** The padding step sent, applied and verified: the source now has `pt-3.5 pb-3`, as HMR would deliver it. */
async function verifiedPaddingStep(page: Page) {
  await sendPaddingStep(page);
  await screen(page)
    .locator('.card-header')
    .evaluate((el) => {
      el.classList.replace('py-3', 'pt-3.5');
      el.classList.add('pb-3');
    });
  await claudeApplies(page);
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 15_000 });
}

test('changing a verified edit again starts from what the source holds, and goes out as the same edit', async ({
  page,
}) => {
  await verifiedPaddingStep(page);
  const [first] = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  const top = page.locator('.field[title^="padding-top"] input');
  await top.click();
  await top.press('ArrowUp');
  // From the class the source has now (`pt-3.5`), not the first one (`py-3`).
  await expect(change(page, 'padding-top')).toHaveText(/pt-3\.5\s*pt-4/);
  await expect(screen(page).locator('.card-header')).toHaveCSS('padding-top', '16px');
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  const [second] = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  expect(second.id).toBe(first.id);
  expect(second.changes).toEqual([expect.objectContaining({ prop: 'padding-top', from: 'pt-3.5', to: 'pt-4' })]);
  await page.getByRole('button', { name: 'Discard edit' }).click();
});

test('going back to the value from before a verified edit is a real edit, while the source holds the new one', async ({
  page,
}) => {
  await verifiedPaddingStep(page);
  const top = page.locator('.field[title^="padding-top"] input');
  await top.fill('12');
  await top.press('Enter');
  await expect(screen(page).locator('.card-header')).toHaveCSS('padding-top', '12px');
  await expect(change(page, 'padding-top')).toHaveText(/pt-3\.5\s*pt-3$/);
  // Stepping back up to what the source holds drops it, and the page shows that again.
  await top.press('ArrowUp');
  await expect(page.locator('.changes li')).toHaveCount(0);
  await expect(screen(page).locator('.card-header')).toHaveCSS('padding-top', '14px');
  // Claude still holds the verified edit it was sent: take it back, as the next test starts clean.
  const [held] = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  await page.request.post('/__canvas/api/edits/withdraw', { data: { ids: [held.id] } });
});

test('undo past a verified edit that was changed again and sent starts from what the source holds', async ({
  page,
}) => {
  await verifiedPaddingStep(page);
  const top = page.locator('.field[title^="padding-top"] input');
  await top.click();
  await top.press('ArrowUp');
  await expect(change(page, 'padding-top')).toHaveText(/pt-3\.5\s*pt-4/);
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  // The source now holds the second value, 16px (the fixture's stylesheet has `p-4` for it, as Claude mapped `pt-4`).
  await screen(page)
    .locator('.card-header')
    .evaluate((el) => el.classList.replace('pt-3.5', 'p-4'));
  await claudeApplies(page);
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  // Undo puts the first edit back, as a change from what the source holds (pt-4), not from where it began (py-3).
  await expect(change(page, 'padding-top')).toHaveText(/pt-4\s*pt-3\.5$/);
  await expect(page.locator('.edit-state')).toHaveText('Changed since sent');
  // The next change builds on that: one step up from pt-3.5 goes back to what the source holds, which is no change.
  await top.click();
  await top.press('ArrowUp');
  await expect(page.locator('.changes li')).toHaveCount(0);
  const [held] = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  await page.request.post('/__canvas/api/edits/withdraw', { data: { ids: [held.id] } });
});

test('fails an applied edit that did not land, with the difference, and shows the preview again', async ({ page }) => {
  test.setTimeout(40_000);
  await sendPaddingStep(page);
  await claudeApplies(page);
  await expect(page.locator('.edit-state')).toHaveText(
    'Failed: padding-top: wanted 14px, got 12px (the page was reloaded after the apply and still shows this)',
    {
      timeout: 20_000,
    },
  );
  await expect(screen(page).locator('.card-header')).toHaveCSS('padding-top', '14px');
  await expect(page.getByRole('button', { name: /^Send 1 edit to Claude$/ })).toBeEnabled();
  await page.getByRole('button', { name: 'Discard edit' }).click();
});

test('verifies a value the page has to work out, typed in rem', async ({ page }) => {
  await selectHeader(page);
  const top = page.locator('.field[title^="padding-top"] input');
  await top.fill('1rem');
  await top.press('Enter');
  await expect(screen(page).locator('.card-header')).toHaveCSS('padding-top', '16px');
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  // The source change: `p-4` is 16px, which is what 1rem comes to here.
  await screen(page)
    .locator('.card-header')
    .evaluate((el) => el.classList.replace('py-3', 'p-4'));
  await claudeApplies(page);
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Discard edit' }).click();
});

test('typing 16px over a verified 1rem is no change: the page works the rem out', async ({ page }) => {
  await selectHeader(page);
  const top = page.locator('.field[title^="padding-top"] input');
  await top.fill('1rem');
  await top.press('Enter');
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  await screen(page)
    .locator('.card-header')
    .evaluate((el) => el.classList.replace('py-3', 'p-4'));
  await claudeApplies(page);
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 15_000 });
  await top.fill('20');
  await top.press('Enter');
  await expect(change(page, 'padding-top')).toHaveText(/pt-\[1rem\]\s*pt-5/);
  await expect(page.locator('.edit-state')).toHaveText('Changed since sent');
  await expect(screen(page).locator('.card-header')).toHaveCSS('padding-top', '20px');
  await top.fill('16');
  await top.press('Enter');
  // The source holds 1rem, which is 16px here: nothing is changed.
  await expect(page.locator('.changes li')).toHaveCount(0);
  const [held] = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  await page.request.post('/__canvas/api/edits/withdraw', { data: { ids: [held.id] } });
});

test('verifies a picked colour Claude mapped to a palette class, which computes to oklch()', async ({ page }) => {
  await selectHeader(page);
  await pickColor(page.locator('.field[title^="color"]'), '#fb2c36');
  await expect(change(page, 'color')).toHaveText(/text-\[#fb2c36\]$/);
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  // The source change: Tailwind 4's `text-red-500`.
  await screen(page)
    .locator('head')
    .evaluate((head) => {
      const style = document.createElement('style');
      style.textContent = '.card-header { color: oklch(0.637 0.237 25.331); }';
      head.append(style);
    });
  await claudeApplies(page);
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Discard edit' }).click();
});

test('sets and keeps a colour’s alpha, written as Tailwind’s modifier', async ({ page }) => {
  await selectHeader(page);
  const header = screen(page).locator('.card-header');
  const alpha = page.locator('.field[title^="color"] input[aria-label="color alpha"]');
  await expect(alpha).toHaveValue('100%');

  // Alpha alone: the colour stays.
  await alpha.fill('50');
  await alpha.press('Enter');
  await expect(header).toHaveCSS('color', 'rgba(31, 35, 40, 0.5)');
  await expect(change(page, 'color')).toHaveText(/text-\[#1f2328\]\/50$/);
  await expect(alpha).toHaveValue('50%');

  // Picking a colour keeps the alpha it had.
  await pickColor(page.locator('.field[title^="color"]'), '#1f6feb');
  await expect(header).toHaveCSS('color', 'rgba(31, 111, 235, 0.5)');
  await expect(change(page, 'color')).toHaveText(/text-\[#1f6feb\]\/50$/);
  await expect(alpha).toHaveValue('50%');

  // The arrows step it by one, and ten with Shift.
  await alpha.press('ArrowUp');
  await expect(header).toHaveCSS('color', 'rgba(31, 111, 235, 0.51)');
  await alpha.press('Shift+ArrowUp');
  await expect(alpha).toHaveValue('61%');

  // Back to opaque is a plain colour again.
  await alpha.fill('100');
  await alpha.press('Enter');
  await expect(header).toHaveCSS('color', 'rgb(31, 111, 235)');
  await expect(change(page, 'color')).toHaveText(/text-\[#1f6feb\]$/);
});

test('switches every screen to the app’s dark theme and back', async ({ page }) => {
  await page.goto('/__canvas/');
  await expect(screen(page).locator('.card-header')).toBeVisible();
  await page.keyboard.press('f');
  await expect(page.locator('.device')).toHaveCount(2);
  const html = (i: number) => page.locator('.device iframe').nth(i).contentFrame().locator('html');

  await page.getByRole('button', { name: 'Theme' }).click();
  await page.getByRole('menuitemradio', { name: 'Dark' }).click();
  await expect(html(0)).toHaveClass(/\bdark\b/);
  await expect(html(1)).toHaveClass(/\bdark\b/);

  await page.getByRole('button', { name: 'Dark' }).click();
  await page.getByRole('menuitemradio', { name: 'App default' }).click();
  await expect(html(0)).not.toHaveClass(/\bdark\b/);
});

test('stays quiet with an element selected while a theme switch is detected', async ({ page }) => {
  await selectHeader(page);
  // Count the theme messages the page receives for a second: a render loop would send hundreds.
  const count = await screen(page)
    .locator('body')
    .evaluate(
      () =>
        new Promise<number>((resolve) => {
          let n = 0;
          window.addEventListener('message', (e) => {
            if ((e.data as { type?: string })?.type === 'set-theme') n++;
          });
          setTimeout(() => resolve(n), 1000);
        }),
    );
  expect(count).toBeLessThan(3);
});

// variants.html has a card with `p-2 md:p-6`: 8px, and 24px from 768px up, so on a wide screen the variant's class is
// the one in force and a change to the base class `p-2` is not what that screen shows.
async function showVariants(page: Page, devices: string[]) {
  await page.goto('/__canvas/');
  await expect(screenAt(page, 0).locator('.card-header')).toBeVisible();
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4411/__canvas/mcp')));
  await client.callTool({ name: 'add_screens', arguments: { pages: [{ page: '/variants.html' }], devices } });
  await client.close();
  await expect(page.locator('.device')).toHaveCount(1 + devices.length);
  for (let i = 1; i <= devices.length; i++) {
    await expect(screenAt(page, i).locator('.variant-card')).toBeVisible();
    await inspectorStarted(page, i);
    await screenSettled(page, i);
  }
}

/** Select the card in screen `i`, and step its top padding up once. */
async function stepVariantPadding(page: Page, i: number) {
  await screenAt(page, i).locator('.variant-card').click();
  await expect(page.locator('.sel-name')).toHaveText('div.variant-card');
  const top = page.locator('.field[title^="padding-top"]');
  await top.locator('input').click();
  await top.locator('input').press('ArrowUp');
  return top;
}

test('a change the width variant’s class overrides is warned about, sent with the class, and verified where the base class shows', async ({
  page,
}) => {
  await showVariants(page, ['Laptop', 'Mobile']);
  const top = await stepVariantPadding(page, 1);
  await expect(screenAt(page, 1).locator('.variant-card')).toHaveCSS('padding-top', '28px');
  await expect(top).toHaveClass(/is-off-scale/);
  await expect(top).toHaveAttribute('title', /md:p-6 sets this at this width.*base class/);
  await expect(change(page, 'padding-top')).toHaveText(/p-2\s*pt-7\s*md:p-6 sets this at this width/);

  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  const [held] = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  expect(held.changes).toEqual([
    expect.objectContaining({ prop: 'padding-top', from: 'p-2', to: 'pt-7', overriddenBy: 'md:p-6' }),
  ]);

  // The source change, as HMR delivers it to every screen: `pt-7` joins `p-2`. The wide screen goes on showing 24px.
  for (const i of [1, 2])
    await screenAt(page, i)
      .locator('.variant-card')
      .evaluate((el) => el.classList.add('pt-7'));
  await claudeApplies(page);
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 15_000 });
  await expect(screenAt(page, 1).locator('.variant-card')).toHaveCSS('padding-top', '24px');
  await expect(screenAt(page, 2).locator('.variant-card')).toHaveCSS('padding-top', '28px');
  await page.getByRole('button', { name: 'Discard edit' }).click();
});

test('stays applied, and says why, when every open screen shows the variant’s class', async ({ page }) => {
  await showVariants(page, ['Laptop', 'Tablet']);
  await stepVariantPadding(page, 1);
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  for (const i of [1, 2])
    await screenAt(page, i)
      .locator('.variant-card')
      .evaluate((el) => el.classList.add('pt-7'));
  await claudeApplies(page);
  await expect(page.locator('.edit-unchecked')).toContainText('base class');
  await expect(page.locator('.edit-state')).toHaveText('Applied, checking…');
  await page.getByRole('button', { name: 'Discard edit' }).click();
});

test('a change in a screen where the base class is in force carries no warning', async ({ page }) => {
  await showVariants(page, ['Mobile']);
  const top = await stepVariantPadding(page, 1);
  await expect(screenAt(page, 1).locator('.variant-card')).toHaveCSS('padding-top', '10px');
  await expect(top).not.toHaveClass(/is-off-scale/);
  await expect(change(page, 'padding-top')).not.toContainText('sets this at this width');
});

// variants.html has a card with `p-2 dark:p-6` (24px while the root has `.dark`) and one with `p-2 hover:p-6`.
/** Turn screen `i` dark or light, as a theme toggle in the page would. */
const theme = (page: Page, i: number, dark: boolean) =>
  screenAt(page, i)
    .locator('html')
    .evaluate((el, on) => el.classList.toggle('dark', on), dark);

/** Select `card` in screen `i`, step its top padding up once and send it. */
async function sendCardStep(page: Page, i: number, card: string) {
  await screenAt(page, i).locator(card).click();
  await expect(page.locator('.sel-name')).toHaveText(`div${card}`);
  const top = page.locator('.field[title^="padding-top"]');
  await top.locator('input').click();
  await top.locator('input').press('ArrowUp');
  return top;
}

const send = async (page: Page) => {
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
};

/** The source change, as HMR delivers it to a screen: the new class joins the old ones. */
const applied = (page: Page, i: number, card: string, cls: string) =>
  screenAt(page, i)
    .locator(card)
    .evaluate((el, name) => el.classList.add(name), cls);

test('a change under a dark: class in force is warned about, and stays applied where no screen can show it', async ({
  page,
}) => {
  await showVariants(page, ['Laptop']);
  await theme(page, 1, true);
  const top = await sendCardStep(page, 1, '.theme-card');
  await expect(top).toHaveAttribute('title', /dark:p-6 sets this here.*base class/);
  await expect(change(page, 'padding-top')).toHaveText(/p-2\s*pt-7\s*dark:p-6 sets this here/);
  await send(page);
  const [held] = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  expect(held.changes).toEqual([
    expect.objectContaining({ prop: 'padding-top', from: 'p-2', to: 'pt-7', overriddenBy: 'dark:p-6' }),
  ]);
  await applied(page, 1, '.theme-card', 'pt-7');
  await claudeApplies(page);
  await expect(page.locator('.edit-unchecked')).toContainText('base class', { timeout: 20_000 });
  await expect(page.locator('.edit-state')).toHaveText('Applied, checking…');
  await page.getByRole('button', { name: 'Discard edit' }).click();
});

test('a change under a dark: class is verified in a screen that shows the light theme', async ({ page }) => {
  await showVariants(page, ['Laptop', 'Tablet']);
  await theme(page, 1, true);
  await sendCardStep(page, 1, '.theme-card');
  await send(page);
  for (const i of [1, 2]) await applied(page, i, '.theme-card', 'pt-7');
  await claudeApplies(page);
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Discard edit' }).click();
});

test('a change the source never got still fails where the dark: class is not in force', async ({ page }) => {
  await showVariants(page, ['Laptop']);
  await sendCardStep(page, 1, '.theme-card');
  await expect(change(page, 'padding-top')).not.toContainText('sets this');
  await send(page);
  await claudeApplies(page);
  await expect(page.locator('.edit-state')).toContainText('Failed: padding-top: wanted 10px, got 8px', {
    timeout: 30_000,
  });
  await page.getByRole('button', { name: 'Discard edit' }).click();
});

test('a change under a hover: class is never failed for the hover: with the pointer on the element it stays applied', async ({
  page,
}) => {
  await showVariants(page, ['Laptop']);
  // The click that selects leaves the pointer on the card: the warning is only words, with no flag for verification.
  const top = await sendCardStep(page, 1, '.hover-card');
  await expect(top).toHaveClass(/is-off-scale/);
  await expect(top).toHaveAttribute('title', /hover:p-6 also sets this: while hover: applies/);
  await expect(change(page, 'padding-top')).toHaveText(/p-2\s*pt-2\.5\s*hover:p-6 also sets this/);
  await send(page);
  const [held] = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  expect(held.changes[0]).not.toHaveProperty('overriddenBy');
  await applied(page, 1, '.hover-card', 'pt-7');
  await screenAt(page, 1).locator('.hover-card').hover();
  await claudeApplies(page);
  await expect(page.locator('.edit-unchecked')).toContainText('base class', { timeout: 20_000 });
  await expect(page.locator('.edit-state')).toHaveText('Applied, checking…');
  await page.getByRole('button', { name: 'Discard edit' }).click();
});

test.describe('a theme that takes spacing away, imported by an alias', () => {
  test.use({ baseURL: 'http://localhost:4486' });

  test('offers the named step only, and calls a numbered value off the scale', async ({ page }, info) => {
    await page.goto('/__canvas/');
    await screen(page).locator('.card').click();
    await expect(page.locator('.sel-name')).toHaveText('section.card');
    const top = page.locator('.field[title^="padding-top"] input');

    await top.fill('16px');
    await top.press('Enter');
    await expect(screen(page).locator('.card')).toHaveCSS('padding-top', '16px');
    await expect(change(page, 'padding-top')).toContainText('pt-[16px]');
    await expect(change(page, 'padding-top').locator('.off-scale')).toBeVisible();
    await page.screenshot({ path: info.outputPath('no-numbered-step.png') });

    await top.press('ArrowUp');
    await expect(change(page, 'padding-top')).toContainText('pt-gutter');
    await expect(screen(page).locator('.card')).toHaveCSS('padding-top', '40px');
  });
});

// A class name too long for the edits list's row is cut short, and read in full on hover and to assistive tech.
test('cuts a very long class name short in its row, keeping all of it on hover and to a screen reader', async ({
  page,
}) => {
  const long = 'pt-[var(--very-long-spacing-token-name-that-the-card-header-uses-in-this-project,12px)]';
  const frames = [{ id: 'f_long', path: '/long-class.html', device: 'Laptop', x: 0, y: 0 }];
  await page.request.post('/__canvas/api/board/saved', { data: { version: 2, frames, notes: [], connectors: [] } });
  await page.goto('/__canvas/');
  await inspectorStarted(page, 0);
  await screen(page).locator('.long-card').click();
  const top = page.locator('.field[title^="padding-top"] input');
  await top.click();
  await top.press('ArrowUp');
  const row = change(page, 'padding-top');
  const from = row.locator('.from');
  await expect(from).toHaveText(long);
  // The whole name is in the row's text, so a screen reader reads it, and hovering the pair says it.
  await expect(row).toContainText(long);
  await expect(row.locator('.vals')).toHaveAttribute(
    'title',
    new RegExp(`^${long.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} → `),
  );
  expect(await from.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  // The new class beside it is whole, and nothing runs past the row.
  expect(await row.locator('.to').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const past = await row.evaluate((li) => {
    const right = li.getBoundingClientRect().right;
    return [...li.querySelectorAll('.vals, .from, .to')].some((el) => el.getBoundingClientRect().right > right + 0.5);
  });
  expect(past).toBe(false);
  if (process.env.CANVAS_SHOTS)
    await page
      .locator('.edit-list li')
      .first()
      .screenshot({ path: `${process.env.CANVAS_SHOTS}/long-class.png` });
});

const widthField = (page: Page) => page.locator('input[aria-label="Border width"]');
const shadowSelect = (page: Page) => page.locator('.field.labelled', { hasText: 'Shadow' }).locator('select');

test('sets a border and a shadow in Tailwind’s classes and verifies them once the source has them', async ({
  page,
}) => {
  await selectHeader(page);
  const header = screen(page).locator('.card-header');
  await widthField(page).fill('2');
  await widthField(page).press('Enter');
  // This fixture has no preflight, so the page's border style is none: the width takes a style with it.
  await expect(header).toHaveCSS('border-top-width', '2px');
  await expect(header).toHaveCSS('border-left-style', 'solid');
  await expect(change(page, 'border-width')).toHaveText(/0px\s*border-2$/);
  await expect(change(page, 'border-style')).toHaveText(/none\s*border-solid$/);
  await pickColor(
    page.locator('.field.color').filter({ has: page.getByRole('button', { name: /^Colour, / }) }),
    '#1f6feb',
  );
  await expect(header).toHaveCSS('border-bottom-color', 'rgb(31, 111, 235)');
  await expect(change(page, 'border-color')).toHaveText(/border-\[#1f6feb\]$/);
  await shadowSelect(page).selectOption({ label: 'md' });
  await expect(header).toHaveCSS('box-shadow', /0px 4px 6px -1px/);
  await expect(change(page, 'box-shadow')).toHaveText(/none\s*shadow-md$/);

  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  await header.evaluate((el) => el.classList.add('border-2', 'border-solid', 'border-[#1f6feb]', 'shadow-md'));
  await claudeApplies(page);
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 15_000 });
  await expect(header).not.toHaveAttribute('style', /border|shadow/);
  await page.getByRole('button', { name: 'Discard edit' }).click();
});

test('says when a border’s sides differ, and a width set then covers all four and comes off whole', async ({
  page,
}) => {
  await page.goto('/__canvas/');
  const header = screen(page).locator('.card-header');
  await expect(header).toBeVisible();
  await header.evaluate((el) => (el as HTMLElement).setAttribute('style', 'border-bottom: 3px solid rgb(255, 0, 0)'));
  await header.click();
  await expect(widthField(page)).toHaveValue('');
  await expect(widthField(page)).toHaveAttribute('placeholder', 'Mixed');
  await widthField(page).fill('1');
  await widthField(page).press('Enter');
  await expect(header).toHaveCSS('border-top-width', '1px');
  await expect(header).toHaveCSS('border-bottom-width', '1px');
  await page.getByRole('button', { name: 'Discard edit' }).click();
  // The page's own bottom border is back as it was.
  await expect(header).toHaveCSS('border-bottom-width', '3px');
  await expect(header).toHaveCSS('border-top-width', '0px');
});

test('edits the first layer of a shadow that has no name, keeping the rest', async ({ page }) => {
  await page.goto('/__canvas/');
  const header = screen(page).locator('.card-header');
  await expect(header).toBeVisible();
  await header.evaluate((el) => (el as HTMLElement).setAttribute('style', 'box-shadow: 0 1px 3px red, 0 0 0 1px blue'));
  await header.click();
  await expect(shadowSelect(page)).toHaveValue(/red|rgb/);
  await expect(page.locator('.shadow-more')).toHaveText('1 more layer is kept');
  const blur = page.locator('input[aria-label="Shadow blur"]');
  await blur.fill('8');
  await blur.press('Enter');
  await expect(header).toHaveCSS('box-shadow', 'rgb(255, 0, 0) 0px 1px 8px 0px, rgb(0, 0, 255) 0px 0px 0px 1px');
  await expect(change(page, 'box-shadow')).toHaveText(/shadow-\[0px_1px_8px_0px_#ff0000,0px_0px_0px_1px_#0000ff\]/);
  await page.getByRole('button', { name: 'Discard edit' }).click();
});
