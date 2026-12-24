import fs from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, fileSaves, open, screen } from './helpers.ts';

// `claude` is fixtures/fake-claude.mjs here (see playwright.config.ts): real tools and permissions, no model.
clearBoardBeforeEach();

const DRAFTS = 'fixtures/vite-react/.canvas/drafts';
const draftFiles = () => fs.readdir(DRAFTS).catch(() => [] as string[]);
test.beforeEach(async ({ request }) => {
  await request.post('/__canvas/api/claude/clear', { data: {} });
});
test.afterEach(() => fs.rm(DRAFTS, { recursive: true, force: true }));

const ghost = (page: Page) => page.locator('.draw-ghost-label');
const chooser = (page: Page) => page.getByRole('dialog', { name: 'New screen' });
const tool = (page: Page, name: string) => page.getByRole('radio', { name });

/** The board zoomed out, so there's open canvas beside its screen; where that screen is, and the zoom. */
async function zoomedOut(page: Page, steps = 2) {
  await open(page);
  await page.keyboard.press('Shift+Digit1');
  for (let i = 0; i < steps; i++) await page.keyboard.press('-');
  let last = '';
  await expect
    .poll(async () => {
      const now = await page.locator('.world').evaluate((el) => (el as HTMLElement).style.transform);
      const same = now === last;
      last = now;
      return same;
    })
    .toBe(true);
  const box = await page.locator('.device').boundingBox();
  if (!box) throw new Error("the screen isn't on screen");
  return { box, z: box.width / 1280 };
}

/** Where a drag starts in the open canvas right of the screen. */
const beside = ({ box }: Awaited<ReturnType<typeof zoomedOut>>) => ({ x: box.x + box.width + 30, y: box.y });

async function press(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
}

const savedFrames = async (page: Page) => {
  const saved = await page.request.get('/__canvas/api/board/saved').then((r) => r.json());
  return (saved?.frames ?? []) as { path: string; device: string; height?: number; name?: string }[];
};

test('a rectangle drawn on the board becomes a screen of a page, as one step to undo', async ({ page }) => {
  const at = await zoomedOut(page);
  await page.keyboard.press('r');
  await expect(tool(page, 'Draw a screen')).toBeChecked();
  const from = beside(at);
  await press(page, from, { x: from.x + 390 * at.z, y: from.y + 600 * at.z });
  await expect(ghost(page)).toHaveText(/^Mobile · 390 × (59\d|60\d)$/);
  await page.mouse.up();

  const path = chooser(page).getByLabel('Page of the app');
  await expect(path).toBeFocused();
  // Nothing is added, and nothing saved, until it's told what it shows.
  await expect(page.locator('.device')).toHaveCount(1);
  await page.waitForTimeout(1200);
  const saves = fileSaves(page);
  await path.fill('/about');
  await path.press('Enter');

  await expect(page.locator('.device')).toHaveCount(2);
  await expect(tool(page, 'Inspect')).toBeChecked();
  await expect(chooser(page)).toHaveCount(0);
  await expect(ghost(page)).toHaveCount(0);
  await expect.poll(() => saves.length).toBe(1);
  await page.waitForTimeout(1200);
  expect(saves.length).toBe(1);
  await expect.poll(async () => (await savedFrames(page)).length).toBe(2);
  const added = (await savedFrames(page))[1];
  expect(added).toMatchObject({ path: '/about', device: 'Mobile', name: 'About' });
  expect(added.height).toBeGreaterThan(580);
  expect(added.height).toBeLessThan(620);

  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.device')).toHaveCount(1);
});

