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
