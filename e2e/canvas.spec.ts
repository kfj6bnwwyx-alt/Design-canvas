import { expect, type Page, test } from '@playwright/test';

/** The page inside screen `i` (0-based). */
const screen = (page: Page, i: number) => page.locator('.device iframe').nth(i).contentFrame();

async function open(page: Page) {
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
}

/** Select the card header in screen `i` and bump its font size by 10px. */
async function bumpHeaderFont(page: Page, i = 0) {
  await screen(page, i).locator('.card-header').click();
  await expect(page.locator('.sel-name')).toHaveText('div.card-header');
  const size = page.locator('.field[title="font-size"] input');
  await size.click();
  await size.press('Shift+ArrowUp');
}

test('selects an element and live-tweaks it without touching app state', async ({ page }) => {
  await open(page);
  await bumpHeaderFont(page);
  await expect(screen(page, 0).locator('.card-header')).toHaveCSS('font-size', '24px');
  await expect(page.locator('.changes li').first()).toHaveText(/font-size\s*14px\s*24px/);

  // In Inspect mode a click selects; the app never sees it.
  await screen(page, 0).locator('.button').click();
  await expect(screen(page, 0).locator('.button')).toHaveText('Clicked 0 times');
});

test('mirrors a preview into every screen showing the same page', async ({ page }) => {
  await open(page);
  await page.keyboard.press('f');
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(screen(page, 1).locator('.card-header')).toBeVisible();
  await bumpHeaderFont(page, 0);
  await expect(screen(page, 1).locator('.card-header')).toHaveCSS('font-size', '24px');
});

test('replays edits when a screen reloads', async ({ page }) => {
  await open(page);
  await page.keyboard.press('f');
  await expect(screen(page, 1).locator('.card-header')).toBeVisible();
  await bumpHeaderFont(page, 0);

  await page.locator('.device-label').nth(1).click();
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(screen(page, 1).locator('.card-header')).toHaveCSS('font-size', '24px');

  // Discarding the edit clears every screen.
  await page.getByRole('button', { name: 'Discard edit' }).click();
  await expect(screen(page, 0).locator('.card-header')).toHaveCSS('font-size', '14px');
  await expect(screen(page, 1).locator('.card-header')).toHaveCSS('font-size', '14px');
});

test('keeps the board layout across reloads', async ({ page }) => {
  await open(page);
  await page.keyboard.press('f');
  await page.keyboard.press('n');
  await page.keyboard.type('Check spacing');
  await page.keyboard.press('Escape');
  await expect(page.locator('.note')).toHaveText('Check spacing');

  await page.reload();
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(page.locator('.note')).toHaveText('Check spacing');
});

test('loads a damaged saved board, keeping what is valid', async ({ page }) => {
  await page.addInitScript(() => {
    const board = {
      frames: [
        { id: 'f_ok', path: '/', device: 'Mobile', x: 0, y: 0 },
        { id: 'f_far', path: '/', device: 'Mobile', x: 1e300, y: 0 },
      ],
      stickies: [{ id: 's_ok', x: 500, y: 0, text: 'Still here', color: 'nope' }],
    };
    localStorage.setItem('canvas:board:http://localhost:5174/', JSON.stringify(board));
  });
  await open(page);
  await expect(page.locator('.device')).toHaveCount(1);
  // An older board's sticky note comes back as a note.
  await expect(page.locator('.note')).toHaveText('Still here');
});

test('writes a note with bold text, keeps it across reloads and deletes it', async ({ page }) => {
  await open(page);
  await page.keyboard.press('n');
  await page.keyboard.type('Check ');
  await page.keyboard.press('ControlOrMeta+b');
  await page.keyboard.type('this');
  await page.keyboard.press('Escape');

  const note = page.locator('.note');
  await expect(note).toHaveText('Check this');
  await expect(note.locator('b')).toHaveText('this');
  await expect(note).toHaveCSS('border-radius', '12px');
  await expect(note).toHaveCSS('font-family', /mono/i);
  await expect(note.locator('b')).toHaveCSS('font-weight', '700');
  await expect(note.locator('span')).toHaveCSS('font-weight', '400');
  expect(await note.evaluate((el) => (el as HTMLElement).style.transform)).toBe('rotate(-15deg)');

  await page.waitForTimeout(400);
  await page.reload();
  await expect(note.locator('b')).toHaveText('this');

  // Edit it: the text comes back with its bold, and typing goes on from the end.
  await note.dblclick();
  await page.keyboard.type('!');
  await page.keyboard.press('Escape');
  await expect(note).toHaveText('Check this!');

  await expect(page.locator('.sel-name')).toHaveText('Note');
  await page.getByRole('button', { name: 'Delete note' }).click();
  await expect(note).toHaveCount(0);
});

