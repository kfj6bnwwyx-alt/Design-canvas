import { inspectorStarted, pickColor, screenSettled } from './helpers.ts';
import { expect, type Locator, type Page, test } from './test.ts';

// The canvas in front of fixtures/bootstrap-html, which detection reads as a Bootstrap 5 project.
test.use({ baseURL: 'http://localhost:4418' });

const screen = (page: Page) => page.locator('.device iframe').first().contentFrame();

// The board is saved in the project, not per browser, so each test starts by clearing it.
test.beforeEach(async ({ request }) => {
  await request.delete('/__canvas/api/board/saved');
});

const change = (page: Page, prop: string) =>
  page.locator('.changes li').filter({ has: page.locator('.prop', { hasText: new RegExp(`^${prop}`) }) });

test('a colour’s alpha is written as Bootstrap’s opacity class when it is one of its steps, and raw CSS when not', async ({
  page,
}) => {
  await page.goto('/__canvas/');
  const header = screen(page).locator('.card-header');
  await expect(header).toBeVisible();
  await header.click();
  await expect(page.locator('.sel-name')).toHaveText('div.card-header');
  const alpha = page.locator('.field[title^="color"] input[aria-label="color alpha"]');
  await expect(alpha).toHaveValue('100%');

  // 50% is a step of `text-opacity-*`: the class swaps beside the colour's.
  await alpha.fill('50');
  await alpha.press('Enter');
  await expect(header).toHaveCSS('color', 'rgba(13, 110, 253, 0.5)');
  await expect(change(page, 'color')).toHaveText(/text-primary text-opacity-50$/);

  // 37% isn't one: the colour goes as CSS, as any colour off the theme does.
  await alpha.fill('37');
  await alpha.press('Enter');
  await expect(header).toHaveCSS('color', 'rgba(13, 110, 253, 0.37)');
  await expect(change(page, 'color')).toHaveText(/#0d6efd5e$/);

  // Opaque again is the colour the page began with: the change is gone.
  await alpha.fill('100');
  await alpha.press('Enter');
  await expect(header).toHaveCSS('color', 'rgb(13, 110, 253)');
  await expect(change(page, 'color')).toHaveCount(0);
});

// `theme.scss` adds a `brand` theme colour and sets `$border-radius-lg` to .75rem, so `rounded-3` is 12px here.
test('an edit names the project’s own theme colour and corners, not Bootstrap’s defaults', async ({ page }) => {
  await page.goto('/__canvas/');
  const note = screen(page).locator('p.note');
  await expect(note).toBeVisible();
  await note.click();
  await expect(page.locator('.sel-name')).toHaveText('p.note');

  // `brand` is a class only this project has: its alpha is the opacity class beside it.
  const alpha = page.locator('.field[title^="color"] input[aria-label="color alpha"]');
  await alpha.fill('50');
  await alpha.press('Enter');
  await expect(note).toHaveCSS('color', 'rgba(123, 44, 191, 0.5)');
  await expect(change(page, 'color')).toHaveText(/text-brand text-opacity-50$/);

  // 8px is `rounded-3` in Bootstrap's defaults and no class in this project; 16px is `rounded-4` in both.
  const radius = page.locator('input[aria-label="Border radius"]');
  await radius.fill('8');
  await radius.press('Enter');
  await expect(note).toHaveCSS('border-radius', '8px');
  await expect(change(page, 'border-radius')).toHaveText(/8px$/);
  await radius.fill('16');
  await radius.press('Enter');
  await expect(note).toHaveCSS('border-radius', '16px');
  await expect(change(page, 'border-radius')).toHaveText(/rounded-4$/);
});

type Noted = Window & { lastResize?: number };

/** Note from now on when the page's window last changed size. */
const watchWindow = (target: Locator) =>
  target.evaluate(() => {
    const noted = window as Noted;
    noted.lastResize = performance.now();
    window.addEventListener('resize', () => {
      noted.lastResize = performance.now();
    });
  });

/** Wait until the page's window has kept its size long enough for what a change sets off to be over. */
const windowQuiet = (target: Locator) =>
  expect
    .poll(() => target.evaluate(() => performance.now() - ((window as Noted).lastResize ?? 0)), { timeout: 15_000 })
    .toBeGreaterThan(2000);

// The pointer is on the button when it is picked, so the page shows its hover state; the panel is read with the pointer
// gone to it, and names the resting state's tokens.
for (const [name, text, fill, hovered] of [
  ['btn-outline-primary', 'rgb(13, 110, 253)', 'rgba(0, 0, 0, 0)', 'rgb(13, 110, 253)'],
  ['btn-primary', 'rgb(255, 255, 255)', 'rgb(13, 110, 253)', 'rgb(11, 94, 215)'],
]) {
  test(`a ${name} button’s fields name its resting tokens once the pointer has left it`, async ({ page }) => {
    await page.goto('/__canvas/');
    const button = screen(page).locator(`.${name}`);
    await expect(button).toBeVisible();
    await inspectorStarted(page, 0);
    await screenSettled(page, 0);
    // Something selected first, so what a first selection sets off (the panel, the screen's measuring) is over.
    await screen(page).locator('.card-header').click();
    await expect(page.locator('.sel-name')).toHaveText('div.card-header');
    await screenSettled(page, 0);
    // A person rests on a button before clicking it, and the hover colours have arrived by then.
    await button.hover();
    await expect(button).toHaveCSS('background-color', hovered);
    await watchWindow(button);
    await button.click();
    await expect(page.locator('.sel-name')).toHaveText('button.btn');
    // The board measures the screen after a selection, which measures the selection again while the pointer is on it.
    await windowQuiet(button);
    const colour = (label: string) => page.locator('.field.color').filter({ hasText: label });
    // While the pointer is on it, the hover state is what the page shows.
    await expect(colour('Fill').locator('.color-value')).toHaveText('--bs-btn-hover-bg');
    await page.locator('.sel-name').hover();
    await expect(colour('Text')).toHaveAttribute('title', `color: ${text}, from --bs-btn-color`);
    await expect(colour('Fill')).toHaveAttribute('title', `background-color: ${fill}, from --bs-btn-bg`);
    await expect(colour('Text').locator('.color-value')).toHaveText('--bs-btn-color');
  });
}

test.describe('a customised build and no Sass', () => {
  test.use({ baseURL: 'http://localhost:4489' });

  test('steps by the spacers of the build, with no live page asked', async ({ page }, info) => {
    await page.goto('/__canvas/');
    const card = screen(page).locator('.card');
    await expect(card).toBeVisible();
    await card.click();
    await expect(page.locator('.sel-name')).toHaveText('section.card');
    const top = page.locator('.field[title^="padding-top"] input');
    await top.click();
    await top.press('ArrowDown');
    // 22px is the build's `p-3`: the step below is its `p-2`, 8px. Bootstrap's own scale would give 16px.
    await expect(card).toHaveCSS('padding-top', '8px');
    await expect(change(page, 'padding-top')).toHaveText(/p-3\s*pt-2/);
    await expect(change(page, 'padding-top').locator('.off-scale')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('build-spacers.png') });
  });
});

