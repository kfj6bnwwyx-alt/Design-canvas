import fs from 'node:fs/promises';
import {
  addFromMenu,
  bumpHeaderFont,
  clearBoardBeforeEach,
  connectClaude,
  draftReady,
  dragTo,
  open,
  screen,
  takeBackEdits,
} from './helpers.ts';
import { expect, test } from './test.ts';

clearBoardBeforeEach();

const DRAFTS = 'fixtures/vite-react/.canvas/drafts';
test.afterEach(() => fs.rm(DRAFTS, { recursive: true, force: true }));

const undo = (page: import('@playwright/test').Page) => page.getByRole('button', { name: 'Undo', exact: true });
const redo = (page: import('@playwright/test').Page) => page.getByRole('button', { name: 'Redo', exact: true });

test('undo and redo take back changes to the board', async ({ page }) => {
  await open(page);
  await expect(undo(page)).toBeDisabled();

  await page.getByRole('button', { name: 'Add a screen' }).click();
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(undo(page)).toBeEnabled();

  await undo(page).click();
  await expect(page.locator('.device')).toHaveCount(1);
  await expect(redo(page)).toBeEnabled();
  await redo(page).click();
  await expect(page.locator('.device')).toHaveCount(2);

  // From the keyboard too, with a deleted screen coming back.
  await page.locator('.device-label').nth(1).click();
  await page.keyboard.press('Backspace');
  await expect(page.locator('.device')).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(screen(page, 1).locator('.card-header')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(page.locator('.device')).toHaveCount(1);
});

test('undo takes back a style change, in the page and the edits list', async ({ page }) => {
  await open(page);
  const size = () =>
    screen(page, 0)
      .locator('.card-header')
      .evaluate((el) => getComputedStyle(el).fontSize);
  const before = await size();
  await bumpHeaderFont(page);
  await expect.poll(size).not.toBe(before);
  const after = await size();

  await undo(page).click();
  await expect.poll(size).toBe(before);
  await expect(page.locator('.edit-head')).toHaveCount(0);

  await redo(page).click();
  await expect.poll(size).toBe(after);
});

test('undo while typing in a field stays with the field', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Add a screen' }).click();
  await expect(page.locator('.device')).toHaveCount(2);
  await page.locator('.device-label').nth(1).click();
  const name = page.getByRole('textbox', { name: 'Name of screen' });
  await name.fill('Checkout');
  await name.press('ControlOrMeta+z');
  await expect(page.locator('.device')).toHaveCount(2);
});

test('double-clicking text in a draft changes it in the file, and undo takes it back', async ({ page }) => {
  await open(page);
  await addFromMenu(page, 'Draft');
  const heading = screen(page, 1).locator('h1');
  await expect(heading).toHaveText('New draft');
  await draftReady(page, 1);
  const file = `${DRAFTS}/new-draft.html`;

  // Esc drops it.
  await heading.dblclick();
  await page.keyboard.type('Nope');
  await page.keyboard.press('Escape');
  await expect(heading).toHaveText('New draft');
  expect(await fs.readFile(file, 'utf8')).toContain('<h1>New draft</h1>');

  // Enter keeps it: the whole text was selected, so typing replaces it.
  await heading.dblclick();
  await page.keyboard.type('Pricing');
  await page.keyboard.press('Enter');
  await expect(heading).toHaveText('Pricing');
  await expect.poll(() => fs.readFile(file, 'utf8')).toContain('<h1>Pricing</h1>');
  expect(await fs.readFile(file, 'utf8')).not.toContain('data-canvas-inspector');

  // And it survives a reload of the page.
  await page.reload();
  await expect(screen(page, 1).locator('h1')).toHaveText('Pricing');
});