/** A thing's middle on screen. */
async function middle(page: Page, selector: string) {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} isn't on screen`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function dragTo(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
}

test('draws a line between things; it follows them, can be edited, and goes with them', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Shift+Digit0');
  // Two notes, apart from each other.
  const notes = page.locator('.note');
  await page.keyboard.press('n');
  await page.keyboard.press('Escape');
  const centre = await middle(page, '.note');
  await dragTo(page, centre, { x: centre.x - 300, y: centre.y });
  await page.keyboard.press('n');
  await page.keyboard.press('Escape');
  const first = await middle(page, '.note >> nth=0');
  const second = await middle(page, '.note >> nth=1');

  // Draw one with the tool. While over something, its side points show.
  await page.keyboard.press('l');
  await page.mouse.move(first.x, first.y);
  await page.mouse.down();
  await expect(page.locator('.connector-port')).toHaveCount(4);
  await page.mouse.move(second.x, second.y, { steps: 5 });
  await expect(page.locator('.connector-port.is-on')).toHaveCount(1);
  await page.mouse.up();
  await expect(page.locator('.connector-port')).toHaveCount(0);
  const connector = page.locator('.connector');
  await expect(connector).toHaveCount(1);
  await expect(page.locator('.sel-name')).toHaveText('Line');
  await expect(page.getByRole('radio', { name: 'Inspect' })).toBeChecked();

  // It follows the second note.
  const line = connector.locator('.connector-line');
  const x2 = () => line.getAttribute('x2');
  const before = await x2();
  await dragTo(page, second, { x: second.x + 80, y: second.y });
  await expect.poll(x2).not.toBe(before);

  // Edit it: press the line, then change its style and arrows.
  const lineMiddle = () =>
    connector.locator('.connector-hit').evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
  const hit = await lineMiddle();
  await page.mouse.click(hit.x, hit.y);
  await expect(page.locator('.sel-name')).toHaveText('Line');
  await page.getByRole('combobox', { name: 'Line style' }).selectOption('dashed');
  await expect(line).toHaveClass(/is-dashed/);
  await page.getByRole('combobox', { name: 'Arrow' }).selectOption('both');
  await expect(connector.locator('.connector-arrow')).toHaveCount(2);

  // Double-clicking it goes to its label, and Claude hears about it.
  const told = page.waitForRequest(
    (r) => r.url().endsWith('/__canvas/api/board') && (r.postData() ?? '').includes('goes to checkout'),
  );
  await page.mouse.dblclick(hit.x, hit.y);
  await expect(page.getByRole('textbox', { name: 'Line label' })).toBeFocused();
  await page.keyboard.type('goes to checkout');
  await expect(connector.locator('.connector-label')).toHaveText('goes to checkout');
  await told;

  // Drag its end off the note, onto open canvas: it stays where it's let go.
  await page.locator('.note').nth(0).click();
  await page.mouse.click(hit.x, hit.y);
  const end = await middle(page, '.connector-handle[data-end="to"]');
  await dragTo(page, end, { x: end.x + 60, y: end.y + 220 });
  await expect(connector).toHaveCount(1);

  // Deleting the first note takes the line attached to it.
  await notes.nth(0).click();
  await page.keyboard.press('Backspace');
  await expect(notes).toHaveCount(1);
  await expect(connector).toHaveCount(0);

  // And a line is deleted on its own.
  await page.keyboard.press('l');
  const left = await middle(page, '.note');
  await dragTo(page, left, { x: left.x, y: left.y + 240 });
  await expect(connector).toHaveCount(1);
  await page.keyboard.press('Backspace');
  await expect(connector).toHaveCount(0);
  await expect(notes).toHaveCount(1);
});

