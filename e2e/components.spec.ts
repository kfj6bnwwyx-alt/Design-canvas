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

/** Open a component's page from the list. */
async function openPage(page: Page, component: string) {
  await page.getByRole('tab', { name: 'Components' }).click();
  await page.getByRole('searchbox', { name: 'Search components' }).fill(component);
  await page.getByRole('button', { name: new RegExp(`^${component} ?Used in`) }).click();
  return page.getByRole('region', { name: 'On the board' });
}

test('the outlines go as the Components view is left, by a tab, a pick on a page or closing the panel', async ({
  page,
}) => {
  await open(page);
  const there = await openPage(page, 'OrderRow');
  const outlines = screen(page, 0).locator('[data-instances]');
  const outline = there.getByRole('button', { name: 'Outline them' });
  const leave = [
    () => page.getByRole('tab', { name: 'Controls' }).click(),
    () => screen(page, 0).locator('.note').click(),
    () => page.getByRole('button', { name: 'Hide panel' }).click(),
  ];
  for (const go of leave) {
    await expect(there.getByRole('status')).toHaveText('3 on 1 screen');
    await outline.click();
    await expect(outlines).toHaveAttribute('data-instances', '3');
    await go();
    await expect(outlines).toHaveCount(0);
    if (go === leave[2]) break;
    await page.getByRole('tab', { name: 'Components' }).click();
    await expect(outline).toHaveAttribute('aria-pressed', 'false');
  }
});