test("an undo of draft text that can't be written says so", async ({ page }) => {
  await open(page);
  await addFromMenu(page, 'Draft');
  const heading = screen(page, 1).locator('h1');
  await expect(heading).toHaveText('New draft');
  await draftReady(page, 1);
  await heading.dblclick();
  await page.keyboard.type('Pricing');
  await page.keyboard.press('Enter');
  await expect.poll(() => fs.readFile(`${DRAFTS}/new-draft.html`, 'utf8')).toContain('<h1>Pricing</h1>');

  await page.route('**/__canvas/api/drafts/new-draft', (route) =>
    route.request().method() === 'PUT' ? route.fulfill({ status: 500, body: '{}' }) : route.continue(),
  );
  await undo(page).click();

  await expect(page.locator('.claude-error')).toContainText('Couldn’t undo the text in new-draft');
  expect(await fs.readFile(`${DRAFTS}/new-draft.html`, 'utf8')).toContain('<h1>Pricing</h1>');
});

test('undo puts a draft text change back, in the file and on the screen', async ({ page }) => {
  await open(page);
  await addFromMenu(page, 'Draft');
  const heading = screen(page, 1).locator('h1');
  await expect(heading).toHaveText('New draft');
  await draftReady(page, 1);
  const file = `${DRAFTS}/new-draft.html`;
  await heading.dblclick();
  await page.keyboard.type('Pricing');
  await page.keyboard.press('Enter');
  await expect.poll(() => fs.readFile(file, 'utf8')).toContain('<h1>Pricing</h1>');

  await undo(page).click();
  await expect.poll(() => fs.readFile(file, 'utf8')).toContain('<h1>New draft</h1>');
  await expect(heading).toHaveText('New draft');
  await redo(page).click();
  await expect.poll(() => fs.readFile(file, 'utf8')).toContain('<h1>Pricing</h1>');
  await expect(heading).toHaveText('Pricing');
});

test("a page that moves itself isn't a step: undo isn't trapped and doesn't load it again", async ({
  page,
  request,
}) => {
  const loads: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/redirect.html')) loads.push(r.url());
  });
  await open(page);
  await page.getByRole('button', { name: 'Add a screen' }).click();
  await expect(page.locator('.device')).toHaveCount(2);

  // One step: a drag of the first screen.
  // Where the first screen is on the board, as the server has it (the camera may still be gliding to show both).
  const api = '/__canvas/api/board/saved';
  const firstY = async () => (await (await request.get(api)).json())?.frames[0]?.y;
  await expect.poll(firstY).toBeDefined();
  const origin = await firstY();
  const label = await page.locator('.device-label').nth(0).boundingBox();
  if (!label) throw new Error('no screen');
  await dragTo(page, { x: label.x + 4, y: label.y + label.height / 2 }, { x: label.x + 4, y: label.y + 120 });
  await expect.poll(firstY).not.toBe(origin);

  // Another: the second screen's Page set to a page that redirects itself after a moment.
  await page.locator('.device-label').nth(1).click();
  const path = page.getByRole('combobox', { name: 'Page path' });
  await path.fill('/redirect.html');
  await path.press('Enter');
  await expect(path).toHaveValue('/tall.html?n=1', { timeout: 10_000 });
  expect(loads).toHaveLength(1);

  // Three presses undo the three steps a person made (adding the screen, the drag, the Page); the page's own move
  // was no step, and nothing loads it again.
  await page.keyboard.press('Escape');
  await undo(page).click();
  await expect(redo(page)).toBeEnabled();
  await expect(undo(page)).toBeEnabled();
  await page.locator('.device-label').nth(1).click();
  await expect(path).toHaveValue('/');
  await undo(page).click();
  await expect.poll(firstY).toBe(origin);
  await undo(page).click();
  await expect(page.locator('.device')).toHaveCount(1);
  await expect(undo(page)).toBeDisabled();

  // Redo goes forward through the same steps, to where the page ended up, not to the page that moved on.
  for (let i = 0; i < 3; i++) await redo(page).click();
  await expect(redo(page)).toBeDisabled();
  await page.locator('.device-label').nth(1).click();
  await expect(path).toHaveValue('/tall.html?n=1');
  expect(loads).toHaveLength(1);
});

