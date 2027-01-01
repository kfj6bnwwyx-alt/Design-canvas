import fs from 'node:fs/promises';
import { pickColor } from './helpers.ts';
import { expect, type Page, test } from './test.ts';

// The canvas in front of fixtures/storybook, which answers as a Storybook does.
const ORIGIN = 'http://localhost:4710';
test.use({ baseURL: ORIGIN });

// The board and the edits are saved in the project, not per browser, so each test starts by clearing them.
test.beforeEach(async ({ request }) => {
  await request.delete('/__canvas/api/board/saved');
  await fs.rm('fixtures/storybook/.canvas/tracked-edits.json', { force: true });
});

const screens = (page: Page) => page.locator('.device');
const headings = (page: Page) => page.locator('.heading .heading-text');
const named = (page: Page, name: string) => screens(page).filter({ has: page.getByText(name, { exact: true }) });

async function openBoard(page: Page) {
  await page.goto('/__canvas/');
  await expect(screens(page).first().locator('iframe').contentFrame().locator('button')).toBeVisible();
}

/** Both components, chosen in the Add menu's form and added at the size it starts at. */
async function addBoth(page: Page) {
  await page.getByRole('button', { name: 'Add more' }).click();
  await page.getByRole('menuitem', { name: 'Component states…' }).click();
  const form = page.getByRole('dialog', { name: 'Component states' });
  await expect(form.getByRole('searchbox', { name: 'Filter states' })).toBeFocused();
  await expect(form.getByLabel('Mobile')).toBeChecked();
  await expect(form.getByLabel('Laptop')).not.toBeChecked();
  await form.getByRole('checkbox', { name: 'Forms/Button' }).check();
  await form.getByRole('checkbox', { name: 'Forms/Input' }).check();
  await form.getByRole('button', { name: 'Add 5 screens' }).click();
  await expect(form).toHaveCount(0);
  await expect(screens(page)).toHaveCount(6);
}

interface Saved {
  frames: { path: string; x: number; y: number }[];
}

/** The story screens of the saved board, as rows from the top: each row's y and how many screens it has. */
async function rows(page: Page) {
  const saved: Saved | null = await page.request.get('/__canvas/api/board/saved').then((r) => r.json());
  const frames = saved?.frames ?? [];
  const count = new Map<number, number>();
  for (const f of frames) if (f.path.startsWith('/iframe.html')) count.set(f.y, (count.get(f.y) ?? 0) + 1);
  return [...count].sort((a, b) => a[0] - b[0]);
}

/** How far apart the two rows are, once the board has them. */
const rowStep = async (page: Page) => {
  const [first, second] = await rows(page);
  return second ? second[0] - first[0] : Number.NaN;
};

const box = async (locator: ReturnType<typeof screens>) => {
  const b = await locator.boundingBox();
  if (!b) throw new Error("it isn't on screen");
  return b;
};

/** Each heading is over its own row's first screen: above it, and below the row before. */
async function expectHeadingsOverRows(page: Page) {
  const texts = page.locator('.heading');
  const button = await box(texts.filter({ hasText: 'Forms/Button' }));
  const input = await box(texts.filter({ hasText: 'Forms/Input' }));
  const first = await box(named(page, 'Button / Default'));
  const second = await box(named(page, 'Input / Default'));
  expect(button.y + button.height).toBeLessThanOrEqual(first.y);
  expect(input.y + input.height).toBeLessThanOrEqual(second.y);
  expect(input.y).toBeGreaterThanOrEqual(first.y + first.height);
  expect(Math.abs(button.x - first.x)).toBeLessThan(2);
  expect(Math.abs(input.x - second.x)).toBeLessThan(2);
}

test('adds two components as a row each under its heading, and one undo takes it all off', async ({ page }) => {
  await openBoard(page);
  await addBoth(page);
  await expect(headings(page)).toHaveText(['Forms/Button', 'Forms/Input']);
  // Measured, the screens are far shorter than the device they were placed at, and the rows close up.
  await expect.poll(() => rowStep(page)).toBeLessThan(600);
  expect((await rows(page)).map(([, n]) => n)).toEqual([3, 2]);
  await expectHeadingsOverRows(page);

  await page.keyboard.press('ControlOrMeta+z');
  await expect(screens(page)).toHaveCount(1);
  await expect(page.locator('.heading')).toHaveCount(0);
});

test('Tidy up keeps a row to each component', async ({ page }) => {
  await openBoard(page);
  await addBoth(page);
  await expect.poll(() => rowStep(page)).toBeLessThan(600);
  // Moved out of its row, so there's something to tidy.
  const label = await box(named(page, 'Button / Disabled').locator('.device-label'));
  await page.mouse.move(label.x + 10, label.y + label.height / 2);
  await page.mouse.down();
  await page.mouse.move(label.x + 40, label.y + 90, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await rows(page)).length).toBe(3);

  await page.getByRole('button', { name: 'Tidy up screens' }).click();
  await expect.poll(async () => (await rows(page)).map(([, n]) => n)).toEqual([3, 2]);
  await expect(headings(page)).toHaveCount(2);
  // The board is still gliding into place: the boxes are measured again until they're read at rest.
  await expect(() => expectHeadingsOverRows(page)).toPass();
});

