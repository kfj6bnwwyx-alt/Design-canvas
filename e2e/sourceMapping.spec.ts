import fs from 'node:fs';
import path from 'node:path';
import { inspectorStarted, screen, screenSettled } from './helpers.ts';
import { expect, type Page, test } from './test.ts';

// A project whose dev build marks each element with where it is written (adapters/vite.ts): an edit carries it to
// Claude, and a class swap in one of two lists that read alike, which only the page can tell apart, is certain.
test.setTimeout(60_000);

const AT = 'http://localhost:4640';
const FILES = ['Orders', 'Returns'].map((name) => path.resolve(`fixtures/source-map-vite/src/${name}.tsx`));
const [ORDERS, RETURNS] = FILES;
const originals = new Map(FILES.map((file) => [file, fs.readFileSync(file, 'utf8')]));
const now = (file: string) => fs.readFileSync(file, 'utf8');

const PILL = path.resolve('fixtures/source-map-vite/src/Pill.tsx');

test.afterEach(async ({ request }) => {
  fs.rmSync(PILL, { force: true });
  for (const [file, was] of originals) if (now(file) !== was) fs.writeFileSync(file, was);
  const held = await request.get(`${AT}/__canvas/api/edits`).then((r) => r.json());
  for (const e of held) await request.post(`${AT}/__canvas/api/edits/withdraw`, { data: { id: e.id } });
  await request.delete(`${AT}/__canvas/api/board/saved`);
});

const direct = (page: Page) => page.locator('.edit-direct');
const source = (page: Page) => page.locator('.sel-source');
const turnOn = (page: Page) => page.getByRole('switch', { name: 'Write simple class swaps directly' }).check();

async function open(page: Page) {
  await page.goto(`${AT}/__canvas/`);
  await inspectorStarted(page, 0);
  await screenSettled(page, 0);
}

/** Give an element the next padding up its scale, which is one class for another. */
async function stepPadding(page: Page, selector: string, name: string) {
  await screen(page, 0).locator(selector).click();
  await expect(page.locator('.sel-name')).toHaveText(name);
  await page.locator('.field[title^="padding-top"] input').press('ArrowUp');
  await expect(page.locator('.changes .vals')).toHaveCount(1);
}

async function sentElement(page: Page) {
  const request = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/__canvas/api/edits'));
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  return (await request).postDataJSON().edits[0].element;
}

test('an edit says where the page says its element is written', async ({ page }) => {
  await open(page);
  await stepPadding(page, '#returns .tile', 'p.tile');
  await expect(source(page)).toHaveText('src/Returns.tsx:8:7');
  const element = await sentElement(page);
  expect(element.source).toBe('src/Returns.tsx:8:7');
  expect(element).not.toHaveProperty('sourceWithin');
  expect(element.html).toBe('<p class="tile pt-4">3</p>');
});

test('an element that doesn’t say has the nearest one around it that does', async ({ page }) => {
  await open(page);
  await stepPadding(page, '#returns em', 'em.pt-2');
  await expect(source(page)).toHaveText('in src/Returns.tsx:9:7');
  expect(await sentElement(page)).toMatchObject({ source: null, sourceWithin: 'src/Returns.tsx:9:7' });
});

test('tells two class lists that read alike apart, which nothing else can', async ({ page }) => {
  await open(page);
  // As the same page is without the plugin.
  const marks = screen(page, 0).locator('[data-canvas-source]');
  await expect(marks).not.toHaveCount(0);
  await marks.evaluateAll((all) => {
    for (const el of all) el.removeAttribute('data-canvas-source');
  });
  await stepPadding(page, '#returns .tile', 'p.tile');
  await expect(source(page)).toHaveCount(0);
  await turnOn(page);
  await expect(direct(page)).toHaveText(/^Can’t apply directly: more than one place .*\(2 found\)\.$/);

  // The page loaded again, which says it: the same edit now has one place.
  await page.reload();
  await inspectorStarted(page, 0);
  await screenSettled(page, 0);
  const button = direct(page).getByRole('button');
  await expect(button).toHaveText('Apply directly· Returns.tsx:8');
  // Two on the page read alike, and only one of them is written there.
  await expect(page.locator('.direct-alike')).toHaveCount(0);
  await button.click();
  await expect(page.locator('.edit-state')).toContainText('Verified', { timeout: 25_000 });
  expect(now(RETURNS)).toBe(originals.get(RETURNS)?.replace('tile pt-4', 'tile pt-5'));
  expect(now(ORDERS)).toBe(originals.get(ORDERS));
});

test('a change for every use of a component is never written straight to one of them', async ({ page }) => {
  // The component takes its classes from where it is used, so the one list that has them is that use's.
  fs.writeFileSync(
    PILL,
    `import type { ReactNode } from 'react';

export function Pill({ className, children }: { className: string; children: ReactNode }) {
  return <p className={className}>{children}</p>;
}
`,
  );
  const orders = originals.get(ORDERS) as string;
  const used = `import { Pill } from './Pill.tsx';\n\n${orders.replace(
    '<p className="tile pt-4">{count}</p>',
    '$&\n      <Pill className="pill pt-4">Due today</Pill>',
  )}`;
  fs.writeFileSync(ORDERS, used);
  await open(page);
  await stepPadding(page, '#orders .pill', 'p.pill');
  await turnOn(page);
  await expect(page.locator('.edit-route')).toHaveText('Changes every Pill');
  await expect(direct(page)).toHaveText(
    'Can’t apply directly: it is for every one, and the one place is outside the component, so only some would change.',
  );
  await expect(direct(page).getByRole('button')).toHaveCount(0);
  expect(now(ORDERS)).toBe(used);
});