test('a component that is another one outermost can’t be counted, and isn’t said to be nowhere', async ({ page }) => {
  await open(page);
  const there = await openPage(page, 'NameField');
  await expect(there.getByRole('status')).toHaveText('The canvas can’t count these here');
  await expect(there.getByRole('button', { name: 'Go to one' })).toBeDisabled();
  await page.getByRole('button', { name: 'Back to the components' }).click();
  await page.getByRole('searchbox', { name: 'Search components' }).fill('');
  const field = await openPage(page, 'Field');
  await expect(field.getByRole('status')).toHaveText('1 on 1 screen');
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

// A change to a component: everywhere, or to the one place it's used (the switch under the component's name). Each flow
// puts more buttons on the pages and plays Claude's part in the fixture's files, which it puts back.

const HOME = 'fixtures/components/src/pages/Home.tsx';
const APP = 'fixtures/components/src/App.tsx';
const BUTTON = 'fixtures/components/src/ui/Button.tsx';

type Files = Partial<Record<typeof HOME | typeof APP | typeof BUTTON, (was: string) => string>>;

/** A second button beside the first, inside the same card. */
const inCard = (home: string) =>
  home.replace('<Button>Save</Button>', '<Button>Save</Button>\n        <Button>Cancel</Button>');
/** One of the page's own, outside the card: certainly another use. */
const onPage = (home: string) => home.replace('<NameField />', '<Button>Cancel</Button>\n      <NameField />');
/** One in a layout both pages share: one use, drawn on each. */
const inLayout = (app: string) =>
  app
    .replace("import { createRouter } from './router.tsx';", "$&\nimport { Button } from './ui/Button.tsx';")
    .replace(
      'return <Page />;',
      'return (\n    <div className="shell">\n      <Button>Help</Button>\n      <Page />\n    </div>\n  );',
    );
const styled = (style: string) => (button: string) =>
  button.replace('type="button"', `type="button"\n      style={${style}}`);

const write = (files: Files) =>
  Promise.all(
    Object.entries(files).map(async ([file, change]) => {
      const was = await fs.readFile(file, 'utf8');
      const now = change(was);
      // The fixture has moved on from what a flow looks for in it.
      if (now === was) throw new Error(`Nothing to change in ${file}`);
      await fs.writeFile(file, now);
    }),
  );

async function withFiles(files: Files, run: () => Promise<void>) {
  const all = [HOME, APP, BUTTON];
  const were = await Promise.all(all.map((file) => fs.readFile(file, 'utf8')));
  try {
    await write(files);
    await run();
  } finally {
    await Promise.all(all.map((file, i) => fs.writeFile(file, were[i])));
  }
}

const radius = (page: Page) => page.locator('.field[title="border-radius"] input');
const radii = (page: Page, at = 0) =>
  screen(page, at)
    .locator('.btn')
    .evaluateAll((all) => all.map((b) => getComputedStyle(b).borderTopLeftRadius));
const way = (page: Page, named: RegExp) => page.getByRole('radio', { name: named });
const state = (page: Page) => page.locator('.edit-state');
const row = (page: Page) => page.locator('.edit-route');

async function changeRadius(page: Page, value: string) {
  await radius(page).fill(value);
  await radius(page).press('Enter');
}

async function send(page: Page) {
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(state(page)).toHaveText('Waiting for Claude');
}

/** Claude's part: take the pending edit, write it, and report it applied. */
async function apply(page: Page, files: Files) {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${AT}/__canvas/mcp`)));
  const got = await client.callTool({ name: 'get_pending_edits', arguments: {} });
  const [held] = await page.request.get(`${AT}/__canvas/api/edits`).then((r) => r.json());
  await write(files);
  await client.callTool({ name: 'mark_applied', arguments: { id: held.id, note: 'done' } });
  await client.close();
  return JSON.stringify(got);
}

/** Both pages on the board. */
async function openBoth(page: Page) {
  const frame = (id: string, path: string, x: number) => ({ id, path, device: 'Tablet', x, y: 0 });
  const frames = [frame('f_home', '/', 0), frame('f_orders', '/orders', 900)];
  const saved = await page.request.post(`${AT}/__canvas/api/board/saved`, {
    data: { version: 2, frames, notes: [], connectors: [], force: true },
  });
  expect(saved.ok()).toBe(true);
  await open(page);
  await inspectorStarted(page, 1);
  await screenSettled(page, 1);
}

test('a change to every button shows on every one before it is sent, and verifies', async ({ page }) => {
  await withFiles({ [HOME]: inCard }, async () => {
    await open(page);
    await pick(page, '.btn', 'button.btn');
    await expect(way(page, /^Every Button/)).toBeChecked();
    await expect(way(page, /^Every Button/)).toContainText('2 found on the board, 1 file');

    await changeRadius(page, '12px');
    await expect.poll(() => radii(page)).toEqual(['12px', '12px']);
    await expect(row(page)).toHaveText('Changes every Button');

    // Only this one: the other goes back, and the row says so.
    await way(page, /^Only this one/).click();
    await expect.poll(() => radii(page)).not.toEqual(['12px', '12px']);
    await expect.poll(async () => (await radii(page))[0]).toBe('12px');
    await expect(row(page)).toHaveText('Changes only where this one is used');
    await way(page, /^Every Button/).click();
    await expect.poll(() => radii(page)).toEqual(['12px', '12px']);

    await send(page);
    expect(await apply(page, { [BUTTON]: styled('{ borderRadius: 12 }') })).toContain('componentReach');
    await expect(state(page)).toContainText('Verified', { timeout: 20_000 });
    await expect.poll(() => radii(page)).toEqual(['12px', '12px']);
    await expect(state(page)).not.toContainText('compared');
  });
});

test('a change to only this one fails where it was written for another use too', async ({ page }) => {
  await withFiles({ [HOME]: onPage }, async () => {
    await open(page);
    await pick(page, '.btn', 'button.btn');
    await way(page, /^Only this one/).click();
    await changeRadius(page, '12px');
    await expect.poll(async () => (await radii(page))[0]).toBe('12px');
    await expect.poll(async () => (await radii(page))[1]).not.toBe('12px');

    await send(page);
    await apply(page, { [BUTTON]: styled('{ borderRadius: 12 }') });
    await expect(state(page)).toContainText('It changed more than this one', { timeout: 20_000 });
  });
});

test('a change to only this one, in a layout two pages share, verifies with both changed', async ({ page }) => {
  await withFiles({ [APP]: inLayout }, async () => {
    await openBoth(page);
    await screen(page, 0).getByRole('button', { name: 'Help' }).click();
    await expect(name(page)).toHaveText('button.btn');
    await way(page, /^Only this one/).click();
    await changeRadius(page, '12px');
    await expect.poll(async () => (await radii(page))[0]).toBe('12px');

    await send(page);
    // As the guide says: a prop of the component's, given where this one is used.
    await apply(page, {
      [BUTTON]: (was) =>
        styled('{ borderRadius: round ? 12 : undefined }')(was)
          .replace('{ children }: { children', '{ children, round }: { children')
          .replace('ReactNode })', 'ReactNode; round?: boolean })'),
      [APP]: (was) => was.replace('<Button>Help', '<Button round>Help'),
    });
    await expect(state(page)).toContainText('Verified', { timeout: 20_000 });
    await expect(state(page)).toContainText('1 other changed too, perhaps the same use');
    await expect.poll(() => radii(page, 1)).toEqual(['12px']);
    await expect.poll(async () => (await radii(page))[1]).not.toBe('12px');
  });
});

test('after a change to every button, one of another kind that looks different is said, and fails nothing', async ({
  page,
}) => {
  const quiet = (was: string) =>
    was.replace('className="btn"', "className={children === 'Cancel' ? 'btn btn-quiet' : 'btn'}");
  await withFiles({ [HOME]: inCard, [BUTTON]: quiet }, async () => {
    await open(page);
    await pick(page, '.btn', 'button.btn');
    await expect(way(page, /^Every Button/)).toBeChecked();
    await changeRadius(page, '12px');
    await send(page);
    await apply(page, { [BUTTON]: styled("children === 'Cancel' ? undefined : { borderRadius: 12 }") });
    await expect(state(page)).toContainText('Verified', { timeout: 20_000 });
    await expect(state(page)).toContainText('1 of 1 others looks different, perhaps a variant');
  });
});

test('a change to every button that none of the others took is said to be so', async ({ page }) => {
  await withFiles({ [HOME]: inCard }, async () => {
    await open(page);
    await pick(page, '.btn', 'button.btn');
    await expect(way(page, /^Every Button/)).toBeChecked();
    await changeRadius(page, '12px');
    await send(page);
    await apply(page, { [BUTTON]: styled("children === 'Save' ? { borderRadius: 12 } : undefined") });
    await expect(state(page)).toContainText('Verified', { timeout: 20_000 });
    await expect(state(page)).toContainText(
      'The 1 other didn’t change. It may have been written where this one is used.',
    );
  });
});

test('the switch gives a sent edit made before the component was known its reach', async ({ page }) => {
  let known = () => {};
  const hold = new Promise<void>((resolve) => {
    known = resolve;
  });
  await page.route('**/__canvas/api/components/owner', async (route) => {
    await hold;
    await route.continue();
  });
  await withFiles({ [HOME]: inCard }, async () => {
    await open(page);
    await pick(page, '.btn', 'button.btn');
    await changeRadius(page, '12px');
    await send(page);
    await expect(row(page)).toHaveCount(0);

    known();
    await way(page, /^Only this one/).click();
    await expect(way(page, /^Only this one/)).toBeChecked();
    await expect(state(page)).toContainText('Changed since sent');
    await expect(row(page)).toHaveText('Changes only where this one is used');
    await way(page, /^Every Button/).click();
    await expect.poll(() => radii(page)).toEqual(['12px', '12px']);
  });
});

test('on another button whose change is the same one, the switch and Reset act on that', async ({ page }) => {
  await withFiles({ [HOME]: inCard }, async () => {
    await open(page);
    await pick(page, '.btn', 'button.btn');
    await expect(way(page, /^Every Button/)).toBeChecked();
    await changeRadius(page, '12px');
    await expect.poll(() => radii(page)).toEqual(['12px', '12px']);

    await screen(page, 0).getByRole('button', { name: 'Cancel' }).click();
    const said = page.getByText(/^This change is on every Button\. It was made on /);
    await expect(said).toContainText('Save');
    await way(page, /^Only this one/).click();
    await expect.poll(async () => (await radii(page))[1]).not.toBe('12px');
    expect((await radii(page))[0]).toBe('12px');
    // This one has no change of its own now, and stays as chosen for its next.
    await expect(way(page, /^Only this one/)).toBeChecked();
    await expect(said).toHaveCount(0);
  });
});
