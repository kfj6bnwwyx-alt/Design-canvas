import fs from 'node:fs/promises';
import { inspectorStarted, screen, screenSettled } from './helpers.ts';
import { expect, type Page, test } from './test.ts';

// Under the selected element's name, Controls says whether it is a component, a one-off or something repeated
// (fixtures/components, whose dev build marks each element with where it is written, and fixtures/components-plain,
// whose doesn't, so that only an element's classes and words can say).

const AT = 'http://localhost:4730';
const PLAIN = 'http://localhost:4740';

test.afterEach(async ({ request }) => {
  for (const at of [AT, PLAIN]) await request.delete(`${at}/__canvas/api/board/saved`);
  // Sent edits and the ones kept in the project outlast a flow, and would be on the next one's element.
  await request.post(`${AT}/__canvas/api/edits/withdraw`, { data: {} });
  await request.delete(`${AT}/__canvas/api/edits/tracked`);
});

const label = (page: Page) => page.locator('.component-label');
const name = (page: Page) => page.locator('.sel-name');

async function open(page: Page, at = AT) {
  await page.goto(`${at}/__canvas/`);
  await inspectorStarted(page, 0);
  await screenSettled(page, 0);
}

async function pick(page: Page, selector: string, expected: string) {
  await screen(page, 0).locator(selector).first().click();
  await expect(name(page)).toHaveText(expected);
}

test('a button, the text a page put in a card and a row are told apart', async ({ page }) => {
  await open(page);
  await pick(page, '.btn', 'button.btn');
  await expect(label(page)).toHaveText('Component: Button Used in 1 file');

  await pick(page, '.note', 'p.note');
  await expect(label(page)).toHaveText('One-off');

  await pick(page, '.order-row', 'li.order-row');
  await expect(label(page)).toHaveText('Component: OrderRow Used in 2 files');
});

test('selecting the parent of a button reaches the card', async ({ page }) => {
  await open(page);
  await pick(page, '.btn', 'button.btn');
  await page.getByRole('button', { name: 'Select parent' }).click();
  await expect(name(page)).toHaveText('section.card');
  await expect(label(page)).toHaveText('Component: Card Used in 2 files');
});

test('with no marks, an element is told by its classes with its own words', async ({ page }) => {
  await open(page, PLAIN);
  await pick(page, '.intro', 'p.intro');
  await expect(label(page)).toHaveText('One-off');

  await pick(page, '.notice', 'p.notice');
  await expect(label(page)).toHaveText('Component: Notice Used in 1 file');
});

test('with no marks, one of two buttons with the same classes is not sure, and says why', async ({ page }) => {
  await open(page, PLAIN);
  // One is the page's and one the component's: neither is said to be either. The first's classes and words are both in
  // the page, though Button's could come to the same; the second's words are in no tag with its classes.
  for (const [words, why] of [
    ['Ask us about an order', /More than one place in the code/],
    ['Track a delivery today', /classes alone/],
  ] as const) {
    await pick(page, '.intro', 'p.intro');
    await screen(page, 0).getByRole('button', { name: words }).click();
    await expect(name(page)).toHaveText('button.btn');
    // The page has two alike, so it says that before anything else.
    await expect(label(page)).toContainText('Looks repeated');
    await expect(label(page)).toHaveAttribute('title', why);
  }
});

test('with no marks, what is worked out in a loop looks repeated, and a list with only classes is not sure', async ({
  page,
}) => {
  await open(page, PLAIN);
  await pick(page, '.stock-row', 'li.stock-row');
  await expect(label(page)).toContainText('Looks repeated 2 alike');

  await page.getByRole('button', { name: 'Select parent' }).click();
  await expect(name(page)).toHaveText('ul.stock');
  await expect(label(page)).toContainText('Not sure');
  await expect(label(page)).toHaveAttribute('title', /classes alone.*visual-canvas\/vite/);
});

test('the label follows the code while its element stays selected', async ({ page }) => {
  const second = 'fixtures/components-plain/src/ui/Second.tsx';
  await open(page, PLAIN);
  await pick(page, '.notice', 'p.notice');
  await expect(label(page)).toHaveText('Component: Notice Used in 1 file');
  try {
    // Nothing on the page shows this file, so only the code's own change can bring the new count.
    await fs.writeFile(second, "import { Notice } from './Notice.tsx';\n\nexport const Second = () => <Notice />;\n");
    await expect(label(page)).toHaveText('Component: Notice Used in 2 files');
  } finally {
    await fs.rm(second, { force: true });
  }
});

test('the Components view lists them, and a page outlines, goes to and counts one on the board', async ({ page }) => {
  await open(page);
  await page.getByRole('tab', { name: 'Components' }).click();
  await page.getByRole('searchbox', { name: 'Search components' }).fill('butt');
  await page.getByRole('button', { name: /^Button/ }).click();

  const there = page.getByRole('region', { name: 'On the board' });
  await expect(there.getByRole('status')).toHaveText('1 on 1 screen');
  const outlines = screen(page, 0).locator('[data-instances]');
  await expect(outlines).toHaveCount(0);
  await there.getByRole('button', { name: 'Outline them' }).click();
  await expect(outlines).toHaveAttribute('data-instances', '1');

  await there.getByRole('button', { name: 'Go to one' }).click();
  await expect(name(page)).toHaveText('button.btn');
  await expect(label(page)).toContainText('Component: Button');
});