test('undoing a Page change goes back to the address before it, whatever the page was browsed to in Interact', async ({
  page,
}) => {
  await open(page);
  await page.locator('.device-label').click();
  const path = page.getByRole('combobox', { name: 'Page path' });
  await path.fill('/tall.html');
  await path.press('Enter');
  await expect(screen(page, 0).locator('.long')).toBeVisible();

  // Follow One, then Two, in the page.
  await page.getByRole('radio', { name: 'Interact' }).click();
  await screen(page, 0).getByRole('link', { name: 'One' }).click();
  await expect
    .poll(() =>
      screen(page, 0)
        .locator('body')
        .evaluate(() => location.search),
    )
    .toBe('?n=1');
  await screen(page, 0).getByRole('link', { name: 'Two' }).click();
  await expect
    .poll(() =>
      screen(page, 0)
        .locator('body')
        .evaluate(() => location.search),
    )
    .toBe('?n=2');
  await page.getByRole('radio', { name: 'Inspect' }).click();
  await page.locator('.device-label').click();
  await expect(path).toHaveValue('/tall.html?n=2');

  // One step was made, and undoing it goes to the page the screen was on, not a press that does nothing.
  await undo(page).click();
  await expect(path).toHaveValue('/');
  await expect(undo(page)).toBeDisabled();
  await redo(page).click();
  await expect(path).toHaveValue('/tall.html?n=2');
});

test('undo passes over a Page change the page itself took back home, to the step before it', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Add a screen' }).click();
  await expect(page.locator('.device')).toHaveCount(2);
  await page.locator('.device-label').nth(0).click();
  const path = page.getByRole('combobox', { name: 'Page path' });
  await path.fill('/tall.html');
  await path.press('Enter');
  await expect(screen(page, 0).locator('.long')).toBeVisible();

  // A press ends the step that set the Page.
  await page.locator('.device-label').nth(0).click();
  // The page goes Home by itself, as a link followed there would.
  await screen(page, 0)
    .locator('body')
    .evaluate(() => {
      location.href = '/';
    });
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
  await expect(path).toHaveValue('/');

  // Undoing the Page change would change nothing, so one press takes back the screen; redo has one step too.
  await undo(page).click();
  await expect(page.locator('.device')).toHaveCount(1);
  await expect(undo(page)).toBeDisabled();
  await redo(page).click();
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(redo(page)).toBeDisabled();
});

test("a page the screen was sent away from can't move its address back while the new one loads", async ({ page }) => {
  await page.request.post('/__canvas/api/board/saved', {
    data: {
      version: 2,
      frames: [{ id: 'f_ticker', path: '/ticker.html', device: 'Laptop', x: 0, y: 0 }],
      notes: [],
      connectors: [],
    },
  });
  // The next page is slow to arrive; the ticker goes on meanwhile.
  await page.route('**/tall.html', async (route) => {
    await new Promise((done) => setTimeout(done, 2500));
    await route.continue();
  });
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('h1')).toHaveText('Ticker');
  await page.locator('.device-label').click();
  const path = page.getByRole('combobox', { name: 'Page path' });
  await path.fill('/tall.html');
  await path.press('Enter');
  // A few of the ticker's turns (every 700 ms) go by; none of them is where the screen is.
  await page.waitForTimeout(1800);
  const saved = async () => (await (await page.request.get('/__canvas/api/board/saved')).json()).frames[0].path;
  expect(await saved()).toBe('/tall.html');
  await expect(screen(page, 0).locator('.long')).toBeVisible({ timeout: 10_000 });
  expect(await saved()).toBe('/tall.html');
});