test('attaches a line to the middle of the side of a screen it was let go near', async ({ page }) => {
  await open(page);
  await page.keyboard.press('n');
  await page.keyboard.press('Escape');
  const device = await page.locator('.device').boundingBox();
  if (!device) throw new Error('no screen');
  await page.keyboard.press('l');
  const start = { x: device.x - 40, y: device.y + device.height + 30 };
  // Let go near the top edge, away from its middle.
  await dragTo(page, start, { x: device.x + 30, y: device.y + 4 });

  const line = page.locator('.connector-line');
  const point = await line.evaluate((el) => {
    const svg = el as SVGLineElement;
    const m = svg.getScreenCTM();
    if (!m) throw new Error('no matrix');
    return { x: svg.x2.baseVal.value * m.a + m.e, y: svg.y2.baseVal.value * m.d + m.f };
  });
  expect(Math.abs(point.x - (device.x + device.width / 2))).toBeLessThan(2);
  expect(Math.abs(point.y - device.y)).toBeLessThan(2);
});

/** The world transform: changes whenever the canvas pans or zooms. */
const view = (page: Page) => page.locator('.world').evaluate((el) => (el as HTMLElement).style.transform);

test('scrolls a scroll box in the page instead of panning, until its end', async ({ page }) => {
  await open(page);
  const feed = screen(page, 0).locator('.feed');
  const box = await feed.boundingBox();
  if (!box) throw new Error('feed not visible');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const before = await view(page);

  await page.mouse.wheel(0, 40);
  await expect.poll(() => feed.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect(await view(page)).toBe(before);

  // At the bottom the box can't move further down, so the wheel pans the canvas.
  await feed.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await page.mouse.wheel(0, 40);
  await expect.poll(() => view(page)).not.toBe(before);
});

test('a wheel over the page outside scroll boxes pans the canvas', async ({ page }) => {
  await open(page);
  const header = await screen(page, 0).locator('.card-header').boundingBox();
  if (!header) throw new Error('header not visible');
  await page.mouse.move(header.x + 10, header.y + 5);
  const before = await view(page);
  await page.mouse.wheel(0, 40);
  await expect.poll(() => view(page)).not.toBe(before);
});

test('lets go of Space-to-pan when the page loses focus', async ({ page }) => {
  await open(page);
  // In Interact mode a click hands focus to the page, so Space goes through the page's handler.
  await page.keyboard.press('i');
  await screen(page, 0).locator('.card-header').click();
  await expect
    .poll(() =>
      screen(page, 0)
        .locator('body')
        .evaluate(() => document.hasFocus()),
    )
    .toBe(true);
  await page.keyboard.down('Space');
  await expect(page.locator('.stage')).toHaveClass(/can-pan/);
  // The key comes up somewhere else (another window): the page only sees blur.
  await screen(page, 0)
    .locator('body')
    .evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(page.locator('.stage')).not.toHaveClass(/can-pan/);
  await page.keyboard.up('Space');
});

test('turns off overscroll so a sideways swipe cannot navigate away', async ({ page }) => {
  await open(page);
  const overscroll = await page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorX);
  expect(overscroll).toBe('none');
});

test('shows the detected framework in the board title', async ({ page }) => {
  await open(page);
  // The fixture's own package.json: React, no CSS framework.
  await expect(page.locator('.board-title')).toHaveText(/localhost:5174 · React$/);
});

test('sends edits to Claude, then withdraws one that is discarded', async ({ page }) => {
  await open(page);
  await bumpHeaderFont(page);
  const send = page.getByRole('button', { name: /^Send 1 edit to Claude$/ });
  await expect(page.locator('.edit-state')).toHaveText('Not sent');
  await send.click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  await expect(page.getByRole('button', { name: 'All edits sent' })).toBeDisabled();

  const held = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  expect(held).toEqual([
    expect.objectContaining({ status: 'pending', changes: [{ prop: 'font-size', from: '14px', to: '24px' }] }),
  ]);

  // Changing it again needs a resend.
  const size = page.locator('.field[title="font-size"] input');
  await size.press('ArrowUp');
  await expect(page.locator('.edit-state')).toHaveText('Changed since sent');

  await page.getByRole('button', { name: 'Discard edit' }).click();
  await expect.poll(() => page.request.get('/__canvas/api/edits').then((r) => r.json())).toEqual([]);
});

