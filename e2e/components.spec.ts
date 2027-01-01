import fs from 'node:fs/promises';
import type { NamedThing } from '../src/shared/names.ts';
import { inspectorStarted, screen, screenSettled, takeBackEdits } from './helpers.ts';
import { expect, type Page, test } from './test.ts';

// Under the selected element's name, Controls says whether it is a component, a one-off or something repeated
// (fixtures/components, whose dev build marks each element with where it is written, and fixtures/components-plain,
// whose doesn't, so that only an element's classes and words can say).

const AT = 'http://localhost:4730';
const PLAIN = 'http://localhost:4740';

test.afterEach(async ({ request }) => {
  for (const at of [AT, PLAIN]) await request.delete(`${at}/__canvas/api/board/saved`);
  // Sent edits and the ones kept in the project outlast a flow, and would be on the next one's element.
  await takeBackEdits(request, AT);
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

test('a component that is another one outermost is counted, outlined and gone to where the page’s build tells of it', async ({
  page,
}) => {
  await open(page);
  const there = await openPage(page, 'NameField');
  await expect(there.getByRole('status')).toHaveText('1 on 1 screen');
  await there.getByRole('button', { name: 'Outline them' }).click();
  await expect(screen(page, 0).locator('[data-instances]')).toHaveAttribute('data-instances', '1');
  await there.getByRole('button', { name: 'Go to one' }).click();
  await expect(name(page)).toHaveText('label.field-row');
  // What is selected is the other one's element, and is said to be.
  await expect(label(page)).toContainText('Component: Field');
});

test('with no marks and nothing in the page that tells, a component can’t be counted', async ({ page }) => {
  await open(page, PLAIN);
  const there = await openPage(page, 'Notice');
  await expect(there.getByRole('status')).toHaveText('The canvas can’t count these here');
  await expect(there.getByRole('button', { name: 'Go to one' })).toBeDisabled();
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

test('a slot’s sentence goes after half a message, which is kept', async ({ page }) => {
  await open(page);
  await pick(page, '.btn', 'button.btn');
  await page.getByRole('button', { name: 'Select parent' }).click();
  await expect(label(page)).toContainText('Component: Card');

  await page.getByRole('button', { name: 'Ask Claude about this' }).click();
  const box = page.getByRole('textbox', { name: 'Ask Claude' });
  await box.fill('Make the title bigger');
  const change = page.getByRole('list', { name: 'Slots' }).getByRole('button', { name: 'Change the children slot' });
  await change.click();

  const joined = 'Make the title bigger\n\nIn the “children” slot of Card, change ';
  await expect(box).toHaveValue(joined);
  await expect(box).toBeFocused();
  expect(await box.evaluate((el: HTMLTextAreaElement) => el.selectionStart)).toBe(joined.length);
  // What's typed next is the box's to undo, as ever.
  await page.keyboard.type('x');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(box).toHaveValue(joined);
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
const ORDERS = 'fixtures/components/src/pages/Orders.tsx';
const APP = 'fixtures/components/src/App.tsx';
const BUTTON = 'fixtures/components/src/ui/Button.tsx';

type Files = Partial<Record<typeof HOME | typeof ORDERS | typeof APP | typeof BUTTON, (was: string) => string>>;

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

async function withFiles(files: Files, run: () => Promise<void>, made?: string) {
  const all = [HOME, ORDERS, APP, BUTTON];
  const were = await Promise.all(all.map((file) => fs.readFile(file, 'utf8')));
  try {
    await write(files);
    await run();
  } finally {
    await Promise.all(all.map((file, i) => fs.writeFile(file, were[i])));
    if (made) await fs.rm(`fixtures/components/src/ui/${made}.tsx`, { force: true });
  }
}

const radius = (page: Page) => page.locator('.field[title="border-radius"] input');
const radii = (page: Page, at = 0) =>
  screen(page, at)
    .locator('.btn')
    .evaluateAll((all) => all.map((b) => getComputedStyle(b).borderTopLeftRadius));
/** A wrapper round a route's page, written where the routes are. */
const aroundHome = (app: string) =>
  app.replace('element: <Home />', 'element: <Shell><Home /></Shell>') +
  '\nexport function Shell({ children }: { children: React.ReactNode }) {\n  return (\n    <div className="shell">\n      <p className="shell-note">Around every page here</p>\n      {children}\n    </div>\n  );\n}\n';

test('what is written in a wrapper round a route is said to be the layout', async ({ page }) => {
  await withFiles({ [APP]: aroundHome }, async () => {
    await open(page);
    await pick(page, '.shell-note', 'p.shell-note');
    await expect(label(page)).toContainText('Layout');
    await expect(label(page)).toHaveAttribute('title', /goes around pages/);
    await expect(page.getByRole('button', { name: /^Make a component/ })).toHaveCount(0);
  });
});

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

test('a change to every button that none of the others took fails, saying so', async ({ page }) => {
  await withFiles({ [HOME]: inCard }, async () => {
    await open(page);
    await pick(page, '.btn', 'button.btn');
    await expect(way(page, /^Every Button/)).toBeChecked();
    await changeRadius(page, '12px');
    await send(page);
    await apply(page, { [BUTTON]: styled("children === 'Save' ? { borderRadius: 12 } : undefined") });
    await expect(state(page)).toContainText('Failed', { timeout: 20_000 });
    await expect(state(page)).toContainText(
      'The 1 other didn’t change. It may have been written where this one is used.',
    );
    // As any failed edit, it can be sent again.
    await expect(page.getByRole('button', { name: /^Send( 1 edit to Claude)?$/ }).first()).toBeEnabled();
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

/** One that draws a list side by side, with nothing round it. */
const facts = (button: string) =>
  `import { Fragment } from 'react';\n${button}
export function Facts({ of }: { of: string[] }) {
  return of.map((fact) => (
    <Fragment key={fact}>
      <dt className="fact">{fact}</dt>
      <dd>Yes</dd>
    </Fragment>
  ));
}
`;
const factsIn =
  (...lists: string[]) =>
  (home: string) =>
    home
      .replace('import { Button }', 'import { Button, Facts }')
      .replace(
        '<NameField />',
        `<dl>\n        ${lists.map((l) => `<Facts of={${l}} />`).join('\n        ')}\n      </dl>\n      <NameField />`,
      );

test('one with parts side by side, drawn in a loop, is counted by its uses, and so after its code changes', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (m) => void (m.type() === 'error' && errors.push(m.text())));
  await withFiles({ [BUTTON]: facts, [HOME]: factsIn("['a', 'b', 'c']", "['d']") }, async () => {
    await open(page);
    const there = await openPage(page, 'Facts');
    await expect(there.getByRole('status')).toHaveText('2 on 1 screen');
    await there.getByRole('button', { name: 'Outline them' }).click();
    const outlines = screen(page, 0).locator('[data-instances]');
    await expect(outlines).toHaveAttribute('data-instances', '2');
    await shot(page, 'facts-outlined');
    // The page takes the change without being loaded again, so some of what it shows was drawn by the code before it.
    await write({ [BUTTON]: (button) => button.replace('<dd>Yes</dd>', '<dd>Of course</dd>') });
    await expect(screen(page, 0).getByText('Of course')).toHaveCount(4);
    await write({ [HOME]: (home) => home.replace("<Facts of={['d']} />", "$&\n        <Facts of={['e']} />") });
    await expect(there.getByRole('status')).toHaveText('3 on 1 screen');
  });
  expect(errors).toEqual([]);
});

// Making a component of what a page wrote out three times. The fake Claude writes it into the fixture's files, which
// each flow puts back.

const offer = (title: string, price: string) =>
  `<div className="offer">\n        <h3 className="offer-title">${title}</h3>\n        <p className="offer-price">${price}</p>\n      </div>`;
const threeOffers = (home: string) =>
  home.replace(
    '<NameField />',
    `${[offer('Lamp', '£20'), offer('Desk', '£90'), offer('Chair', '£45')].join('\n      ')}\n      <NameField />`,
  );
const oneOffer = (orders: string) => orders.replace('<h1>Orders</h1>', `<h1>Orders</h1>\n      ${offer('Rug', '£15')}`);
const makeForm = (page: Page) => page.getByRole('dialog', { name: 'Make a component' });
const places = (page: Page) => makeForm(page).getByRole('group', { name: 'Replace' });
const notice = (page: Page) => page.locator('.moved');
/** Pictures of the flow, taken only where a folder for them is given. */
const shot = async (page: Page, name: string) => {
  const to = process.env.CANVAS_SHOTS;
  if (to) await page.screenshot({ path: `${to}/${name}.png` });
};
const outlined = (page: Page) =>
  screen(page, 0)
    .locator('[data-similar]')
    .first()
    .getAttribute('data-similar', { timeout: 1000 })
    .catch(() => null);

const TWO_PAGES = [
  { id: 'f_home', path: '/', device: 'Laptop', x: 0, y: 0 },
  { id: 'f_orders', path: '/orders', device: 'Laptop', x: 1600, y: 0 },
];

async function openForm(page: Page, words = 'Lamp') {
  await screen(page, 0)
    .locator('.offer', { hasText: words })
    .click({ position: { x: 4, y: 4 } });
  await expect(name(page)).toHaveText('div.offer');
  await page.getByRole('button', { name: 'Make a component…' }).click();
  await expect(makeForm(page)).toBeVisible();
}

async function makeOne(page: Page, called: string) {
  await openForm(page);
  const form = makeForm(page);
  await expect(places(page).getByRole('checkbox', { name: /Chair/ })).toBeChecked();
  await expect(form.getByRole('textbox', { name: /^Prop for Lamp/ })).toHaveValue('offerTitle');
  await form.getByRole('textbox', { name: 'Name' }).fill(called);
  await expect(form.getByRole('button', { name: 'Make component' })).toBeEnabled();
  await shot(page, `form-${called}`);
  await form.getByRole('button', { name: 'Make component' }).click();
  await expect(form).toBeHidden();
}

test('three written out alike are made a component, and the canvas sees that nothing moved', async ({ page }) => {
  await withFiles(
    { [HOME]: threeOffers },
    async () => {
      await open(page);
      await makeOne(page, 'OrderCard');
      await expect(notice(page)).toContainText('Nothing moved', { timeout: 30_000 });
      await shot(page, 'moved-nothing');
      await pick(page, '.offer', 'div.offer');
      await expect(label(page)).toContainText('Component: OrderCard');
    },
    'OrderCard',
  );
});

test('a prop’s name can be put right, and one that can’t be used holds the button until it is', async ({ page }) => {
  await withFiles(
    { [HOME]: threeOffers },
    async () => {
      await open(page);
      await openForm(page);
      const form = makeForm(page);
      await expect(places(page).getByRole('checkbox', { name: /Chair/ })).toBeChecked();
      await form.getByRole('textbox', { name: 'Name' }).fill('OrderCard');
      const prop = form.getByRole('textbox', { name: /^Prop for Lamp/ });
      const make = form.getByRole('button', { name: 'Make component' });
      await prop.fill('class');
      await expect(prop).toHaveAccessibleDescription('class is a word of JavaScript’s own.');
      await expect(make).toBeDisabled();
      await shot(page, 'form-prop-name');
      await prop.fill('heading');
      // Another match is left out, so what varies is worked out again.
      await places(page).getByRole('checkbox', { name: /Desk/ }).uncheck();
      await expect(form.getByRole('textbox', { name: 'Prop for Lamp, Chair' })).toHaveValue('heading');
      const asked = page.waitForRequest((r) => r.method() === 'POST' && !!r.postDataJSON()?.make);
      await make.click();
      const { make: sent } = (await asked).postDataJSON();
      expect(sent.varies).toContainEqual(expect.objectContaining({ name: 'heading', chosen: true, on: true }));
      await expect(notice(page)).toBeVisible({ timeout: 30_000 });
    },
    'OrderCard',
  );
});

test('one made across two pages is put in both, and both are looked at', async ({ page, request }) => {
  await withFiles(
    { [HOME]: threeOffers, [ORDERS]: oneOffer },
    async () => {
      await request.post(`${AT}/__canvas/api/board/saved`, { data: { version: 2, frames: TWO_PAGES } });
      await open(page);
      await openForm(page);
      const rug = places(page).getByRole('checkbox', { name: /Rug/ });
      await expect(rug).toBeChecked();
      await expect(places(page).getByRole('checkbox')).toHaveCount(4);
      await makeForm(page).getByRole('textbox', { name: 'Name' }).fill('OrderCard');
      await shot(page, 'form-two-pages');
      await makeForm(page).getByRole('button', { name: 'Make component' }).click();
      await expect(notice(page)).toContainText('Nothing moved', { timeout: 30_000 });
      await shot(page, 'moved-two-pages');
      expect(await fs.readFile(ORDERS, 'utf8')).toContain('<OrderCard title="Rug" price="15" />');
    },
    'OrderCard',
  );
});

test('parts that only a tag names are listed apart where one place has more of them', async ({ page }) => {
  const plain = (...words: string[]) => `<div className="offer">${words.map((w) => `<p>${w}</p>`).join('')}</div>`;
  const some = [plain('New', 'Lamp'), plain('Desk'), plain('Chair')].join('\n      ');
  await withFiles(
    { [HOME]: (home) => home.replace('<NameField />', `${some}\n      <NameField />`) },
    async () => {
      await open(page);
      await openForm(page);
      await expect(places(page).getByRole('checkbox', { name: /Chair/ })).toBeChecked();
      const varies = makeForm(page).getByRole('group', { name: 'What varies' });
      for (const values of ['New', 'Lamp', 'Desk, Chair'])
        await expect(varies.getByText(`${values}; not matched up`, { exact: true })).toBeVisible();
      await expect(varies).toContainText('nothing says which is which, so those parts are listed apart');
      await shot(page, 'form-not-matched');
    },
    'OrderCard',
  );
});

test('a form left while its places are being measured asks Claude for nothing', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/claude/ask')) asked.push(r.postData() ?? '');
  });
  await withFiles(
    { [HOME]: threeOffers },
    async () => {
      await open(page);
      await openForm(page);
      const form = makeForm(page);
      await form.getByRole('textbox', { name: 'Name' }).fill('OrderCard');
      const button = form.getByRole('button', { name: 'Make component' });
      await expect(button).toBeEnabled();
      // Pressed and left in one turn of the page, before any screen can have answered.
      await button.evaluate((el: HTMLButtonElement) => {
        el.click();
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      });
      await expect(form).toBeHidden();
      // Another form can be opened and sent: what the first one measured has long been answered by then.
      await makeOne(page, 'OrderCard');
      await expect(notice(page).locator('.moved-name')).toHaveText('OrderCard');
      expect(asked).toHaveLength(1);
    },
    'OrderCard',
  );
});

test('a place that looks different once the component is in it is listed, and outlined when it is picked', async ({
  page,
}) => {
  await withFiles(
    { [HOME]: threeOffers },
    async () => {
      await open(page);
      await makeOne(page, 'BigCard');
      await expect(notice(page)).toContainText('1 looks different', { timeout: 30_000 });
      await expect(notice(page)).not.toContainText('Nothing moved');
      const place = notice(page).getByRole('button', { name: /Chair/ });
      await expect(place).toContainText('padding-bottom 40px, was 12px');
      await place.click();
      await expect(name(page)).toHaveText('div.offer');
      // The one picked is the one that changed: no other has this much room.
      await expect(page.locator('.field[title^="padding-bottom"] input')).toHaveValue('40');
      await shot(page, 'moved-differs');
    },
    'BigCard',
  );
});

test('a run stopped halfway is looked at too', async ({ page }) => {
  await withFiles(
    { [HOME]: threeOffers },
    async () => {
      await open(page);
      await makeOne(page, 'HalfCard');
      await expect(page.getByText('I made HalfCard.')).toBeVisible();
      await page.getByRole('button', { name: /^Stop/ }).first().click();
      await expect(notice(page)).toContainText('Nothing moved', { timeout: 30_000 });
      await expect(notice(page)).toContainText('stopped before it finished');
      await shot(page, 'moved-stopped');
    },
    'HalfCard',
  );
});

test('a match left out in the form goes off the board, and one taken off the board is left out in the form', async ({
  page,
}) => {
  await withFiles({ [HOME]: threeOffers }, async () => {
    await open(page);
    await openForm(page);
    const form = makeForm(page);
    await expect.poll(() => outlined(page)).toBe('2');
    await places(page).getByRole('checkbox', { name: /Desk/ }).uncheck();
    await expect.poll(() => outlined(page)).toBe('1');
    await expect(form.getByText('Used in 2 places. A component helps most from three.')).toBeVisible();

    await form.getByRole('textbox', { name: 'Name' }).fill('bUTTON');
    await expect(form.getByText('Start with a capital letter.')).toBeVisible();
    await form.getByRole('textbox', { name: 'Name' }).fill('BUTTON');
    await expect(form.getByText('The project already has Button.')).toBeVisible();
    await shot(page, 'form-refused');
    await expect(form.getByRole('button', { name: 'Make component' })).toBeDisabled();

    // Left with Esc, all is as it was: the element still selected, and nothing outlined.
    await form.getByRole('textbox', { name: 'Name' }).press('Escape');
    await expect(form).toBeHidden();
    await expect(name(page)).toHaveText('div.offer');
    await expect(page.getByRole('button', { name: 'Make a component…' })).toBeFocused();
    await expect.poll(() => outlined(page)).not.toBe('1');
  });
});

test('one that is a component already is offered in its place', async ({ page }) => {
  const byHand = (home: string) =>
    home.replace(
      '<NameField />',
      '<section className="card">\n        <p className="note">By hand</p>\n        <button type="button" className="btn">Buy</button>\n      </section>\n      <NameField />',
    );
  await withFiles({ [HOME]: byHand }, async () => {
    await open(page);
    await screen(page, 0)
      .locator('section.card', { hasText: 'By hand' })
      .click({ position: { x: 4, y: 4 } });
    await expect(name(page)).toHaveText('section.card');
    await page.getByRole('button', { name: 'Make a component…' }).click();
    await expect(makeForm(page)).toContainText('This looks like Card. Use it instead?');
    await shot(page, 'form-instead');
    await makeForm(page).getByRole('button', { name: 'Use Card' }).click();
    // Its place is looked at as a new one's are. This Claude changes nothing.
    await expect(notice(page)).toContainText('The code hasn’t changed since you asked', { timeout: 30_000 });
    await expect(
      page.getByText(/You said: The selected element looks like the project’s component Card/),
    ).toBeVisible();
  });
});

// A component sheet (SPEC.md): Claude, played by fixtures/fake-claude.mjs, writes the page the canvas gives it with an
// entry for each example, and the canvas shows it as a screen.

const SHEET = 'fixtures/components/.canvas-sheet';
const SCRIPT = `${SHEET}/sheet.tsx`;

/** A button with three tones and two states, which throws for one of them where that is asked for. */
const toned =
  (throws = '') =>
  () =>
    `import type { ReactNode } from 'react';

export function Button({ children, tone, disabled, busy }: {
  children: ReactNode;
  tone?: 'plain' | 'calm' | 'loud';
  disabled?: boolean;
  busy?: boolean;
}) {
  ${throws}
  return (
    <button type="button" className="btn" data-tone={tone} disabled={disabled} aria-busy={busy}>
      {children}
    </button>
  );
}
`;

async function withSheet(button: Files, run: () => Promise<void>) {
  const clear = () => fs.rm(SHEET, { recursive: true, force: true });
  await clear();
  try {
    await withFiles(button, run);
  } finally {
    await clear();
  }
}

const sheetOf = (page: Page) => page.getByRole('region', { name: 'Sheet' });
const showSheet = (page: Page) => sheetOf(page).getByRole('button', { name: 'Show on a sheet' });
const screens = (page: Page) => page.locator('.device');

test('a component’s sheet is made by Claude, shows its nine cells, and is changed and commented on as any page', async ({
  page,
}) => {
  await withSheet({ [BUTTON]: toned() }, async () => {
    await open(page);
    const before = await screens(page).count();
    await openPage(page, 'Button');
    await showSheet(page).click();
    await expect(screens(page)).toHaveCount(before + 1, { timeout: 20_000 });
    await expect(screens(page).last()).toContainText('Button sheet');
    await expect(sheetOf(page).getByRole('status')).toHaveText('9 of 9 show', { timeout: 20_000 });
    await expect(sheetOf(page)).toContainText('in a new folder, .canvas-sheet, which isn’t in .gitignore');
    await shot(page, 'sheet-new-folder');
    const cells = screen(page, before).locator('[data-canvas-cell]');
    await expect(cells).toHaveCount(9);
    await expect(cells.first()).toHaveAttribute('data-canvas-cell', 'Button/plain/default');

    // Claude could look at what it wrote, by the address it was given.
    await expect(page.getByText('I put 9 on the sheet. I looked at it.')).toBeVisible();

    // Asked again, the page is there: its screen is shown, and Claude isn't asked.
    const turns = await page.request.get(`${AT}/__canvas/api/claude`).then((r) => r.json());
    await showSheet(page).click();
    await expect(showSheet(page)).toBeFocused();
    await expect(showSheet(page)).not.toHaveAttribute('aria-disabled');
    const after = await page.request.get(`${AT}/__canvas/api/claude`).then((r) => r.json());
    expect(after.turns).toHaveLength(turns.turns.length);
    await expect(screens(page)).toHaveCount(before + 1);

    // One is picked as any element is, and with Every Button on all nine change.
    await screenSettled(page, before);
    await cells.first().locator('.btn').click();
    await expect(name(page)).toHaveText('button.btn');
    await expect(label(page)).toContainText('Component: Button');
    await expect(way(page, /^Every Button/)).toBeChecked();
    await changeRadius(page, '12px');
    await expect.poll(() => radii(page, before)).toEqual(Array.from({ length: 9 }, () => '12px'));

    await page.getByRole('radio', { name: 'Comment' }).click();
    await cells.nth(3).locator('.btn').click();
    await page.getByRole('textbox', { name: 'Comment' }).fill('Too quiet');
    await page.getByRole('button', { name: 'Post' }).click();
    await expect(page.locator('.comment-pin[data-thread]')).toHaveCount(1);
    const { threads } = await page.request.get(`${AT}/__canvas/api/comments`).then((r) => r.json());
    await page.request.post(`${AT}/__canvas/api/comments/delete`, { data: { id: threads[0].id } });
    expect(threads[0].anchor).toMatchObject({ kind: 'element', page: '/.canvas-sheet/Button.html' });
  });
});

test('a component that throws says why in its cells, and takes no other with it', async ({ page }) => {
  const throws = toned("if (tone === 'loud') throw new Error('No router here');");
  await withSheet({ [BUTTON]: throws }, async () => {
    await open(page);
    const before = await screens(page).count();
    await openPage(page, 'Button');
    await showSheet(page).click();
    await expect(sheetOf(page).getByRole('status')).toHaveText('6 of 9 show', { timeout: 30_000 });
    const failed = sheetOf(page).getByRole('list', { name: 'Doesn’t show' });
    await expect(failed.getByRole('listitem')).toHaveCount(3);
    await expect(failed).toContainText('Button/loud/default');
    await expect(failed).toContainText('No router here');
    await expect(screen(page, before).getByText("Doesn't show here: No router here")).toHaveCount(3);

    // Put right, they show, with no one asked to load the sheet again.
    await fs.writeFile(BUTTON, toned()());
    await expect(sheetOf(page).getByRole('status')).toHaveText('9 of 9 show', { timeout: 20_000 });
    await expect(failed).toHaveCount(0);
  });
});

test('the sheet of them all has one of each, by adding to the page that is there, and leaves the list as it was', async ({
  page,
}) => {
  await withSheet({ [BUTTON]: toned() }, async () => {
    await open(page);
    const before = await screens(page).count();
    await page.getByRole('tab', { name: 'Components' }).click();
    const rows = page.locator('button[data-component]');
    await expect(rows.first()).toBeVisible();
    const listed = await rows.allTextContents();
    await openPage(page, 'Button');
    await showSheet(page).click();
    await expect(sheetOf(page).getByRole('status')).toHaveText('9 of 9 show', { timeout: 20_000 });

    await page.getByRole('button', { name: 'Back to the components' }).click();
    await page.getByRole('searchbox', { name: 'Search components' }).fill('');
    await showSheet(page).click();
    await expect(screens(page)).toHaveCount(before + 2, { timeout: 20_000 });
    await expect(screens(page).last()).toContainText('Component sheet');
    const cells = screen(page, before + 1).locator('[data-canvas-cell]');
    await expect(cells).toHaveCount(listed.length);
    // The page and its script are no component, and no use of one.
    await expect.poll(() => rows.allTextContents()).toEqual(listed);
  });
});

test('a file of the sheet’s name that isn’t the canvas’s is left alone, and the button says so', async ({ page }) => {
  await withSheet({ [BUTTON]: toned() }, async () => {
    await fs.mkdir(SHEET, { recursive: true });
    await fs.writeFile(`${SHEET}/Button.html`, '<p>Mine</p>');
    await open(page);
    await openPage(page, 'Button');
    await expect(showSheet(page)).toBeDisabled();
    await expect(sheetOf(page)).toContainText(
      '.canvas-sheet/Button.html is already in the project and isn’t the canvas’s',
    );
    expect(await fs.readFile(`${SHEET}/Button.html`, 'utf8')).toBe('<p>Mine</p>');
  });
});

/** One that draws over the page, one that takes the focus and writes to storage, and one that draws nothing. */
const unruly = () => `import { type ReactNode, useEffect } from 'react';
import { createPortal } from 'react-dom';

export function Button({ children, tone }: { children: ReactNode; tone?: 'over' | 'grabs' | 'nothing' }) {
  useEffect(() => {
    if (tone === 'grabs') localStorage.setItem('from-the-sheet', 'yes');
  }, [tone]);
  if (tone === 'over') {
    const cover = { position: 'fixed', inset: 0, background: 'rgb(120, 20, 20)' } as const;
    return createPortal(<div className="cover" style={cover}>{children}</div>, document.body);
  }
  if (tone === 'nothing') return <div className="nothing" />;
  return tone === 'grabs' ? <input autoFocus defaultValue="Name" /> : <button type="button" className="btn">{children}</button>;
}
`;

test('what draws over the page stays in its cell, nothing takes the focus or the app’s storage, and the page says so', async ({
  page,
}) => {
  await withSheet({ [BUTTON]: unruly }, async () => {
    await open(page);
    const before = await screens(page).count();
    await openPage(page, 'Button');
    await showSheet(page).click();
    await expect(sheetOf(page).getByRole('status')).toHaveText('2 of 3 show', { timeout: 30_000 });
    await expect(sheetOf(page).getByRole('list', { name: 'Doesn’t show' })).toHaveText(
      'Button/nothing/defaultIt draws nothing as it opens here.',
    );
    const sheet = screen(page, before);
    const cell = (name: string) => sheet.locator(`[data-canvas-cell="Button/${name}/default"]`);
    // Over the whole of its cell, which was given room for it, and of nothing else.
    // Both in one look, since the sheet may still be growing.
    const [over, cover] = await cell('over').evaluate((el) =>
      [el, el.querySelector('.cover') ?? document.body].map((at) => at.getBoundingClientRect().toJSON()),
    );
    expect(over.height).toBeGreaterThanOrEqual(480);
    expect([cover.top, cover.bottom, cover.left]).toEqual([over.top, over.bottom, over.left]);
    await expect(sheet.locator('body > .cover')).toHaveCount(0);

    await expect(sheet.getByText('It took the focus as it opened, and the page took it back.')).toHaveCount(1);
    expect(await cell('grabs').evaluate((el) => el.contains(document.activeElement))).toBe(false);
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('IFRAME');
    const kept = () => localStorage.getItem('from-the-sheet');
    expect(await screen(page, 0).locator('body').evaluate(kept)).toBeNull();
    expect(await cell('grabs').evaluate(kept)).toBe('yes');

    // What Claude says of an example is on its cell.
    const script = await fs.readFile(SCRIPT, 'utf8');
    const said = script.replace(
      /("name":"Button\/grabs\/default".*?)load:/,
      "$1needs: 'a router', unread: true, load:",
    );
    await fs.writeFile(SCRIPT, said);
    await expect(sheet.getByText('Shown inside a router.')).toHaveCount(1);
    await expect(sheet.getByText("Not all of its props could be read, so it's drawn with what is known.")).toHaveCount(
      1,
    );
  });
});

test('a sheet a component’s file is gone from says which, and Claude mends it', async ({ page }) => {
  const chip = 'fixtures/components/src/ui/Chip.tsx';
  const uses = (home: string) =>
    `import { Chip } from '../ui/Chip.tsx';\n${home.replace('<NameField />', '<Chip />\n      <NameField />')}`;
  await withSheet({ [BUTTON]: toned() }, async () => {
    const home = await fs.readFile(HOME, 'utf8');
    try {
      await fs.writeFile(chip, 'export function Chip() {\n  return <b className="chip">New</b>;\n}\n');
      await fs.writeFile(HOME, uses(home));
      await open(page);
      const before = await screens(page).count();
      for (const name of ['Button', 'Chip']) {
        await openPage(page, name);
        await showSheet(page).click();
        await expect(sheetOf(page).getByRole('status')).toHaveText(name === 'Chip' ? '1 of 1 show' : '9 of 9 show', {
          timeout: 20_000,
        });
        await page.getByRole('button', { name: 'Back to the components' }).click();
      }

      await fs.writeFile(HOME, home);
      await fs.rm(chip);
      await openPage(page, 'Button');
      const broken = sheetOf(page).getByText('can’t open: Chip is no longer at src/ui/Chip.tsx');
      await expect(broken).toBeVisible({ timeout: 20_000 });
      await expect(sheetOf(page).getByRole('status')).toHaveCount(0);
      await shot(page, 'sheet-broken');
      await showSheet(page).click();
      await expect(sheetOf(page).getByRole('status')).toHaveText('9 of 9 show', { timeout: 20_000 });
      await expect(broken).toHaveCount(0);
      await expect(screen(page, before).locator('[data-canvas-cell]')).toHaveCount(9);
      expect(await fs.readFile(SCRIPT, 'utf8')).not.toContain('Chip');
    } finally {
      await fs.rm(chip, { force: true });
    }
  });
});

/** One that goes to another page as it opens, by each of the ways there are. */
const leaving = () => `import { type ReactNode, useEffect } from 'react';

export function Button({ children, tone }: { children: ReactNode; tone?: 'stays' | 'pushes' | 'goes' | 'replaces' }) {
  useEffect(() => {
    if (tone === 'pushes') history.pushState(null, '', '/list');
    if (tone === 'goes') location.href = '/list';
    if (tone === 'replaces') location.replace('/list');
  }, [tone]);
  return <button type="button" className="btn">{children}</button>;
}
`;

test('a component that goes to another page as it opens doesn’t take the sheet with it', async ({ page }) => {
  await withSheet({ [BUTTON]: leaving }, async () => {
    await open(page);
    const before = await screens(page).count();
    await openPage(page, 'Button');
    await showSheet(page).click();
    await expect(sheetOf(page).getByRole('status')).toHaveText('4 of 4 show', { timeout: 30_000 });
    const at = await screen(page, before)
      .locator('body')
      .evaluate(() => location.pathname);
    expect(at).toBe('/.canvas-sheet/Button.html');
  });
});

// Options of a component (SPEC.md): Claude draws the sheet's examples three ways, one is picked, and the component is
// changed for everywhere it is used. The canvas then compares the sheet with the option.

const optionsOf = (page: Page) => page.getByRole('region', { name: 'Options' });
const labelled = (page: Page, option: string) => page.locator('.device-label', { hasText: option });
const compared = (page: Page) => page.getByRole('region', { name: 'How Button compares with the option' });
const paddings = (page: Page, at: number) =>
  screen(page, at)
    .locator('.btn')
    .evaluateAll((all) => all.map((b) => getComputedStyle(b).padding));

/** The button's sheet and three options of it beside the app's own screen, which is the first. */
async function explore(page: Page, { wish = 'More room, or less', count = 3, first = async () => {} } = {}) {
  // Three of Claude's runs, and two pages that have to come to rest between them.
  test.setTimeout(90_000);
  await open(page);
  await openPage(page, 'Button');
  await optionsOf(page).getByRole('textbox', { name: 'What should they try?' }).fill(wish);
  await first();
  await optionsOf(page).getByRole('button', { name: 'Explore options' }).click();
  await expect(page.getByRole('button', { name: 'Pick this' })).toHaveCount(count, { timeout: 40_000 });
  await expect(screens(page)).toHaveCount(2 + count);
}

test('one of three options of a component is picked, and the sheet and the app’s own screen come to look like it', async ({
  page,
}) => {
  await withSheet({ [BUTTON]: toned() }, async () => {
    await explore(page);
    // What it would add is told before it's picked, and nothing of the project has changed yet.
    await expect(labelled(page, 'Marked')).toContainText('Adds a prop: icon');
    await expect(labelled(page, 'Roomy')).not.toContainText('Adds');
    expect(await fs.readFile(BUTTON, 'utf8')).toBe(toned()());
    await expect(screen(page, 2).locator('[data-canvas-cell]')).toHaveCount(9);
    await expect.poll(() => paddings(page, 2)).toEqual(Array.from({ length: 9 }, () => '14px 28px'));
    await shot(page, 'options-drawn');

    await labelled(page, 'Roomy').getByRole('button', { name: 'Pick this' }).click();
    // The option stays, to be looked at beside the sheet.
    await expect(screens(page)).toHaveCount(3);
    await expect(page.getByRole('button', { name: 'Pick this' })).toHaveCount(0);
    await expect(compared(page)).toContainText('Looks like the option', { timeout: 40_000 });
    // The option has a hex, and the project's own colour is stronger than any hex on a screen that can show it.
    await expect(compared(page)).toContainText('stronger on a wide-gamut screen');
    await shot(page, 'option-alike');
    expect(await paddings(page, 0)).toEqual(['14px 28px']);
    expect(await paddings(page, 1)).toEqual(Array.from({ length: 9 }, () => '14px 28px'));
    await expect(labelled(page, 'Roomy')).toBeVisible();
    await compared(page).getByRole('button', { name: 'Dismiss' }).click();
    await expect(compared(page)).toHaveCount(0);

    // The change is what was asked last, for everywhere.
    const { turns } = await page.request.get(`${AT}/__canvas/api/claude`).then((r) => r.json());
    expect(turns.slice(-1)[0].prompt).toContain('Change Button to look like the option “Roomy”');
  });
});

test('each part of a component that came out unlike the option is listed, and is a way to it', async ({ page }) => {
  await withSheet({ [BUTTON]: toned() }, async () => {
    let names: NamedThing[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith('/api/names')) names = request.postDataJSON().names;
    });
    await explore(page);
    await labelled(page, 'Compact').getByRole('button', { name: 'Pick this' }).click();
    await expect(compared(page)).toContainText('3 parts differ', { timeout: 40_000 });
    await expect(compared(page).getByRole('listitem')).toHaveCount(3);
    await expect(compared(page)).toContainText(/Button\/loud\/default.*the option 2px/);
    await shot(page, 'option-differs');
    await compared(page)
      .getByRole('button', { name: /Button\/loud\/default/ })
      .click();
    await expect(name(page)).toHaveText(/^div/);
    // It is that example, in the sheet and not in the option, that is picked.
    const picked = async () => {
      const at = names.find((n) => n.kind === 'element');
      if (!at?.selector || at.page !== '/.canvas-sheet/Button.html') return null;
      return screen(page, 1).locator(at.selector).getAttribute('data-canvas-cell');
    };
    await expect.poll(picked).toBe('Button/loud/default');
  });
});

test('options are explored right after the sheet was asked for, with one sheet and nothing left waiting', async ({
  page,
}) => {
  await withSheet({ [BUTTON]: toned() }, async () => {
    // Both at once, as two quick clicks are where the project takes long to read.
    await explore(page, { first: () => showSheet(page).click({ noWaitAfter: true }) });
    await expect(optionsOf(page).getByRole('button', { name: 'Explore options' })).not.toHaveAttribute('aria-disabled');
    await expect(page.locator('.device-label', { hasText: 'Button sheet' })).toHaveCount(1);
  });
});

test('an option in a weight the sheet doesn’t use is drawn in that font, and one whose font isn’t there says so', async ({
  page,
}) => {
  const fonts = 'fixtures/components/src/fonts';
  const css = 'fixtures/components/src/style.css';
  const was = await fs.readFile(css, 'utf8');
  const face = (weight: number, file: string) =>
    `@font-face { font-family: Geo; font-weight: ${weight}; src: url('./fonts/${file}') format('truetype'); }\n`;
  // The heaviest is there for the build and is no font at all.
  const own = `${face(400, 'geo.ttf')}${face(700, 'geo-bold.ttf')}${face(900, 'geo-black.ttf')}.btn { font-family: Geo, monospace; font-weight: 400; }\n`;
  try {
    await fs.mkdir(fonts, { recursive: true });
    for (const file of ['geo.ttf', 'geo-bold.ttf'])
      await fs.copyFile('fixtures/tailwind-html/fixture-font.ttf', `${fonts}/${file}`);
    await fs.writeFile(`${fonts}/geo-black.ttf`, 'not a font');
    await fs.writeFile(css, `${own}${was}`);
    await withSheet({ [BUTTON]: toned() }, async () => {
      await explore(page, { wish: 'Another weight', count: 2 });
      const loaded = (at: number, weight: string) =>
        screen(page, at)
          .locator('body')
          .evaluate(
            (_, of) =>
              [...document.fonts].some((f) => f.family.includes('Geo') && f.weight === of && f.status === 'loaded'),
            weight,
          );
      await expect.poll(() => loaded(2, '700')).toBe(true);
      await expect(labelled(page, 'Bold')).not.toContainText('Font missing');
      await expect(labelled(page, 'Heavy')).toContainText('Font missing');
      await expect(labelled(page, 'Heavy').getByText('Font missing')).toHaveAttribute('title', /Geo 900/);
      await shot(page, 'option-fonts');
      await labelled(page, 'Bold').getByRole('button', { name: 'Pick this' }).click();
      await expect(compared(page)).toContainText('Looks like the option', { timeout: 40_000 });
    });
  } finally {
    await fs.writeFile(css, was);
    await fs.rm(fonts, { recursive: true, force: true });
  }
});

test('an option in a font too long to carry says that it is missing, and its sizes aren’t held against the component', async ({
  page,
}) => {
  const css = 'fixtures/components/src/style.css';
  const was = await fs.readFile(css, 'utf8');
  const file = await fs.readFile('fixtures/tailwind-html/fixture-font.ttf', 'base64');
  const face = (weight: number, more = '') =>
    `@font-face { font-family: Geo; font-weight: ${weight}; src: url('data:font/ttf;base64,${file}') format('truetype')${more}; }\n`;
  // The bold one is written into the stylesheet, longer than all that a copy of a page may carry of the fonts it doesn't use.
  const long = `, url('data:font/ttf;base64,${'A'.repeat(64_000)}') format('truetype')`;
  try {
    await fs.writeFile(
      css,
      `${face(400)}${face(700, long)}.btn { font-family: Geo, monospace; font-weight: 400; }\n${was}`,
    );
    await withSheet({ [BUTTON]: toned() }, async () => {
      await explore(page, { wish: 'Another weight', count: 2 });
      await expect(labelled(page, 'Bold').getByText('Font missing')).toHaveAttribute('title', /Geo 700/);
      await shot(page, 'option-font-cut');
      await labelled(page, 'Bold').getByRole('button', { name: 'Pick this' }).click();
      await expect(compared(page)).toContainText('9 not checked', { timeout: 40_000 });
      await expect(compared(page)).toContainText('its letters, sizes and places weren’t compared');
      await expect(compared(page)).not.toContainText('differ');
      await shot(page, 'option-font-cut-compared');
    });
  } finally {
    await fs.writeFile(css, was);
  }
});

test('keeping the component as it is takes the options away and asks Claude for nothing', async ({ page }) => {
  await withSheet({ [BUTTON]: toned() }, async () => {
    await explore(page);
    const asked = () => page.request.get(`${AT}/__canvas/api/claude`).then(async (r) => (await r.json()).turns.length);
    const before = await asked();
    await labelled(page, 'Button sheet').getByRole('button', { name: 'Keep this' }).click();
    await expect(screens(page)).toHaveCount(2);
    expect(await asked()).toBe(before);
    expect(await fs.readFile(BUTTON, 'utf8')).toBe(toned()());
  });
});
