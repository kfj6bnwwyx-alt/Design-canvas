import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { clearBoardBeforeEach, inspectorStarted, open, screen, screenSettled, view } from './helpers.ts';
import { expect, type Locator, type Page, test } from './test.ts';

// The bar of everyday controls at a picked element, which every other flow runs without (test.ts).
clearBoardBeforeEach();
test.use({ elementBar: 'on', viewport: { width: 1440, height: 900 } });

const clearEdits = async (page: Page) => {
  const held = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  for (const e of held) await page.request.post('/__canvas/api/edits/withdraw', { data: { id: e.id } });
};
test.afterEach(({ page }) => clearEdits(page));

const bar = (page: Page) => page.getByRole('toolbar', { name: 'Quick controls' });
const right = (page: Page) => page.locator('aside.panel');
const tab = (page: Page, name: string) => right(page).getByRole('tab', { name });
const panelSize = (page: Page) => right(page).locator('.field[title="font-size"] input');
const barSize = (page: Page) => bar(page).getByRole('textbox', { name: 'Font size' });
const askIcon = (page: Page) => page.getByRole('button', { name: 'Ask Claude about this' });
const title = (page: Page) => screen(page, 0).locator('h1');

async function box(target: Locator) {
  const found = await target.boundingBox();
  if (!found) throw new Error(`${target} isn't on screen`);
  return found;
}

/** The bar over the element's middle, and clear of it above. */
const isAbove = (page: Page, element: Locator) =>
  expect(async () => {
    const [over, at] = [await box(bar(page)), await box(element)];
    expect(over.y + over.height).toBeLessThanOrEqual(at.y);
    expect(Math.abs(over.x + over.width / 2 - (at.x + at.width / 2))).toBeLessThan(2);
  }).toPass();

async function pick(page: Page, selector: string) {
  await open(page);
  await inspectorStarted(page, 0);
  await screenSettled(page, 0);
  await screen(page, 0).locator(selector).first().click();
}

async function pickTitle(page: Page) {
  await pick(page, 'h1');
  await expect(bar(page)).toBeVisible();
}

/** The wheel over bare board, below the screen. */
async function wheel(page: Page, dy: number) {
  const stage = await box(page.locator('.stage'));
  await page.mouse.move(stage.x + 20, stage.y + stage.height - 100);
  const before = await view(page);
  await page.mouse.wheel(0, dy);
  await expect.poll(() => view(page)).not.toBe(before);
}

test('a picked title has its bar above it, and a change there is the panel’s', async ({ page }) => {
  await pickTitle(page);
  await isAbove(page, title(page));
  await expect(barSize(page)).toHaveValue('28');
  await expect(bar(page)).not.toBeFocused();

  await barSize(page).press('ArrowUp');
  await expect(title(page)).toHaveCSS('font-size', '29px');
  await expect(panelSize(page)).toHaveValue('29');
  await expect(page.locator('.edit-list > li')).toHaveCount(1);
});

test('a card gets fill, radius and space, and its margin changes from Space', async ({ page }) => {
  await pick(page, '.card-header');
  await right(page).getByRole('button', { name: 'Select parent' }).click();
  await expect(page.locator('.sel-name')).toHaveText('section.card');
  await expect(bar(page).locator('.color-label')).toHaveText('Fill');
  await expect(bar(page).getByRole('textbox', { name: 'Border radius' })).toHaveValue('8');
  await expect(bar(page).getByRole('textbox', { name: 'Font size' })).toHaveCount(0);

  const space = bar(page).getByRole('button', { name: /^Space/ });
  await expect(space).toHaveText('Space 0');
  await space.click();
  const rows = page.getByRole('dialog', { name: 'Space' });
  await rows.getByRole('textbox', { name: 'Margin bottom' }).press('Shift+ArrowUp');
  await expect(screen(page, 0).locator('.card')).toHaveCSS('margin-bottom', '10px');
  await expect(space).toHaveText('Space 0 0 10 0');
  await expect(space).toHaveClass(/is-changed/);
  // The rows stay open while the element changes size under them.
  await expect(rows).toBeVisible();

  // Esc closes them alone, and the element stays picked.
  await page.keyboard.press('Escape');
  await expect(rows).toHaveCount(0);
  await expect(space).toBeFocused();
  await expect(bar(page)).toBeVisible();
});