test('undoing a change of screen size puts the screen back at its old width, and redo at the new one', async ({
  page,
}) => {
  await page.request.post('/__canvas/api/board/saved', {
    data: {
      version: 2,
      frames: [{ id: 'f_hero', path: '/vhhero.html', device: 'Mobile', x: 0, y: 0 }],
      notes: [],
      connectors: [],
    },
  });
  await page.goto('/__canvas/');
  const width = () =>
    page
      .locator('.device')
      .first()
      .evaluate((el) => Math.round(parseFloat(getComputedStyle(el).width)));
  const inner = () =>
    screen(page, 0)
      .locator('html')
      .evaluate(() => window.innerWidth);
  // A `100vh` hero is as tall as the device, however tall the screen is drawn.
  const hero = () =>
    screen(page, 0)
      .locator('.hero')
      .evaluate((el) => (el as HTMLElement).offsetHeight);
  await expect.poll(hero).toBe(844);
  await expect.poll(width).toBe(390);

  await page.locator('.device-label').first().click();
  await page.getByRole('combobox', { name: 'Screen size' }).selectOption('Desktop');
  await expect.poll(width).toBe(1440);
  await expect.poll(inner).toBe(1440);
  await expect.poll(hero).toBe(900);

  await undo(page).click();
  await expect.poll(width).toBe(390);
  await expect.poll(inner).toBe(390);
  await expect.poll(hero).toBe(844);

  await redo(page).click();
  await expect.poll(width).toBe(1440);
  await expect.poll(inner).toBe(1440);
  await expect.poll(hero).toBe(900);
});

test('a screen deleted and brought back is its device’s width, through undo of an earlier change of size', async ({
  page,
}) => {
  await page.request.post('/__canvas/api/board/saved', {
    data: {
      version: 2,
      frames: [
        { id: 'f_hero', path: '/vhhero.html', device: 'Mobile', x: 0, y: 0 },
        { id: 'f_other', path: '/vhhero.html', device: 'Mobile', x: 2000, y: 0 },
      ],
      notes: [],
      connectors: [],
    },
  });
  await page.goto('/__canvas/');
  const width = () =>
    page
      .locator('.device')
      .first()
      .evaluate((el) => Math.round(parseFloat(getComputedStyle(el).width)));
  await expect.poll(width).toBe(390);

  await page.locator('.device-label').first().click();
  await page.getByRole('combobox', { name: 'Screen size' }).selectOption('Tablet');
  await expect.poll(width).toBe(768);
  // Long enough that the delete is a step of its own.
  await page.waitForTimeout(600);
  await page.locator('.device-label').first().click();
  await page.keyboard.press('Backspace');
  await expect(page.locator('.device')).toHaveCount(1);

  await undo(page).click();
  await expect(page.locator('.device')).toHaveCount(2);
  await expect.poll(width).toBe(768);
  await undo(page).click();
  await expect.poll(width).toBe(390);
});

// The edits sent are held by the server, not the board, so what a test leaves is taken back.
test.afterEach(async ({ request }) => {
  await takeBackEdits(request);
});

/** Claude's apply of the one edit held: the source says `size`, as a stylesheet in the page does, and it's marked. */
async function claudeAppliesFont(page: import('@playwright/test').Page, size: string) {
  await screen(page, 0)
    .locator('head')
    .evaluate((head, value) => {
      document.getElementById('e2e-source')?.remove();
      const style = document.createElement('style');
      style.id = 'e2e-source';
      style.textContent = `.card-header { font-size: ${value} !important }`;
      head.append(style);
    }, size);
  const held = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  const [edit] = held.filter((e: { status: string }) => e.status === 'pending');
  await page.request.post('/__canvas/api/edits/status', { data: { id: edit.id, status: 'applied' } });
}

test('undoing a verified edit leaves a put-back edit to send, since the code keeps the change, and redo takes it off', async ({
  page,
}) => {
  await open(page);
  const size = () =>
    screen(page, 0)
      .locator('.card-header')
      .evaluate((el) => getComputedStyle(el).fontSize);
  const before = await size();
  await bumpHeaderFont(page);
  await expect.poll(size).not.toBe(before);
  const after = await size();
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  await claudeAppliesFont(page, after);
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 15_000 });

  await undo(page).click();
  // The board shows the old size again; the code still has the new one, and the list says so.
  await expect.poll(size).toBe(before);
  await expect(page.locator('.edit-head')).toHaveCount(1);
  await expect(page.locator('.edit-put-back')).toContainText('code still has');
  await expect(page.locator('.edit-state')).toHaveText('Changed since sent');
  await expect(page.getByRole('button', { name: /^Send 1 edit to Claude$/ })).toBeEnabled();

  await redo(page).click();
  await expect.poll(size).toBe(after);
  await expect(page.locator('.edit-state')).toHaveText('Verified');
  await expect(page.locator('.edit-put-back')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Send \d+ edits? to Claude$/ })).toHaveCount(0);

  // Sent, the put-back returns the code, and verifies like any edit.
  await undo(page).click();
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  await claudeAppliesFont(page, before);
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Discard edit' }).click();
});