test('a rectangle let go over something adds nothing, and Esc drops one mid-drag and puts the tool down', async ({
  page,
}) => {
  const at = await zoomedOut(page);
  await page.keyboard.press('r');
  const from = beside(at);

  await press(page, from, { x: at.box.x + at.box.width / 2, y: from.y + 500 * at.z });
  await expect(ghost(page)).toHaveText('Over Laptop');
  await page.mouse.up();
  await expect(ghost(page)).toHaveCount(0);
  await expect(chooser(page)).toHaveCount(0);
  await expect(tool(page, 'Draw a screen')).toBeChecked();

  await press(page, from, { x: from.x + 390 * at.z, y: from.y + 600 * at.z });
  await expect(ghost(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(ghost(page)).toHaveCount(0);
  await page.mouse.up();
  await expect(chooser(page)).toHaveCount(0);
  await expect(tool(page, 'Draw a screen')).toBeChecked();

  // With the form open, Esc drops the rectangle; with nothing pending it puts the tool down.
  await press(page, from, { x: from.x + 390 * at.z, y: from.y + 600 * at.z });
  await page.mouse.up();
  await expect(chooser(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(chooser(page)).toHaveCount(0);
  await expect(ghost(page)).toHaveCount(0);
  await expect(tool(page, 'Draw a screen')).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(tool(page, 'Inspect')).toBeChecked();
  await expect(page.locator('.device')).toHaveCount(1);
});

test('the Add menu makes a screen at a size by keyboard alone', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Add more' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Several pages…' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Screen at a size…' })).toBeFocused();
  await page.keyboard.press('Enter');
  const form = page.getByRole('dialog', { name: 'Screen at a size' });
  await expect(form.getByLabel('Device')).toBeFocused();
  await expect(form.getByLabel('Height')).toHaveAttribute('placeholder', 'Auto');
  await expect(form.getByLabel('Height')).toHaveAccessibleDescription(/follow the height of its page/);
  await page.keyboard.press('Tab');
  await page.keyboard.type('600');
  // Past the two choices of what the screen shows, to the page's field.
  for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
  await page.keyboard.type('/about');
  await page.keyboard.press('Enter');

  await expect(page.locator('.device')).toHaveCount(2);
  await expect(form).toHaveCount(0);
  await expect.poll(async () => (await savedFrames(page)).length).toBe(2);
  expect((await savedFrames(page))[1]).toMatchObject({ path: '/about', device: 'Laptop', height: 600 });
});

test('a drawn screen can be a draft for Claude, whose file is made only when it is asked for', async ({ page }) => {
  const at = await zoomedOut(page);
  await page.keyboard.press('r');
  const from = beside(at);
  const draw = async () => {
    await press(page, from, { x: from.x + 390 * at.z, y: from.y + 600 * at.z });
    await page.mouse.up();
    await chooser(page).getByRole('button', { name: 'Ask Claude to draft it' }).click();
    await expect(chooser(page).getByLabel('What should this screen be?')).toBeFocused();
  };

  await draw();
  await expect(chooser(page).getByRole('button', { name: 'Build' })).toBeDisabled();
  await page.keyboard.type('A pricing page');
  await page.keyboard.press('Escape');
  await expect(chooser(page)).toHaveCount(0);
  expect(await draftFiles()).toEqual([]);
  await expect(page.locator('.device')).toHaveCount(1);

  await draw();
  await page.keyboard.type('A pricing page');
  await page.keyboard.press('Enter');
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(tool(page, 'Inspect')).toBeChecked();
  expect(await draftFiles()).toEqual(['new-draft.html']);
  await expect(page.locator('.claude-asked')).toContainText('A pricing page');
  await expect(screen(page, 1).locator('.made')).toHaveText('Built by Claude');
  await expect(page.locator('.device')).toHaveCount(2);
  // The board is saved a moment after it changes.
  await expect.poll(async () => (await savedFrames(page))[1]?.path).toBe('/__canvas-draft/new-draft');
  expect((await savedFrames(page))[1].height).toBeGreaterThan(580);
});

test('with no app, a new screen offers no page, only a draft', async ({ page }) => {
  const origin = 'http://localhost:4413';
  await fs.rm('fixtures/no-app/.canvas', { recursive: true, force: true });
  await page.request.delete(`${origin}/__canvas/api/board/saved`, { headers: { origin } });
  await page.goto(`${origin}/__canvas/`);
  await expect(screen(page, 0).locator('h1')).toHaveText('This canvas has no app');

  await page.getByRole('button', { name: 'Add more' }).click();
  await page.getByRole('menuitem', { name: 'Screen at a size…' }).click();
  const form = page.getByRole('dialog', { name: 'Screen at a size' });
  await expect(form.getByLabel('What should this screen be?')).toBeVisible();
  await expect(form.getByLabel('Page of the app')).toHaveCount(0);
  await expect(form.getByRole('button', { name: 'A page of the app' })).toHaveCount(0);
  await expect(form.getByRole('button', { name: 'Build' })).toBeDisabled();
  await fs.rm('fixtures/no-app/.canvas', { recursive: true, force: true });
});

test('the Add menu’s form opens where its screen will land, when that is in view', async ({ page }) => {
  await zoomedOut(page);
  await page.keyboard.press('-');
  await page.keyboard.press('-');
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'Add more' }).click();
  await page.getByRole('menuitem', { name: 'Screen at a size…' }).click();
  const form = page.getByRole('dialog', { name: 'Screen at a size' });
  await expect(form.getByLabel('Device')).toBeFocused();
  const first = page.locator('.device').first();
  // It opens with a short scale, which moves its edges until it's done.
  await form.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  const at = await form.boundingBox();
  const before = await first.boundingBox();
  await form.getByLabel('Page of the app').fill('/about');
  await form.getByLabel('Page of the app').press('Enter');
  await expect(page.locator('.device')).toHaveCount(2);
  // The camera moves to show the new screen: where it was as the form opened is told from the first one, both boxes
  // read at once.
  const [now, added] = await page.locator('.device').evaluateAll((els) =>
    els.map((el) => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return { x, y, width, height };
    }),
  );
  if (!at || !before) throw new Error('not on screen');
  const scale = before.width / now.width;
  const landed = {
    x: before.x + (added.x - now.x) * scale,
    y: before.y + (added.y - now.y) * scale,
    height: added.height * scale,
  };
  // In the screen's rectangle, or just under it when that's too small on screen to hold the form.
  expect(Math.abs(at.x - landed.x)).toBeLessThan(20);
  expect(at.y).toBeGreaterThan(landed.y - 5);
  expect(at.y).toBeLessThan(landed.y + landed.height + 20);
});