test('it follows the board as it pans, zooms and Claude’s panel goes, and is gone with its element', async ({
  page,
}) => {
  await pickTitle(page);
  await wheel(page, 40);
  await isAbove(page, title(page));

  const before = await view(page);
  await page.keyboard.press('ControlOrMeta+-');
  await expect.poll(() => view(page)).not.toBe(before);
  await screenSettled(page, 0);
  await isAbove(page, title(page));

  await page.getByRole('complementary', { name: 'Claude' }).getByRole('button', { name: 'Close' }).click();
  await screenSettled(page, 0);
  await isAbove(page, title(page));

  await wheel(page, 2000);
  await expect(bar(page)).toHaveCount(0);
  await wheel(page, -2000);
  await isAbove(page, title(page));
});

test('a list open in the bar closes as the board moves', async ({ page }) => {
  await pickTitle(page);
  await bar(page)
    .getByRole('button', { name: /^Space/ })
    .click();
  const rows = page.getByRole('dialog', { name: 'Space' });
  await expect(rows).toBeVisible();
  await wheel(page, 40);
  await expect(rows).toHaveCount(0);
  await isAbove(page, title(page));
});

test('All controls opens the closed panel, and leaves Layers', async ({ page }) => {
  await pickTitle(page);
  const all = bar(page).getByRole('button', { name: 'All controls' });
  await right(page).getByRole('button', { name: 'Hide panel' }).click();
  await expect(right(page)).toBeHidden();
  await all.click();
  await expect(tab(page, 'Controls')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, 'Controls')).toBeFocused();

  await tab(page, 'Layers').click();
  await expect(tab(page, 'Layers')).toHaveAttribute('aria-selected', 'true');
  await all.click();
  await expect(tab(page, 'Controls')).toHaveAttribute('aria-selected', 'true');
});

test('Ask opens the box under the element, and Esc brings the bar back on Ask', async ({ page }) => {
  await pickTitle(page);
  await expect(askIcon(page)).toHaveCount(0);
  await bar(page).getByRole('button', { name: 'Ask' }).click();
  const message = page.getByRole('textbox', { name: 'Ask Claude' });
  await expect(message).toBeFocused();
  await expect(bar(page)).toHaveCount(0);
  const [under, element] = [await box(page.locator('.ask-bar')), await box(title(page))];
  expect(under.y).toBeGreaterThanOrEqual(element.y + element.height);

  await message.press('Escape');
  await expect(bar(page).getByRole('button', { name: 'Ask' })).toBeFocused();
});

test('⌫ on a button of the bar deletes nothing, nor after the bar has gone with it', async ({ page }) => {
  await open(page);
  await page.locator('.device-label').first().click();
  await page.keyboard.press('ControlOrMeta+d');
  await expect(page.locator('.device')).toHaveCount(2);
  await screenSettled(page, 0);
  await title(page).click();

  const unpicked = async () => {
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Delete');
    await expect(page.locator('.device')).toHaveCount(2);
    await expect(page.locator('.sel-name')).toContainText('h1');
  };
  await bar(page).getByRole('button', { name: 'All controls' }).focus();
  await unpicked();

  await bar(page).getByRole('button', { name: 'All controls' }).focus();
  await page.keyboard.press('Shift+1');
  await wheel(page, 3000);
  await expect(bar(page)).toHaveCount(0);
  await expect(page.locator('.focus-rest')).toBeFocused();
  await unpicked();
});

test('turned off in the menu it stays gone, and the ask icon is back', async ({ page }) => {
  await pickTitle(page);
  await page.getByRole('button', { name: 'Show or hide' }).click();
  const row = page.getByRole('menuitemcheckbox', { name: 'Bar at the element' });
  await expect(row).toHaveAttribute('aria-checked', 'true');
  await row.click();
  await expect(row).toHaveAttribute('aria-checked', 'false');
  await expect(bar(page)).toHaveCount(0);

  await pick(page, 'h1');
  await title(page).hover();
  await expect(askIcon(page)).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
});