test('copies the selection’s name, by click and with ⇧C', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await screen(page, 0).locator('.card-header').click();
  const name = page.locator('.copy-name');
  await expect(name).toContainText('Recent orders · / · Laptop');
  await name.click();
  await expect(name).toContainText('Copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Recent orders · / · Laptop');

  // A screen's name, copied with the shortcut.
  await page.locator('.device-label').first().click();
  await page.evaluate(() => navigator.clipboard.writeText(''));
  await page.keyboard.press('Shift+C');
  await expect(page.locator('.copy-name')).toContainText('Copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/ · \/ · Laptop$/);
});

test('a variant starts as a copy of its screen, then keeps its edits to itself', async ({ page }) => {
  await open(page);
  await bumpHeaderFont(page, 0); // shared: 14px → 24px

  await page.locator('.device-label').first().click();
  await page.getByRole('button', { name: 'Duplicate as variant' }).click();
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(page.locator('.variant-name')).toHaveText('Variant A');
  // It starts as the same version: the shared edit is copied in.
  await expect(screen(page, 1).locator('.card-header')).toHaveCSS('font-size', '24px');
  await expect(page.locator('.edit-list > li')).toHaveCount(2);

  // An edit in the variant stays there… (wait for the click to select there before typing)
  await screen(page, 1).locator('.card-header').click();
  await expect(page.locator('.device').nth(1)).toHaveClass(/is-active/);
  const size = page.locator('.field[title="font-size"] input');
  await size.fill('30');
  await size.press('Enter');
  await expect(screen(page, 1).locator('.card-header')).toHaveCSS('font-size', '30px');
  await expect(screen(page, 0).locator('.card-header')).toHaveCSS('font-size', '24px');
  await expect(page.locator('.edit-list > li')).toHaveCount(2);

  // …and the original's edits don't reach it.
  await screen(page, 0).locator('.card-header').click();
  await expect(page.locator('.device').nth(0)).toHaveClass(/is-active/);
  await size.fill('18');
  await size.press('Enter');
  await expect(screen(page, 0).locator('.card-header')).toHaveCSS('font-size', '18px');
  await expect(screen(page, 1).locator('.card-header')).toHaveCSS('font-size', '30px');

  // Renaming shows on the frame; discarding takes the variant's edits with it.
  await page.locator('.device-label').nth(1).click();
  await page.getByRole('textbox', { name: 'Variant name' }).fill('Roomy');
  await expect(page.locator('.variant-name')).toHaveText('Roomy');
  await page.getByRole('button', { name: 'Discard variant' }).click();
  await expect(page.locator('.device')).toHaveCount(1);
  await expect(page.locator('.edit-list > li')).toHaveCount(1);
});

test('a variant survives a reload of the board', async ({ page }) => {
  await open(page);
  await page.locator('.device-label').first().click();
  await page.getByRole('button', { name: 'Duplicate as variant' }).click();
  await expect(page.locator('.variant-name')).toHaveText('Variant A');
  await page.reload();
  await expect(page.locator('.variant-name')).toHaveText('Variant A');
});

test('sends one version of a page, marking the other not chosen', async ({ page }) => {
  await open(page);
  await bumpHeaderFont(page, 0); // the original: 24px
  await page.locator('.device-label').first().click();
  await page.getByRole('button', { name: 'Duplicate as variant' }).click();
  await screen(page, 1).locator('.card-header').click();
  await expect(page.locator('.device').nth(1)).toHaveClass(/is-active/);
  const size = page.locator('.field[title="font-size"] input');
  await size.fill('30');
  await size.press('Enter');

  // Two versions of / and none picked: the plain Send holds them back.
  await expect(page.getByRole('button', { name: 'Pick a version to send' })).toBeDisabled();

  await page.locator('.device-label').nth(1).click();
  await page.getByRole('button', { name: 'Send this version to Claude' }).click();
  await expect
    .poll(() => page.request.get('/__canvas/api/edits').then((r) => r.json()))
    .toEqual([
      expect.objectContaining({ variant: 'Variant A', changes: [{ prop: 'font-size', from: '14px', to: '30px' }] }),
    ]);
  await expect(page.locator('.edit-state').first()).toHaveText('Not chosen');
  // The original's preview is off: what Claude applies is the variant.
  await expect(screen(page, 0).locator('.card-header')).toHaveCSS('font-size', '14px');

  // Clean up the shared server: discarding the variant withdraws its edit.
  await page.getByRole('button', { name: 'Discard variant' }).click();
  await expect.poll(() => page.request.get('/__canvas/api/edits').then((r) => r.json())).toEqual([]);
});