/** What a connected session is given to apply. */
async function pendingFor(client: Awaited<ReturnType<typeof connectClaude>>) {
  const reply = await client.callTool({ name: 'get_pending_edits', arguments: {} });
  return JSON.parse((reply.content as { text: string }[])[0].text);
}

test('undoing a sent edit that is still waiting takes it back from Claude, and redo sends nothing', async ({
  page,
}) => {
  await open(page);
  await bumpHeaderFont(page);
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');

  await undo(page).click();
  await expect(page.locator('.edit-list > li')).toHaveCount(0);
  await expect(page.locator('.edit-taken-back')).toContainText('no longer waiting for Claude');
  const client = await connectClaude();
  expect((await pendingFor(client)).edits).toEqual([]);

  await redo(page).click();
  await expect(page.locator('.edit-state')).toHaveText('Not sent');
  expect((await pendingFor(client)).edits).toEqual([]);
  await client.close();
  await page.getByRole('button', { name: 'Discard edit' }).click();
});

test('undoing a sent edit that Claude already took says it may still be applied', async ({ page }) => {
  await open(page);
  await bumpHeaderFont(page);
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  const client = await connectClaude();
  expect((await pendingFor(client)).edits).toHaveLength(1);
  await expect(page.locator('.edit-state')).toHaveText('Being applied by a connected session');

  await undo(page).click();
  await expect(page.locator('.edit-taken-back')).toContainText('may still apply it');
  const held = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  expect(held.map((e: { status: string }) => e.status)).toEqual(['pending']);
  await client.close();
});

test('an undone edit that Claude applies anyway comes back as a change to put back', async ({ page }) => {
  await open(page);
  await bumpHeaderFont(page);
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  const client = await connectClaude();
  const [taken] = (await pendingFor(client)).edits;
  await expect(page.locator('.edit-state')).toHaveText('Being applied by a connected session');
  await undo(page).click();
  await expect(page.locator('.edit-taken-back')).toContainText('may still apply it');
  await expect(page.locator('.edit-put-back')).toHaveCount(0);

  await client.callTool({ name: 'mark_applied', arguments: { id: taken.id } });
  await expect(page.locator('.edit-put-back')).toContainText('the code still has the change');
  await expect(page.locator('.edit-taken-back')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Send 1 edit to Claude$/ })).toBeEnabled();
  await client.close();
  await page.getByRole('button', { name: 'Discard edit' }).click();
});

test('two fields changed by keyboard alone, however quick, are two steps of undo', async ({ page }) => {
  await open(page);
  const header = screen(page, 0).locator('.card-header');
  await header.click();
  await expect(page.locator('.sel-name')).toHaveText('div.card-header');
  const style = (prop: 'fontSize' | 'fontWeight') => header.evaluate((el, p) => getComputedStyle(el)[p], prop);
  const was = { size: await style('fontSize'), weight: await style('fontWeight') };

  const size = page.locator('.field[title="font-size"] input');
  // The same field, pressed again and again, is one step.
  await size.focus();
  await size.press('Shift+ArrowUp');
  await size.press('ArrowUp');
  await expect.poll(() => style('fontSize')).not.toBe(was.size);
  const sizeNow = await style('fontSize');
  // Then another, with no wait and no press of the pointer.
  await page.getByRole('combobox', { name: 'Font weight' }).selectOption('700');
  await expect.poll(() => style('fontWeight')).toBe('700');

  await undo(page).click();
  await expect.poll(() => style('fontWeight')).toBe(was.weight);
  expect(await style('fontSize')).toBe(sizeNow);
  await undo(page).click();
  await expect.poll(() => style('fontSize')).toBe(was.size);
  await redo(page).click();
  await expect.poll(() => style('fontSize')).toBe(sizeNow);
  expect(await style('fontWeight')).toBe(was.weight);
});