test.describe('where Claude cannot run', () => {
  const PORT = 4760;
  let canvas: ChildProcess;
  let project: string;
  test.use({ baseURL: `http://localhost:${PORT}` });

  test.beforeAll(async () => {
    project = await projectFolder('noclaude-');
    canvas = await startCanvas(PORT, 'http://localhost:5174', project, ['--no-claude']);
  });
  test.afterAll(async () => {
    canvas?.kill();
    await fs.rm(project, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  test('the bar has no Ask', async ({ page }) => {
    const loaded = page.waitForResponse((r) => r.url().endsWith('/__canvas/api/claude'));
    await pickTitle(page);
    await loaded;
    await expect(bar(page).getByRole('button', { name: 'All controls' })).toBeVisible();
    await expect(bar(page).getByRole('button', { name: 'Ask' })).toHaveCount(0);
  });
});

test.describe('on a last-seen snapshot', () => {
  const SITE_PORT = 5290;
  const PORT = 4763;
  let site: http.Server;
  let canvas: ChildProcess;
  let project: string;
  test.use({ baseURL: `http://localhost:${PORT}` });

  test.beforeEach(async () => {
    site = http.createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>One</title><h1>Saved</h1>');
    });
    await new Promise<void>((resolve) => site.listen(SITE_PORT, '127.0.0.1', resolve));
    project = await projectFolder('barsnap-');
    canvas = await startCanvas(PORT, `http://localhost:${SITE_PORT}`, project);
  });
  test.afterEach(async () => {
    canvas?.kill();
    stopSite();
    await fs.rm(project, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  function stopSite() {
    site.closeAllConnections();
    site.close();
  }

  test('there is no bar', async ({ page, request }) => {
    test.setTimeout(90_000);
    await page.goto('/__canvas/');
    await expect(title(page)).toHaveText('Saved');
    await page.mouse.move(5, 450);
    const listed = async () => (await (await request.get('/__canvas/api/snapshots')).json()).snapshots.length;
    await expect.poll(listed, { timeout: 60_000 }).toBeGreaterThan(0);

    stopSite();
    await page.reload();
    const shot = page.locator('.device-snapshot').first();
    await expect(shot).toHaveClass(/is-reading/, { timeout: 30_000 });
    await shot.locator('iframe').contentFrame().locator('h1').click();
    await expect(page.locator('.sel-readonly')).toContainText('Last-seen snapshot');
    await expect(bar(page)).toHaveCount(0);
  });
});

/** A project of its own, not in the system's temporary folder, whose notice would lie over the page. */
async function projectFolder(prefix: string): Promise<string> {
  const projects = path.resolve('node_modules/.canvas-e2e');
  await fs.mkdir(projects, { recursive: true });
  const project = await fs.mkdtemp(path.join(projects, prefix));
  await fs.writeFile(path.join(project, 'package.json'), '{}');
  return project;
}

async function startCanvas(port: number, target: string, project: string, extra: string[] = []): Promise<ChildProcess> {
  const args = ['bin/canvas.js', '--target', target, '--project', project, ...extra];
  args.push('--port', String(port), '--app-port', String(port + 1), '--draft-port', String(port + 2));
  const canvas = spawn('node', args, { stdio: 'ignore' });
  const up = () =>
    fetch(`http://localhost:${port}/__canvas/`).then(
      (r) => r.ok,
      () => false,
    );
  await expect.poll(up, { timeout: 20_000 }).toBe(true);
  return canvas;
}

test.describe('on a page with tokens', () => {
  test.use({ baseURL: 'http://localhost:4411' });

  async function pickCard(page: Page) {
    await page.goto('/__canvas/');
    await expect(screen(page, 0).locator('.card-header')).toBeVisible();
    const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
    const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
    const client = new Client({ name: 'e2e', version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4411/__canvas/mcp')));
    await client.callTool({ name: 'add_screens', arguments: { pages: [{ page: '/fields.html' }] } });
    await client.close();
    await expect(page.locator('.device')).toHaveCount(2);
    await inspectorStarted(page, 1);
    await screenSettled(page, 1);
    await screen(page, 1).locator('.token-card').click();
    await expect(bar(page)).toBeVisible();
  }

  test('a token’s name and an off-scale value show in the bar as in the panel', async ({ page }) => {
    await pickCard(page);
    await bar(page)
      .getByRole('button', { name: /^Colour token,/ })
      .click();
    await page
      .locator('.token-choices [role="menuitemradio"]')
      .filter({ has: page.locator('.token-name', { hasText: /^--brand$/ }) })
      .click();
    await expect(bar(page).locator('.color-value')).toHaveText('--brand');
    await expect(right(page).locator('label.color').filter({ hasText: 'Text' }).locator('.color-value')).toHaveText(
      '--brand',
    );

    const space = bar(page).getByRole('button', { name: /^Space/ });
    await space.click();
    const top = page.getByRole('dialog', { name: 'Space' }).getByRole('textbox', { name: 'Padding top' });
    await expect(top).toHaveAttribute('aria-description', 'from --card-pad');
    await top.fill('13.5');
    await top.press('Enter');
    await expect(screen(page, 1).locator('.token-card')).toHaveCSS('padding-top', '13.5px');
    await expect(space).toHaveClass(/is-off-scale/);
    await expect(right(page).locator('.field[title^="padding-top"]')).toHaveClass(/is-off-scale/);
  });
});