test('shows a variant Claude proposes over MCP', async ({ page }) => {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  await open(page);
  await screen(page, 0).locator('.card-header').click();
  const selector = ((await page.locator('.sel-head').getAttribute('title')) ?? '').split('\n')[0];

  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4410/__canvas/mcp')));
  const result = await client.callTool({
    name: 'propose_variant',
    arguments: { screen: '/', name: 'Roomy', changes: [{ selector, prop: 'padding-top', value: '24px' }] },
  });
  await client.close();
  expect(result.isError).toBeFalsy();

  await expect(page.locator('.variant-name')).toHaveText('Roomy');
  await expect(screen(page, 1).locator('.card-header')).toHaveCSS('padding-top', '24px');
  await expect(screen(page, 0).locator('.card-header')).toHaveCSS('padding-top', '12px');
  await expect(page.locator('.edit-variant')).toHaveText('Roomy');
});

test('resetting one version never clears another version’s previews', async ({ page }) => {
  await open(page);
  await bumpHeaderFont(page, 0); // original 24px
  await page.locator('.device-label').first().click();
  await page.getByRole('button', { name: 'Duplicate as variant' }).click();
  await expect(screen(page, 1).locator('.card-header')).toHaveCSS('font-size', '24px');

  // Discard the variant's copy: the original keeps its preview.
  await page
    .locator('.edit-list > li')
    .filter({ hasText: 'Variant A' })
    .getByRole('button', { name: 'Discard edit' })
    .click();
  await expect(screen(page, 1).locator('.card-header')).toHaveCSS('font-size', '14px');
  await expect(screen(page, 0).locator('.card-header')).toHaveCSS('font-size', '24px');

  // Give the variant its own edit, choose it: its preview stays, the original's goes.
  await screen(page, 1).locator('.card-header').click();
  await expect(page.locator('.device').nth(1)).toHaveClass(/is-active/);
  const size = page.locator('.field[title="font-size"] input');
  await size.fill('30');
  await size.press('Enter');
  await page.locator('.device-label').nth(1).click();
  await page.getByRole('button', { name: 'Send this version to Claude' }).click();
  await expect(screen(page, 0).locator('.card-header')).toHaveCSS('font-size', '14px');
  await expect(screen(page, 1).locator('.card-header')).toHaveCSS('font-size', '30px');

  // Discarding the chosen variant brings the original's version back into play.
  await page.getByRole('button', { name: 'Discard variant' }).click();
  await expect(screen(page, 0).locator('.card-header')).toHaveCSS('font-size', '24px');
  await expect(page.locator('.edit-state')).toHaveText('Not sent');
  await expect.poll(() => page.request.get('/__canvas/api/edits').then((r) => r.json())).toEqual([]);
});