test('sets a border and a shadow in Bootstrap’s classes and verifies them once the source has them', async ({
  page,
}) => {
  await page.goto('/__canvas/');
  const note = screen(page).locator('p.note');
  await expect(note).toBeVisible();
  await note.click();
  await expect(page.locator('.sel-name')).toHaveText('p.note');
  const width = page.locator('input[aria-label="Border width"]');
  await width.fill('2');
  await width.press('Enter');
  await expect(note).toHaveCSS('border-top-width', '2px');
  await expect(change(page, 'border-width')).toHaveText(/0px\s*border border-2$/);
  await expect(change(page, 'border-style')).toHaveText(/none\s*border$/);
  await pickColor(
    page.locator('.field.color').filter({ has: page.getByRole('button', { name: /^Colour, / }) }),
    '#198754',
  );
  await expect(note).toHaveCSS('border-top-color', 'rgb(25, 135, 84)');
  await expect(change(page, 'border-color')).toHaveText(/border-success$/);
  const shadow = page.locator('.field.labelled', { hasText: 'Shadow' }).locator('select');
  await shadow.selectOption({ label: 'lg' });
  await expect(note).toHaveCSS('box-shadow', /16px 48px/);
  await expect(change(page, 'box-shadow')).toHaveText(/shadow-lg$/);

  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  await note.evaluate((el) => el.classList.add('border', 'border-2', 'border-success', 'shadow-lg'));
  const [held] = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  await page.request.post('/__canvas/api/edits/status', { data: { id: held.id, status: 'applied' } });
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 15_000 });
  await expect(note).not.toHaveAttribute('style', /border|shadow/);
  await page.getByRole('button', { name: 'Discard edit' }).click();
});
