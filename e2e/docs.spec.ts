import fs from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, dragTo, middle, open } from './helpers.ts';

clearBoardBeforeEach();

// The canvas under test keeps its project's documents here (playwright.config.ts: --project fixtures/vite-react).
const DOCS = process.env.CANVAS_E2E_DOCS ?? 'fixtures/vite-react/.canvas/docs';
test.afterEach(() => fs.rm(DOCS, { recursive: true, force: true }));

/** Claude, connected to the canvas the test is using. */
async function claude() {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  const base = test.info().project.use.baseURL ?? 'http://localhost:4410';
  await client.connect(new StreamableHTTPClientTransport(new URL('/__canvas/mcp', base)));
  return client;
}

/** Add a document from the toolbar and write it, then close it. Gives its file's name, which the server chose. */
async function writeDoc(page: Page, title: string, text: string): Promise<string> {
  await page.getByRole('button', { name: 'Add a doc' }).click();
  const reader = page.getByRole('dialog');
  const titleField = reader.getByRole('textbox', { name: 'Title' });
  await expect(titleField).toBeFocused();
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(reader.getByRole('textbox', { name: 'Text, in Markdown' })).toBeFocused();
  await page.keyboard.type(text);
  await expect(reader.locator('.doc-reader-state')).toHaveText('Saved');
  // The file is named after the title when the title field is left: the bar says where it is.
  const file = (await reader.locator('.doc-reader-file').textContent()) ?? '';
  await page.keyboard.press('Escape');
  await expect(reader).toHaveCount(0);
  const slug = await page.locator('.doc-card').last().getAttribute('data-doc');
  expect(file).toBe(`.canvas/docs/${slug}.md`);
  if (!slug) throw new Error('no card for the new document');
  return slug;
}