test('a nearly full board takes what fits, and the form says what won’t be added', async ({ page }) => {
  // Pages the fixture hasn't got: they fill the board and cost next to nothing to load.
  const frames = Array.from({ length: 48 }, (_, i) => ({
    id: `full-${i}`,
    path: `/nothing-${i}`,
    device: 'Mobile',
    x: (i % 8) * 500,
    y: Math.floor(i / 8) * 1000,
  }));
  await page.request.post('/__canvas/api/board/saved', {
    headers: { origin: ORIGIN },
    data: { version: 2, frames, notes: [], connectors: [] },
  });
  await page.goto('/__canvas/');
  await expect(screens(page)).toHaveCount(48);
  await page.getByRole('button', { name: 'Add more' }).click();
  await page.getByRole('menuitem', { name: 'Component states…' }).click();
  const form = page.getByRole('dialog', { name: 'Component states' });
  await form.getByRole('checkbox', { name: 'Forms/Button' }).check();
  await form.getByRole('checkbox', { name: 'Forms/Input' }).check();
  await expect(form.getByRole('status')).toHaveText("Room for 2 more. 3 won't be added.");
  await form.getByRole('button', { name: 'Add 2 screens' }).click();
  await expect(screens(page)).toHaveCount(50);
  await expect(headings(page)).toHaveText(['Forms/Button']);
  for (const name of ['Button / Default', 'Button / Disabled']) await expect(named(page, name)).toHaveCount(1);
});

test('the keyboard stays in the menu when the Component states row goes', async ({ page }) => {
  // The first answer has stories, so the row is there at once the next time; the next answer has none.
  let asked = 0;
  let answer = () => {};
  const held = new Promise<void>((done) => {
    answer = done;
  });
  await page.route('**/__canvas/api/stories', async (route) => {
    if (asked++ === 0) return route.continue();
    await held;
    await route.fulfill({ json: { stories: [] } });
  });
  await openBoard(page);
  const add = page.getByRole('button', { name: 'Add more' });
  const row = page.getByRole('menuitem', { name: 'Component states…' });
  await add.click();
  await expect(row).toBeVisible();
  await add.click();
  await add.click();
  await row.focus();
  answer();
  await expect(row).toHaveCount(0);
  await expect(page.getByRole('menuitem', { name: 'Several pages…' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Screen at a size…' })).toBeFocused();
});

test('a colour changed on a state’s button previews in its screen', async ({ page }) => {
  await openBoard(page);
  await addBoth(page);
  const button = named(page, 'Button / Default').locator('iframe').contentFrame().locator('.btn');
  await expect(button).toHaveCSS('background-color', 'rgb(29, 78, 216)');
  await expect.poll(() => rowStep(page)).toBeLessThan(600);
  await button.click();
  await expect(page.locator('.sel-name')).toHaveText('button.btn');
  await pickColor(page.locator('.field[title^="background-color"]'), '#198754');
  await expect(button).toHaveCSS('background-color', 'rgb(25, 135, 84)');
});

test('a target that isn’t a Storybook has no Component states', async ({ page }) => {
  const origin = 'http://localhost:4410';
  await page.request.delete(`${origin}/__canvas/api/board/saved`, { headers: { origin } });
  await page.goto(`${origin}/__canvas/`);
  await expect(screens(page).first().locator('iframe').contentFrame().locator('.card-header')).toBeVisible();
  const asked = page.waitForResponse(`${origin}/__canvas/api/stories`);
  await page.getByRole('button', { name: 'Add more' }).click();
  expect(await (await asked).json()).toEqual({ stories: [] });
  // Asked again from the page, which answers after the menu's own request: two frames on, React has drawn it.
  await page.evaluate(async () => {
    const key = localStorage.getItem(`canvas:page-key:${location.port}`) ?? '';
    await (await fetch('/__canvas/api/stories', { headers: { 'x-canvas-page-key': key } })).json();
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  await expect(page.getByRole('menuitem', { name: 'Several pages…' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Component states…' })).toHaveCount(0);
});

test('a component’s sheet is its stories, a row under its heading, and Claude isn’t asked', async ({ page }) => {
  await openBoard(page);
  await page.getByRole('tab', { name: 'Components' }).click();
  await page.getByRole('button', { name: /^Button ?Used in/ }).click();
  const sheet = page.getByRole('region', { name: 'Sheet' });
  await sheet.getByRole('button', { name: 'Show on a sheet' }).click();
  await expect(screens(page)).toHaveCount(4);
  await expect(headings(page)).toHaveText(['Forms/Button']);
  await expect(named(page, 'Button / Disabled')).toHaveCount(1);
  const claude = await page.request.get('/__canvas/api/claude').then((r) => r.json());
  expect(claude.turns).toEqual([]);

  await page.getByRole('button', { name: 'Back to the components' }).click();
  await page.getByRole('button', { name: /^Card/ }).click();
  await sheet.getByRole('button', { name: 'Show on a sheet' }).click();
  await expect(page.getByRole('alert')).toContainText('Storybook has no story of Card.');
});