const drawHere = async (page: Page, at: { x: number; y: number }) => {
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await page.getByRole('menuitem', { name: 'Draw a screen here', exact: true }).click();
};

test('a screen can be drawn where the board is right-clicked, at a size chosen in the form', async ({ page }) => {
  // Far enough out that a phone fits in the open canvas left of the screen.
  const at = await zoomedOut(page, 4);
  const form = chooser(page);

  // Left of the screen, far enough for a phone and not for a laptop.
  await drawHere(page, { x: at.box.x - 390 * at.z - 30, y: at.box.y });
  await expect(form.getByLabel('Device')).toBeFocused();
  await expect(form.getByLabel('Device')).toHaveValue('Laptop');
  await expect(ghost(page)).toHaveText('Over Laptop');
  await form.getByLabel('Page of the app').fill('/about');
  await expect(form.getByRole('button', { name: 'Add screen' })).toBeDisabled();
  await form.getByLabel('Device').selectOption('Mobile');
  await expect(ghost(page)).toHaveText('Mobile · 390 × 844');
  await form.getByLabel('Height').fill('640');
  await expect(ghost(page)).toHaveText('Mobile · 390 × 640');
  await expect(form.getByLabel('Height')).toBeFocused();
  // Nothing is added until it's told what it shows.
  await expect(page.locator('.device')).toHaveCount(1);
  await form.getByLabel('Page of the app').press('Enter');

  await expect(page.locator('.device')).toHaveCount(2);
  await expect(form).toHaveCount(0);
  await expect(ghost(page)).toHaveCount(0);
  await expect.poll(async () => (await savedFrames(page)).length).toBe(2);
  expect((await savedFrames(page))[1]).toMatchObject({ path: '/about', device: 'Mobile', height: 640 });

  // Where it was asked for: left of the first screen, its top where the pointer was.
  const made = await page.locator('.device').nth(1).boundingBox();
  if (!made) throw new Error("the new screen isn't on screen");
  expect(made.x + made.width).toBeLessThan(at.box.x);

  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.device')).toHaveCount(1);

  // Esc drops it, and nothing is added.
  await drawHere(page, beside(at));
  await expect(form).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(form).toHaveCount(0);
  await expect(ghost(page)).toHaveCount(0);
  await expect(page.locator('.device')).toHaveCount(1);
});