test('writes a document from the toolbar, shows it on its card, keeps it, moves it and takes the card off', async ({
  page,
}) => {
  await open(page);
  const slug = await writeDoc(page, 'Pricing brief', '# Goals\n\n- Fewer plans\n- Clear prices');

  const card = page.locator('.doc-card');
  await expect(card.locator('.doc-card-title')).toHaveText('Pricing brief');
  await expect(card.locator('.md h1')).toHaveText('Goals');
  await expect(card.locator('.md li')).toHaveText(['Fewer plans', 'Clear prices']);
  // A page, upright: not a tilted note.
  expect(await card.evaluate((el) => getComputedStyle(el).transform)).toBe('none');
  // The file is named after the title, not left as untitled.md.
  expect(slug).toBe('pricing-brief');
  await expect(fs.access(`${DOCS}/untitled.md`)).rejects.toThrow();
  const file = `${DOCS}/${slug}.md`;
  const saved = await fs.readFile(file, 'utf8');
  expect(saved).toContain('title: Pricing brief');
  expect(saved).toContain('# Goals\n\n- Fewer plans\n- Clear prices');

  // Typing in it never reached the board's shortcuts (n would add a note, f a screen).
  await expect(page.locator('.note')).toHaveCount(0);
  await expect(page.locator('.device')).toHaveCount(1);

  await page.reload();
  await expect(card.locator('.md h1')).toHaveText('Goals');
  await expect(card.locator('.doc-card-title')).toHaveText('Pricing brief');

  // Move it by dragging, from its text: that moves the card and selects none of it.
  const before = await card.getAttribute('style');
  const from = await middle(page, '.doc-card .md h1');
  await dragTo(page, from, { x: from.x + 120, y: from.y + 40 });
  await expect.poll(() => card.getAttribute('style')).not.toBe(before);
  expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('');
  await expect(page.locator('.sel-name')).toHaveText('Document');

  // Enter opens it to read; Escape closes it and hands the keys back to the board.
  await page.keyboard.press('Enter');
  const reader = page.getByRole('dialog');
  await expect(reader.locator('.doc-reader-heading')).toHaveText('Pricing brief');
  await expect(reader.locator('.md li')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(reader).toHaveCount(0);

  // Delete takes the card off the board; the file stays.
  await page.keyboard.press('Backspace');
  await expect(card).toHaveCount(0);
  expect(await fs.readFile(file, 'utf8')).toBe(saved);

  // And undo puts the card back.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(card.locator('.md h1')).toHaveText('Goals');
});

test('a card follows its document when Claude writes it, without a reload', async ({ page }) => {
  await open(page);
  const slug = await writeDoc(page, 'Checkout', 'First draft');
  const card = page.locator('.doc-card');
  await expect(card.locator('.md')).toHaveText('First draft');

  const client = await claude();
  await client.callTool({
    name: 'write_doc',
    arguments: { slug, text: '---\ntitle: Checkout\n---\n\n## Steps\n\n1. Cart\n2. Pay' },
  });
  await expect(card.locator('.md h2')).toHaveText('Steps');
  await expect(card.locator('.md li')).toHaveText(['Cart', 'Pay']);
  await client.close();
});

test('keeps typing when the file changes underneath, and offers the new version', async ({ page }) => {
  await open(page);
  const slug = await writeDoc(page, 'Notes', 'One');
  await page.locator('.doc-card').dblclick();
  const reader = page.getByRole('dialog');
  await reader.getByRole('button', { name: 'Edit' }).click();
  const text = reader.getByRole('textbox', { name: 'Text, in Markdown' });
  // Typed but not saved yet when Claude writes the file. Reading it, as the board does when told it changed, still works.
  await page.route(`**/__canvas/api/docs/${slug}`, (route) =>
    route.request().method() === 'PUT' ? route.abort() : route.fallback(),
  );
  await text.press('End');
  await page.keyboard.type(' and two');

  const client = await claude();
  await client.callTool({ name: 'write_doc', arguments: { slug, text: '---\ntitle: Notes\n---\n\nTheirs' } });
  await expect(reader.getByRole('alert')).toContainText('changed elsewhere');
  await expect(text).toHaveValue('One and two');

  await page.unroute(`**/__canvas/api/docs/${slug}`);
  await reader.getByRole('button', { name: 'Load the new version' }).click();
  await expect(text).toHaveValue('Theirs');
  await expect(reader.getByRole('alert')).toHaveCount(0);
  await client.close();
});

test('a document renamed in another tab: the card and the open editor follow it, typing and all', async ({ page }) => {
  await open(page);
  const slug = await writeDoc(page, 'Notes', 'One');
  await page.locator('.doc-card').dblclick();
  const reader = page.getByRole('dialog');
  await reader.getByRole('button', { name: 'Edit' }).click();
  const text = reader.getByRole('textbox', { name: 'Text, in Markdown' });
  // Typed here and not saved yet when the other tab renames the file.
  await page.route(`**/__canvas/api/docs/${slug}`, (route) =>
    route.request().method() === 'PUT' ? route.abort() : route.fallback(),
  );
  await text.press('End');
  await page.keyboard.type(' and two');
  const origin = new URL(page.url()).origin;
  const res = await page.request.post(`/__canvas/api/docs/${slug}/rename`, {
    data: { title: 'Meeting notes' },
    headers: { origin },
  });
  expect(res.status()).toBe(200);
  await page.unroute(`**/__canvas/api/docs/${slug}`);

  await expect(page.locator('.doc-card')).toHaveAttribute('data-doc', 'meeting-notes');
  await expect(reader.locator('.doc-reader-file')).toHaveText('.canvas/docs/meeting-notes.md');
  await expect(reader.locator('.doc-reader-state')).toHaveText('Saved');
  await expect(text).toHaveValue('One and two');
  expect(await fs.readFile(`${DOCS}/meeting-notes.md`, 'utf8')).toContain('One and two');
  await expect(fs.access(`${DOCS}/${slug}.md`)).rejects.toThrow();
});

test('typing in a document removed elsewhere stays on screen and can be saved as a new one', async ({ page }) => {
  await open(page);
  const slug = await writeDoc(page, 'Draft plan', 'Kept');
  await page.locator('.doc-card').dblclick();
  const reader = page.getByRole('dialog');
  await reader.getByRole('button', { name: 'Edit' }).click();
  await fs.rm(`${DOCS}/${slug}.md`);
  const text = reader.getByRole('textbox', { name: 'Text, in Markdown' });
  await text.press('End');
  await page.keyboard.type(' and more');
  await expect(reader.getByRole('alert')).toContainText('renamed or removed elsewhere');
  await expect(text).toHaveValue('Kept and more');
  // Nothing was made under the old name.
  await expect(fs.access(`${DOCS}/${slug}.md`)).rejects.toThrow();

  await reader.getByRole('button', { name: 'Save as a new document' }).click();
  await expect(reader.locator('.doc-reader-state')).toHaveText('Saved');
  await expect(reader.getByRole('alert')).toHaveCount(0);
  const now = await page.locator('.doc-card').getAttribute('data-doc');
  // Not draft-plan: a new document never takes a name a card still shows, even one whose file is gone.
  expect(now).toBe('draft-plan-2');
  expect(await fs.readFile(`${DOCS}/${now}.md`, 'utf8')).toContain('Kept and more');
});

test('a card whose file is gone says so', async ({ page }) => {
  await open(page);
  const slug = await writeDoc(page, 'Short lived', 'Soon gone');
  await fs.rm(`${DOCS}/${slug}.md`);
  await page.reload();
  await expect(page.locator('.doc-card-missing')).toContainText(`.canvas/docs/${slug}.md`);
});

test('a document changed by hand on disk shows without a reload', async ({ page }) => {
  await open(page);
  const slug = await writeDoc(page, 'By hand', 'Before');
  const card = page.locator('.doc-card');
  await expect(card.locator('.md')).toHaveText('Before');
  await fs.writeFile(`${DOCS}/${slug}.md`, '---\ntitle: By hand, edited\n---\n\nAfter, from an editor');
  await expect(card.locator('.md')).toHaveText('After, from an editor');
  await expect(card.locator('.doc-card-title')).toHaveText('By hand, edited');
});

test('keys typed while a new document is being made are not the board’s shortcuts', async ({ page }) => {
  await open(page);
  // The server takes a moment to make the file.
  await page.route('**/__canvas/api/docs', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    await new Promise((r) => setTimeout(r, 400));
    await route.fallback();
  });
  await page.keyboard.press('Shift+N');
  // n would add a note, f a screen and c pick the Comment tool.
  await page.keyboard.type('nfc');
  const title = page.getByRole('dialog').getByRole('textbox', { name: 'Title' });
  await expect(title).toBeFocused();
  // What was typed early isn't lost: it's the title.
  await expect(title).toHaveValue('nfc');
  await expect(page.locator('.note')).toHaveCount(0);
  await expect(page.locator('.device')).toHaveCount(1);
  await expect(page.locator('.stage.is-commenting')).toHaveCount(0);
});