test('two variants Claude proposes at once both appear', async ({ page }) => {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  await open(page);
  await screen(page, 0).locator('.card-header').click();
  const selector = ((await page.locator('.sel-head').getAttribute('title')) ?? '').split('\n')[0];
  const call = async (name: string, value: string) => {
    const client = new Client({ name: 'e2e', version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4410/__canvas/mcp')));
    const changes = [{ selector, prop: 'padding-top', value }];
    await client.callTool({ name: 'propose_variant', arguments: { screen: '/', name, changes } });
    await client.close();
  };
  await Promise.all([call('Roomy', '24px'), call('Compact', '4px')]);
  await expect(page.locator('.variant-name')).toHaveCount(2);
  expect((await page.locator('.variant-name').allTextContents()).sort()).toEqual(['Compact', 'Roomy']);
  // Each got its own place: the second didn't overwrite the first.
  const xs = await page.locator('.device').evaluateAll((els) => els.map((e) => (e as HTMLElement).style.left));
  expect(new Set(xs).size).toBe(3);
});

test('edits survive a reload, previewed again and with their status', async ({ page }) => {
  await open(page);
  await bumpHeaderFont(page, 0);
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');

  await page.reload();
  await expect(screen(page, 0).locator('.card-header')).toHaveCSS('font-size', '24px');
  await expect(page.locator('.edit-list > li')).toHaveCount(1);
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  await expect(page.locator('.edits-earlier')).toHaveCount(0);

  await page.getByRole('button', { name: 'Discard edit' }).click();
  await expect.poll(() => page.request.get('/__canvas/api/edits').then((r) => r.json())).toEqual([]);
  await page.reload();
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
  await expect(page.locator('.edit-list > li')).toHaveCount(0);
});

test('the activity log shows who sent, applied and withdrew an edit', async ({ page }) => {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  await open(page);
  await bumpHeaderFont(page, 0);
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await page.getByRole('button', { name: /^Activity/ }).click();
  const newest = page.locator('.activity-list li').first();
  await expect(newest).toContainText('sent: font-size 14px → 24px');

  const [held] = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4410/__canvas/mcp')));
  await client.callTool({ name: 'mark_applied', arguments: { id: held.id, note: 'src/App.tsx:20' } });
  await client.close();
  await expect(page.locator('.activity-list li').filter({ hasText: 'Claude applied' }).first()).toContainText(
    'src/App.tsx:20',
  );

  // Clean up the shared server; withdrawing is logged too.
  await page.getByRole('button', { name: 'Discard edit' }).click();
  await expect(newest).toContainText('withdrawn');
});

/** Delete every comment thread on the shared server. */
async function clearComments(page: Page) {
  const { threads } = await page.request.get('/__canvas/api/comments').then((r) => r.json());
  for (const t of threads) await page.request.post('/__canvas/api/comments/delete', { data: { id: t.id } });
}

test('comments on an element and on the canvas; pins survive a reload', async ({ page }) => {
  await open(page);
  await clearComments(page);
  await page.keyboard.press('c');
  await expect(page.getByRole('radio', { name: 'Comment' })).toHaveAttribute('aria-checked', 'true');

  // A click in a screen pins to the element under it, and the app never sees the click.
  await screen(page, 0).locator('.button').click();
  const box = page.getByRole('textbox', { name: 'Comment' });
  await box.fill('Make this the primary action');
  await box.press('ControlOrMeta+Enter');
  await expect(box).toHaveCount(0);
  await expect(screen(page, 0).locator('.button')).toHaveText('Clicked 0 times');
  const pins = page.locator('.comment-pin[data-thread]');
  await expect(pins).toHaveCount(1);
  await expect(pins.first()).toHaveAccessibleName(/Make this the primary action/);

  // A click on empty canvas pins to that spot; Esc drops an unfinished one.
  const stage = (await page.locator('.stage').boundingBox()) ?? { x: 0, y: 0, height: 0 };
  await page.mouse.click(stage.x + 16, stage.y + stage.height / 2);
  await expect(box).toBeVisible();
  await box.press('Escape');
  await expect(box).toHaveCount(0);
  await page.mouse.click(stage.x + 16, stage.y + stage.height / 2);
  await box.fill('Ideas for later');
  await page.getByRole('button', { name: 'Post' }).click();
  await expect(pins).toHaveCount(2);

  const { threads } = await page.request.get('/__canvas/api/comments').then((r) => r.json());
  expect(threads.map((t: { anchor: { kind: string } }) => t.anchor.kind)).toEqual(['element', 'canvas']);
  expect(threads[0]).toMatchObject({ anchor: { text: 'Clicked 0 times' }, breakpoint: 'Laptop' });

  // Threads live on the server: a reload finds the element again and redraws both pins.
  await page.reload();
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
  await expect(pins).toHaveCount(2);
  await clearComments(page);
  await expect(pins).toHaveCount(0);
});

test('threads panel: reply, resolve, pin somewhere else, delete', async ({ page }) => {
  await open(page);
  await clearComments(page);
  await page.keyboard.press('c');
  await screen(page, 0).locator('.card-header').click();
  await page.getByRole('textbox', { name: 'Comment' }).fill('Header feels cramped');
  await page.keyboard.press('ControlOrMeta+Enter');

  // Posting opens the thread in the Comments tab.
  await expect(page.getByRole('tab', { name: /Comments/ })).toHaveAttribute('aria-selected', 'true');
  const thread = page.getByRole('region', { name: 'Thread' });
  await expect(thread.locator('.message-body')).toHaveText(['Header feels cramped']);
  await thread.getByRole('textbox', { name: 'Reply' }).fill('Try pt-4');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(thread.locator('.message-body')).toHaveText(['Header feels cramped', 'Try pt-4']);

  // Resolving takes the pin off the canvas once the thread is closed, and moves it to Resolved.
  await thread.getByRole('button', { name: 'Resolve' }).click();
  await expect(thread.getByRole('button', { name: 'Reopen' })).toBeVisible();
  await page.keyboard.press('Escape');
  const list = page.getByRole('region', { name: 'Comments' });
  await expect(list.getByText('No open threads here.')).toBeVisible();
  await expect(page.locator('.comment-pin[data-thread]')).toHaveCount(0);
  await list.getByRole('radio', { name: 'Resolved' }).click();
  await list.getByRole('button', { name: /Header feels cramped/ }).click();
  await thread.getByRole('button', { name: 'Reopen' }).click();

  // Leaving the thread disarms "Pin somewhere else": the next click starts a new comment instead.
  await thread.getByRole('button', { name: 'Pin somewhere else' }).click();
  await thread.getByRole('button', { name: 'All comments' }).click();
  await screen(page, 0).locator('.button').click();
  await expect(page.getByRole('textbox', { name: 'Comment' })).toBeVisible();
  await page.keyboard.press('Escape');
  await list.getByRole('radio', { name: 'Open' }).click();
  await list.getByRole('button', { name: /Header feels cramped/ }).click();
  await expect(thread.locator('.thread-where')).toHaveText(/Recent orders/);

  // Pin it somewhere else: the next click in a screen moves it.
  await thread.getByRole('button', { name: 'Pin somewhere else' }).click();
  await expect(thread.getByText(/Click an element, a screen or the canvas/)).toBeVisible();
  await screen(page, 0).locator('.button').click();
  await expect(thread.locator('.thread-where')).toHaveText(/Clicked 0 times/);
  await expect(page.getByRole('radio', { name: 'Inspect' })).toHaveAttribute('aria-checked', 'true');

  await thread.getByRole('button', { name: 'Delete thread' }).click();
  await thread.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(list.getByText(/No comments yet/)).toBeVisible();
  const { threads } = await page.request.get('/__canvas/api/comments').then((r) => r.json());
  expect(threads).toEqual([]);
});

test('asks Claude about a thread; its suggested edits resolve the thread once verified', async ({ page }) => {
  await open(page);
  await clearComments(page);
  await page.keyboard.press('c');
  await screen(page, 0).locator('.card-header').click();
  await page.getByRole('textbox', { name: 'Comment' }).fill('Header feels cramped');
  await page.keyboard.press('ControlOrMeta+Enter');
  const thread = page.getByRole('region', { name: 'Thread' });
  await thread.getByRole('button', { name: 'Ask Claude' }).click();
  await expect(thread.locator('.claude-state')).toHaveText('Waiting for Claude');

  // Claude, as an MCP client: the thread is in its queue with the element it's pinned to.
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const claude = new Client({ name: 'e2e', version: '1.0.0' });
  await claude.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4410/__canvas/mcp')));
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = await claude.callTool({ name, arguments: args });
    return JSON.parse((r.content as { text: string }[])[0].text);
  };
  const pending = await call('get_pending_edits', {});
  expect(pending.comments).toHaveLength(1);
  const id = pending.comments[0].id;
  expect(pending.comments[0].anchor).toMatchObject({ page: '/', text: 'Recent orders' });

  // A suggestion previews on the element as an unsent edit, and its note is Claude's reply.
  await call('suggest_edits', {
    id,
    changes: [{ prop: 'padding-top', value: '24px' }],
    note: 'Try 24px of top padding.',
  });
  await expect(screen(page, 0).locator('.card-header')).toHaveCSS('padding-top', '24px');
  await expect(thread.locator('.message-body')).toHaveText(['Header feels cramped', 'Try 24px of top padding.']);
  await expect(thread.locator('.avatar.is-claude')).toHaveCount(1);
  await expect(thread.locator('.claude-row')).toContainText('Ask Claude again');

  // The suggestion is linked to its thread, both ways.
  await expect(thread.locator('.thread-linked')).toHaveText('1 edit from this thread: 1 not sent');
  await page.getByRole('tab', { name: 'Design' }).click();
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  const [sent] = await call('get_pending_edits', {}).then((p) => p.edits);
  expect(sent.thread).toBe(id);
  await page.getByRole('button', { name: 'From a comment' }).click();
  await expect(thread.locator('.thread-linked')).toHaveText('1 edit from this thread: 1 waiting for Claude');

  // Claude applies it (here, a stylesheet stands in for the source change); once the canvas
  // verifies it, the canvas resolves the thread.
  await screen(page, 0)
    .locator('head')
    .evaluate((head) => {
      const style = document.createElement('style');
      style.id = 'e2e-applied';
      style.textContent = '.card-header { padding-top: 24px !important; }';
      head.append(style);
    });
  await call('mark_applied', { id: sent.id, note: 'src/App.tsx:20' });
  await expect(thread.getByRole('button', { name: 'Reopen' })).toBeVisible();
  await expect(thread.locator('.thread-linked')).toHaveText('1 edit from this thread: 1 verified');
  await expect(thread.locator('.claude-row')).toHaveCount(0);
  await claude.close();

  await page.getByRole('tab', { name: 'Design' }).click();
  await page.getByRole('button', { name: 'Discard edit' }).click();
  await expect.poll(() => page.request.get('/__canvas/api/edits').then((r) => r.json())).toEqual([]);
  await clearComments(page);
});

test('@mentions: suggestions while typing, and @Claude asks Claude', async ({ page }) => {
  await open(page);
  await clearComments(page);
  await page.keyboard.press('c');
  await screen(page, 0).locator('.card-header').click();
  await page.getByRole('textbox', { name: 'Comment' }).fill('Header feels cramped');
  await page.keyboard.press('ControlOrMeta+Enter');
  const thread = page.getByRole('region', { name: 'Thread' });
  await expect(thread.locator('.claude-row')).toContainText('Ask Claude');

  const reply = thread.getByRole('textbox', { name: 'Reply' });
  await reply.pressSequentially('What do you think @cl');
  const options = thread.getByRole('list', { name: 'Mention' });
  await expect(options.getByRole('button')).toHaveText(['@Claude']);
  await page.keyboard.press('Enter');
  await expect(reply).toHaveValue('What do you think @Claude ');
  await expect(options).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+Enter');

  await expect(thread.locator('.message-body .mention.is-claude')).toHaveText('@Claude');
  await expect(thread.locator('.claude-state')).toHaveText('Waiting for Claude');
  await clearComments(page);
});

test("the app can't reach the canvas: its window, storage and API are another origin", async ({ page }) => {
  await open(page);
  const reach = await screen(page, 0)
    .locator('body')
    .evaluate(async () => {
      let parentReadable = true;
      try {
        void window.parent.location.href;
      } catch {
        parentReadable = false;
      }
      const shell = `${location.protocol}//${location.hostname}:4410`;
      const post = await fetch(`${shell}/__canvas/api/comments`, {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: JSON.stringify({ anchor: { kind: 'canvas', x: 0, y: 0 }, body: 'Planted' }),
      }).then(
        (r) => r.status,
        () => 'blocked',
      );
      return { parentReadable, post, origin: location.origin };
    });
  expect(reach.origin).toBe('http://localhost:4420');
  expect(reach.parentReadable).toBe(false);
  expect(reach.post).not.toBe(200);
  const { threads } = await page.request.get('/__canvas/api/comments').then((r) => r.json());
  expect(threads.some((t: { messages: { body: string }[] }) => t.messages[0].body === 'Planted')).toBe(false);
});
