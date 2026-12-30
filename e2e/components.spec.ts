import { inspectorStarted, screen, screenSettled } from './helpers.ts';
import { expect, type Page, test } from './test.ts';

// Under the selected element's name, Controls says whether it is a component, a one-off or something repeated
// (fixtures/components, whose dev build marks each element with where it is written).

const AT = 'http://localhost:4730';

test.afterEach(async ({ request }) => {
  await request.delete(`${AT}/__canvas/api/board/saved`);
});

const label = (page: Page) => page.locator('.component-label');
const name = (page: Page) => page.locator('.sel-name');

async function open(page: Page) {
  await page.goto(`${AT}/__canvas/`);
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
  await expect(label(page)).toHaveText('Component: ButtonUsed in 1 file');

  await pick(page, '.note', 'p.note');
  await expect(label(page)).toHaveText('One-off');

  await pick(page, '.order-row', 'li.order-row');
  await expect(label(page)).toHaveText('Component: OrderRowUsed in 2 files');
});

test('selecting the parent of a button reaches the card', async ({ page }) => {
  await open(page);
  await pick(page, '.btn', 'button.btn');
  await page.getByRole('button', { name: 'Select parent' }).click();
  await expect(name(page)).toHaveText('section.card');
  await expect(label(page)).toHaveText('Component: CardUsed in 2 files');
});