test('a document put in .canvas/docs/ by hand is offered in the outline, and placing it puts its card on the board', async ({
  page,
}) => {
  await open(page);
  await fs.mkdir(DOCS, { recursive: true });
  await fs.writeFile(`${DOCS}/from-git.md`, '---\ntitle: Pulled with git\n---\n\nWritten elsewhere.');
  await page.getByRole('button', { name: 'Outline', exact: true }).click();
  const offered = page.getByRole('region', { name: 'Documents not on the board' });
  await expect(offered).toContainText('Pulled with git');
  await expect(offered).toContainText('.canvas/docs/from-git.md');
  await expect(page.locator('.doc-card')).toHaveCount(0);

  await offered.getByRole('button', { name: 'Place Pulled with git on the board' }).click();
  const card = page.locator('.doc-card[data-doc="from-git"]');
  await expect(card.locator('.md')).toHaveText('Written elsewhere.');
  await expect(page.locator('.sel-name')).toHaveText('Document');
  // It's on the board now, so the outline lists it there and no longer offers it.
  await expect(offered).toHaveCount(0);
  await expect(page.getByRole('option', { name: /Document, Pulled with git/ })).toBeVisible();

  // One step to undo: the card goes, the file stays and is offered again.
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(card).toHaveCount(0);
  await fs.access(`${DOCS}/from-git.md`);
  await page.getByRole('button', { name: 'Outline', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Documents not on the board' })).toContainText('Pulled with git');
});

test('a document Claude makes gets a card on the open board, and a title never replaces a file', async ({ page }) => {
  await open(page);
  const client = await claude();
  const write = async (args: Record<string, unknown>) => {
    const res = (await client.callTool({ name: 'write_doc', arguments: args })) as { content: { text: string }[] };
    return JSON.parse(res.content[0].text) as { slug: string; created: boolean; card?: string };
  };

  const selected = await page.locator('.sel-name').allTextContents();
  const first = await write({ title: 'Checkout brief', text: 'From Claude, first.' });
  expect(first).toMatchObject({ slug: 'checkout-brief', created: true, card: expect.stringMatching(/on the board/) });
  await expect(page.locator('.doc-card[data-doc="checkout-brief"] .md')).toHaveText('From Claude, first.');
  // Placing it took nothing from the person: what they had selected still is.
  expect(await page.locator('.sel-name').allTextContents()).toEqual(selected);

  const second = await write({ title: 'Checkout brief', text: 'From Claude, second.' });
  expect(second.slug).toBe('checkout-brief-2');
  await expect(page.locator('.doc-card[data-doc="checkout-brief-2"] .md')).toHaveText('From Claude, second.');
  expect(await fs.readFile(`${DOCS}/checkout-brief.md`, 'utf8')).toContain('From Claude, first.');

  // Replacing one by its slug leaves its card as it is, and adds none.
  const again = await write({ slug: 'checkout-brief', text: 'Rewritten.' });
  expect(again).toMatchObject({ created: false });
  expect(again.card).toBeUndefined();
  await expect(page.locator('.doc-card[data-doc="checkout-brief"] .md')).toHaveText('Rewritten.');
  await expect(page.locator('.doc-card')).toHaveCount(2);
  await client.close();
});