test('a selected card says what its slot holds, and Change begins a sentence about it', async ({ page }) => {
  await open(page);
  await pick(page, '.btn', 'button.btn');
  await page.getByRole('button', { name: 'Select parent' }).click();
  await expect(label(page)).toContainText('Component: Card');

  const slots = page.getByRole('list', { name: 'Slots' });
  await expect(slots).toContainText('children');
  await expect(slots).toContainText('text, Button');
  await slots.getByRole('button', { name: 'Change the children slot' }).click();
  await expect(page.getByRole('textbox', { name: /Ask|Claude/ })).toHaveValue(
    'In the “children” slot of Card, change ',
  );
});

test('a panel at its narrowest still shows every tab and the close button, with 99+ threads', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('canvas:panel-sizes', JSON.stringify({ panel: 200 })));
  await open(page);
  const bar = page.locator('.panel-tabs');
  await expect(bar.getByRole('tab', { name: 'Components' })).toBeVisible();
  // The count as it reads with a hundred threads open, without making them.
  await bar.locator('[data-tab="comments"]').evaluate((tab) => {
    tab.insertAdjacentHTML('beforeend', '<span class="count">99+</span>');
  });
  const room = await bar.evaluate((el) => {
    const right = el.getBoundingClientRect().right;
    return Math.min(...[...el.querySelectorAll('button')].map((b) => right - b.getBoundingClientRect().right));
  });
  expect(room).toBeGreaterThanOrEqual(0);
});

// A change to a component: everywhere, or to this one place (the switch under the component's name). Each flow adds a
// second button to the page and plays Claude's part in the fixture's files, which it puts back.

const HOME = 'fixtures/components/src/pages/Home.tsx';
const BUTTON = 'fixtures/components/src/ui/Button.tsx';

async function withTwoButtons(run: (files: { button: string }) => Promise<void>) {
  const [home, button] = await Promise.all([fs.readFile(HOME, 'utf8'), fs.readFile(BUTTON, 'utf8')]);
  try {
    await fs.writeFile(
      HOME,
      home.replace('<Button>Save</Button>', '<Button>Save</Button>\n        <Button>Cancel</Button>'),
    );
    await run({ button });
  } finally {
    await Promise.all([fs.writeFile(HOME, home), fs.writeFile(BUTTON, button)]);
  }
}

const radius = (page: Page) => page.locator('.field[title="border-radius"] input');
const radii = (page: Page) =>
  screen(page, 0)
    .locator('.btn')
    .evaluateAll((all) => all.map((b) => getComputedStyle(b).borderTopLeftRadius));
const way = (page: Page, named: RegExp) => page.getByRole('radio', { name: named });

async function changeRadius(page: Page, value: string) {
  await radius(page).fill(value);
  await radius(page).press('Enter');
}

/** Claude's part: take the pending edit, write the button's radius into the component, and report it applied. */
async function applyInButton(page: Page, button: string, value: number, style = `{ borderRadius: ${value} }`) {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${AT}/__canvas/mcp`)));
  const got = await client.callTool({ name: 'get_pending_edits', arguments: {} });
  const [held] = await page.request.get(`${AT}/__canvas/api/edits`).then((r) => r.json());
  await fs.writeFile(BUTTON, button.replace('className="btn"', `className="btn" style={${style}}`));
  await client.callTool({ name: 'mark_applied', arguments: { id: held.id, note: 'src/ui/Button.tsx:5' } });
  await client.close();
  return JSON.stringify(got);
}

test('a change to every button shows on every one before it is sent, and verifies', async ({ page }) => {
  await withTwoButtons(async ({ button }) => {
    await open(page);
    await pick(page, '.btn', 'button.btn');
    await expect(way(page, /^Every Button/)).toBeChecked();
    await expect(way(page, /^Every Button/)).toContainText('2 on the board, 1 file');

    await changeRadius(page, '12px');
    await expect.poll(() => radii(page)).toEqual(['12px', '12px']);
    await expect(page.locator('.edit-route')).toHaveText('Changes every Button');

    // Only this one: the other goes back, and the row says so.
    await way(page, /^Only this one/).click();
    await expect.poll(() => radii(page)).not.toEqual(['12px', '12px']);
    await expect.poll(async () => (await radii(page))[0]).toBe('12px');
    await expect(page.locator('.edit-route')).toHaveText('Changes only this one');
    await way(page, /^Every Button/).click();
    await expect.poll(() => radii(page)).toEqual(['12px', '12px']);

    await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
    await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
    const told = await applyInButton(page, button, 12);
    expect(told).toContain('componentReach');
    await expect(page.locator('.edit-state')).toContainText('Verified', { timeout: 20_000 });
    await expect.poll(() => radii(page)).toEqual(['12px', '12px']);
  });
});

test('a change to only this one fails where it was written for every one', async ({ page }) => {
  await withTwoButtons(async ({ button }) => {
    await open(page);
    await pick(page, '.btn', 'button.btn');
    await way(page, /^Only this one/).click();
    await changeRadius(page, '12px');
    await expect.poll(async () => (await radii(page))[0]).toBe('12px');
    await expect.poll(async () => (await radii(page))[1]).not.toBe('12px');

    await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
    await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
    await applyInButton(page, button, 12);
    await expect(page.locator('.edit-state')).toContainText('It changed more than this one', { timeout: 20_000 });
  });
});

test('after a change to every button, one that looks different is said, and fails nothing', async ({ page }) => {
  await withTwoButtons(async ({ button }) => {
    await open(page);
    await pick(page, '.btn', 'button.btn');
    await expect(way(page, /^Every Button/)).toBeChecked();
    await changeRadius(page, '12px');
    await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
    await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
    // As a variant would: the second keeps its own.
    await applyInButton(page, button, 12, "children === 'Cancel' ? undefined : { borderRadius: 12 }");
    await expect(page.locator('.edit-state')).toContainText('Verified', { timeout: 20_000 });
    await expect(page.locator('.edit-state')).toContainText('1 of 1 look different, perhaps a variant');
  });
});
