import fs from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { addFromMenu, clearBoardBeforeEach, dragTo, middle, open, spendClock } from './helpers.ts';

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

/** The formatted text of the open document. */
const richText = (page: Page) => page.getByRole('dialog').getByRole('textbox', { name: 'Text', exact: true });
/** The open document's Markdown, after switching to Source. */
async function sourceText(page: Page) {
  const reader = page.getByRole('dialog');
  await reader.getByRole('button', { name: 'Source' }).click();
  await expect(reader.getByRole('button', { name: 'Source' })).toHaveAttribute('aria-pressed', 'true');
  return reader.getByRole('textbox', { name: 'Text, in Markdown' });
}

/** Add a document from the toolbar and write its Markdown in Source, then close it. Gives its file's name. */
async function writeDoc(page: Page, title: string, text: string): Promise<string> {
  await addFromMenu(page, 'Doc');
  const reader = page.getByRole('dialog');
  const titleField = reader.getByRole('textbox', { name: 'Title' });
  await expect(titleField).toBeFocused();
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  // Enter moves into the text, formatted.
  await expect(richText(page)).toBeFocused();
  const source = await sourceText(page);
  await source.click();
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

test('naming a document sends the title and the typing in one request, and its card never says missing', async ({
  page,
}) => {
  await open(page);
  const renames: string[] = [];
  const writes: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && /\/api\/docs\/[^/]+\/rename$/.test(r.url())) renames.push(r.postData() ?? '');
    if (r.method() === 'PUT' && /\/api\/docs\//.test(r.url())) writes.push(r.url());
  });
  // Any moment a card or the reader says its file is missing, as the file moves.
  await page.evaluate(() => {
    const seen = window as unknown as { __missing: boolean };
    seen.__missing = false;
    new MutationObserver(() => {
      if (document.querySelector('.doc-card-missing, .doc-card.is-missing, .doc-reader [role="alert"]')) {
        seen.__missing = true;
      }
    }).observe(document.body, { subtree: true, childList: true, attributes: true });
  });

  await addFromMenu(page, 'Doc');
  const reader = page.getByRole('dialog');
  await expect(reader.getByRole('textbox', { name: 'Title' })).toBeFocused();
  await page.keyboard.type('Pricing brief');
  await page.keyboard.press('Enter');
  await expect(reader.locator('.doc-reader-file')).toHaveText('.canvas/docs/pricing-brief.md');

  // One request carried the title and the typing: no write came first to be waited for.
  expect(renames).toHaveLength(1);
  expect(JSON.parse(renames[0])).toMatchObject({
    title: 'Pricing brief',
    text: expect.stringContaining('title: Pricing brief'),
  });
  expect(writes).toEqual([]);
  expect(await fs.readFile(`${DOCS}/pricing-brief.md`, 'utf8')).toContain('title: Pricing brief');
  await expect(reader.locator('.doc-reader-state')).toHaveText('Saved');
  await expect(fs.access(`${DOCS}/untitled.md`)).rejects.toThrow();
  expect(await page.evaluate(() => (window as unknown as { __missing: boolean }).__missing)).toBe(false);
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
  const text = await sourceText(page);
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

  // The button that was clicked is gone with the focus: keys still stay in the document, and Esc closes it.
  await page.keyboard.press('n');
  await page.keyboard.press('Backspace');
  await expect(page.locator('.note')).toHaveCount(0);
  await expect(page.locator('.doc-card')).toHaveCount(1);

  // Tab goes round inside the document and never out to the board's controls, where its keys would act.
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await reader.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Shift+Tab');
    expect(await reader.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(reader).toHaveCount(0);
  await client.close();
});

test('the formatting toolbar is one Tab stop, and the arrow keys move along it', async ({ page }) => {
  await open(page);
  await addFromMenu(page, 'Doc');
  const reader = page.getByRole('dialog');
  const toolbar = reader.getByRole('toolbar', { name: 'Formatting' });
  // The toolbar is one Tab stop, then the text: Shift+Tab from the text goes straight back to it.
  await richText(page).focus();
  await page.keyboard.press('Shift+Tab');
  await expect(toolbar.getByRole('button', { name: 'Bold' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(toolbar.getByRole('button', { name: 'Italic' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(toolbar.getByRole('button', { name: 'Source' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(richText(page)).toBeFocused();
  // Back into it, it stops where it was left.
  await page.keyboard.press('Shift+Tab');
  await expect(toolbar.getByRole('button', { name: 'Source' })).toBeFocused();
});

test('a document renamed in another tab: the card and the open editor follow it, typing and all', async ({ page }) => {
  await open(page);
  const slug = await writeDoc(page, 'Notes', 'One');
  await page.locator('.doc-card').dblclick();
  const reader = page.getByRole('dialog');
  await reader.getByRole('button', { name: 'Edit' }).click();
  const text = await sourceText(page);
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

test('a file renamed by hand in the folder takes its card along, and a file that is only removed does not', async ({
  page,
}) => {
  await open(page);
  const slug = await writeDoc(page, 'Renamed outside', 'Same words');
  const card = page.locator('.doc-card');
  await expect(card).toHaveAttribute('data-doc', slug);
  await fs.rename(`${DOCS}/${slug}.md`, `${DOCS}/by-a-shell.md`);
  await expect(card).toHaveAttribute('data-doc', 'by-a-shell');
  await expect(page.locator('.doc-card-missing')).toHaveCount(0);
  await expect(card.locator('.md')).toHaveText('Same words');
  // Only taken away, nothing new beside it: not a rename, so the card says its file is missing.
  await fs.rm(`${DOCS}/by-a-shell.md`);
  await expect(page.locator('.doc-card-missing')).toBeVisible();
  await expect(card).toHaveAttribute('data-doc', 'by-a-shell');
});

test('a document with Windows line endings opens formatted, and what is typed in it keeps them, every line it had too', async ({
  page,
}) => {
  await open(page);
  await fs.mkdir(DOCS, { recursive: true });
  const windows =
    '---\r\ntitle: Windows\r\n---\r\n\r\n# Head\r\n\r\nFirst\r\nsecond line.\r\n\r\n- a\r\n- b\r\n\r\nLast para.\r\n';
  // Two lines end with LF alone, among CR LF: they're kept as they are in a block nobody changes.
  const mixed = 'One\r\n\r\nTwo\nlines\r\n\r\nThree\r\n';
  await fs.writeFile(`${DOCS}/windows.md`, windows);
  await fs.writeFile(`${DOCS}/mixed.md`, mixed);
  await page.getByRole('button', { name: 'Outline', exact: true }).click();
  await page.getByRole('button', { name: 'Place Windows on the board' }).click();
  await page.getByRole('button', { name: 'Place mixed on the board' }).click();
  await page.keyboard.press('Escape');
  await page.locator('.doc-card[data-doc="windows"]').dblclick();
  const reader = page.getByRole('dialog');
  await reader.getByRole('button', { name: 'Edit' }).click();
  // Formatted, with no note about line endings.
  await expect(richText(page).locator('h1')).toHaveText('Head');
  await expect(reader.locator('.doc-editor-notice')).toHaveCount(0);
  // Opened and left alone, the file is as it was.
  await page.waitForTimeout(800);
  expect(await fs.readFile(`${DOCS}/windows.md`, 'utf8')).toBe(windows);

  await richText(page).getByText('Last para.').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' More');
  await expect(reader.locator('.doc-reader-state')).toHaveText('Saved');
  expect(await fs.readFile(`${DOCS}/windows.md`, 'utf8')).toBe(windows.replace('Last para.', 'Last para. More'));
  // Source shows it as lines, and typing there keeps the endings too.
  const source = await sourceText(page);
  await source.click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type('X');
  await expect(reader.locator('.doc-reader-state')).toHaveText('Saved');
  expect(await fs.readFile(`${DOCS}/windows.md`, 'utf8')).toBe(
    windows.replace('Last para.\r\n', 'Last para. More\r\nX'),
  );
  await page.keyboard.press('Escape');

  await expect(reader).toHaveCount(0);
  await page.locator('.doc-card[data-doc="mixed"]').dblclick();
  await page.getByRole('dialog').getByRole('button', { name: 'Edit' }).click();
  await richText(page).getByText('One', { exact: true }).click();
  await page.keyboard.press('End');
  await page.keyboard.type('!');
  await expect(page.getByRole('dialog').locator('.doc-reader-state')).toHaveText('Saved');
  expect(await fs.readFile(`${DOCS}/mixed.md`, 'utf8')).toBe(mixed.replace('One', 'One!'));
});

test('a document with old Mac line endings opens formatted, and what is typed in it keeps them', async ({ page }) => {
  await open(page);
  await fs.mkdir(DOCS, { recursive: true });
  const mac = '---\rtitle: Old Mac\r---\r\r# Head\r\rFirst\rsecond line.\r\r- a\r- b\r\rLast para.\r';
  await fs.writeFile(`${DOCS}/mac.md`, mac);
  await page.getByRole('button', { name: 'Outline', exact: true }).click();
  await page.getByRole('button', { name: 'Place Old Mac on the board' }).click();
  await page.keyboard.press('Escape');
  await page.locator('.doc-card').dblclick();
  const reader = page.getByRole('dialog');
  await reader.getByRole('button', { name: 'Edit' }).click();
  await expect(richText(page).locator('h1')).toHaveText('Head');
  await expect(richText(page).locator('li')).toHaveText(['a', 'b']);
  await expect(reader.locator('.doc-editor-notice')).toHaveCount(0);

  await richText(page).getByText('Last para.').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' More');
  await expect(reader.locator('.doc-reader-state')).toHaveText('Saved');
  expect(await fs.readFile(`${DOCS}/mac.md`, 'utf8')).toBe(mac.replace('Last para.', 'Last para. More'));
});

test('an address typed in the formatted text becomes a link after a space, and undo leaves it as text', async ({
  page,
}) => {
  await open(page);
  await writeDoc(page, 'Links', 'Intro');
  await page.locator('.doc-card[data-doc="links"]').dblclick();
  const reader = page.getByRole('dialog');
  await reader.getByRole('button', { name: 'Edit' }).click();
  await richText(page).getByText('Intro').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' see https://example.com/a');
  // Not while it is still being typed.
  await expect(richText(page).locator('a')).toHaveCount(0);
  await page.keyboard.type(' ');
  const link = richText(page).locator('a');
  await expect(link).toHaveText('https://example.com/a');
  await expect(link).toHaveAttribute('href', 'https://example.com/a');

  // Undo takes off the link, and nothing else; typing on leaves the address as text.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(link).toHaveCount(0);
  await expect(richText(page)).toContainText('Intro see https://example.com/a');
  await page.keyboard.type('and www.example.org ');
  await expect(richText(page).locator('a')).toHaveText('www.example.org');
  await expect(richText(page).locator('a')).toHaveAttribute('href', 'http://www.example.org/');
  await expect(reader.locator('.doc-reader-state')).toHaveText('Saved');
  // Markdown can't say an address in text without it reading as a link, so the file has it as one.
  await expect(await sourceText(page)).toHaveValue(/<https:\/\/example\.com\/a>/);
});

test('typing in a document removed elsewhere stays on screen and can be saved as a new one', async ({ page }) => {
  await open(page);
  const slug = await writeDoc(page, 'Draft plan', 'Kept');
  await page.locator('.doc-card').dblclick();
  const reader = page.getByRole('dialog');
  await reader.getByRole('button', { name: 'Edit' }).click();
  await fs.rm(`${DOCS}/${slug}.md`);
  const text = await sourceText(page);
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

test('a document the server will not make says so, and puts nothing on the board', async ({ page }) => {
  await open(page);
  await page.route('**/__canvas/api/docs', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    await route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"disk full"}' });
  });
  const cards = await page.locator('.doc-card').count();
  await addFromMenu(page, 'Doc');
  await expect(page.getByRole('alert').filter({ hasText: "Couldn't make a new document" })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.doc-card')).toHaveCount(cards);
  // It can be put away, and the next try is the server's to answer again.
  await page.getByRole('alert').getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.getByRole('alert').filter({ hasText: "Couldn't make a new document" })).toHaveCount(0);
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

/** Opens a new document for writing, titled, with the cursor in its formatted text. Gives its file's path. */
async function newDoc(page: Page, title: string): Promise<string> {
  await addFromMenu(page, 'Doc');
  await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Title' })).toBeFocused();
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(richText(page)).toBeFocused();
  const file = (await page.getByRole('dialog').locator('.doc-reader-file').textContent()) ?? '';
  return file.replace('.canvas/docs/', `${DOCS}/`);
}

const savedAs = async (page: Page) => {
  await expect(page.getByRole('dialog').locator('.doc-reader-state')).toHaveText('Saved');
  const file = (await page.getByRole('dialog').locator('.doc-reader-file').textContent()) ?? '';
  return fs.readFile(file.replace('.canvas/docs/', `${DOCS}/`), 'utf8');
};

test('formatted writing: typing shortcuts make Markdown in the file', async ({ page }) => {
  await open(page);
  await newDoc(page, 'Shortcuts');
  const text = richText(page);
  await page.keyboard.type('# Plan');
  await expect(text.locator('h1')).toHaveText('Plan');
  await page.keyboard.press('Enter');
  await page.keyboard.type('- first');
  await page.keyboard.press('Enter');
  await page.keyboard.type('second');
  await expect(text.locator('ul > li')).toHaveText(['first', 'second']);
  // Enter on an empty item ends the list.
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Some ');
  await page.keyboard.press('ControlOrMeta+b');
  await page.keyboard.type('bold');
  await page.keyboard.press('ControlOrMeta+b');
  await page.keyboard.type(' text');
  await expect(text.locator('strong')).toHaveText('bold');
  await expect(page.getByRole('button', { name: 'Bold', exact: true })).toHaveAttribute('aria-pressed', 'false');
  const saved = await savedAs(page);
  expect(saved).toContain('# Plan\n\n- first\n- second\n\nSome **bold** text');
  // Typing never reached the board's shortcuts.
  await expect(page.locator('.note')).toHaveCount(0);
});

test('bold against a letter is kept by writing the letter as HTML, and the person is told', async ({ page }) => {
  await open(page);
  await newDoc(page, 'Held');
  const text = richText(page);
  await page.keyboard.press('ControlOrMeta+b');
  await page.keyboard.type('Note:');
  await page.keyboard.press('ControlOrMeta+b');
  await page.keyboard.type('text');
  // `**Note:**text` wouldn't read as bold, as `**` after a colon and before a letter doesn't close.
  const notice = page.getByRole('dialog').getByRole('status').filter({ hasText: 'written as HTML' });
  await expect(notice).toContainText('What you see is what’s saved.');
  await expect(text.locator('strong')).toHaveText('Note:');
  await expect(text.locator('p')).toHaveText('Note:text');
  if (process.env.CANVAS_SHOTS)
    await page.getByRole('dialog').screenshot({ path: `${process.env.CANVAS_SHOTS}/letter-as-html-notice.png` });
  expect(await savedAs(page)).toContain('**Note:**&#116;ext');
  await notice.getByRole('button', { name: 'OK' }).click();
  await expect(notice).toHaveCount(0);
  // Typing on doesn't say it again: it's the same letter.
  await text.locator('p').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' and more');
  await expect.poll(() => savedAs(page)).toContain('**Note:**&#116;ext and more');
  await expect(notice).toHaveCount(0);

  // The reader has it as it was typed, with no code or tag to see.
  await page.keyboard.press('Escape');
  await page.locator('.doc-card').last().dblclick();
  const reader = page.getByRole('dialog').locator('.md');
  await expect(reader.locator('strong')).toHaveText('Note:');
  await expect(reader).toContainText('Note:text and more');
  await expect(reader).not.toContainText('&#');
});

test('opening a document and closing it leaves its file byte for byte as it was', async ({ page }) => {
  await open(page);
  await fs.mkdir(DOCS, { recursive: true });
  const file = `${DOCS}/odd.md`;
  const written =
    '---\ntitle: Odd one\nowner: sam\n---\n\nSetext\n======\n\n* star   \n* bullets\n\nA [ref][r] and a note[^1] and <b>html</b>.\n\n[r]: https://example.com/\n[^1]: The note.\n\n| a |\n|:-:|\n| 1 |\n';
  await fs.writeFile(file, written);
  await page.getByRole('button', { name: 'Outline', exact: true }).click();
  await page.getByRole('button', { name: 'Place Odd one on the board' }).click();
  await page.keyboard.press('Escape');
  await page.locator('.doc-card[data-doc="odd"]').dblclick();
  await page.getByRole('dialog').getByRole('button', { name: 'Edit' }).click();
  await expect(richText(page).locator('h1')).toHaveText('Setext');
  // What it can't show formatted is kept as written, in plain view.
  await expect(richText(page).locator('.md-kept')).toHaveCount(2);
  await expect(richText(page).locator('.md-piece')).toHaveText(['ref', '1', '<b>', '</b>']);
  await richText(page).click();
  await page.waitForTimeout(800);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.waitForTimeout(800);
  expect(await fs.readFile(file, 'utf8')).toBe(written);
});

test('a list with a tag in it opens formatted, the tag in place, and is written back as it was', async ({ page }) => {
  await open(page);
  await fs.mkdir(DOCS, { recursive: true });
  const text = '# Keys\n\n* Press <kbd>K</kbd> to *search*\n* Then wait\n\nLast para.\n';
  await fs.writeFile(`${DOCS}/keys.md`, text);
  await page.getByRole('button', { name: 'Outline', exact: true }).click();
  await page.getByRole('button', { name: /^Place keys on the board/i }).click();
  await page.keyboard.press('Escape');
  await page.locator('.doc-card').dblclick();
  const reader = page.getByRole('dialog');
  await reader.getByRole('button', { name: 'Edit' }).click();
  await expect(richText(page).locator('li em')).toHaveText('search');
  await expect(richText(page).locator('.md-piece')).toHaveText(['<kbd>', '</kbd>']);
  await expect(richText(page).locator('.md-kept')).toHaveCount(0);
  // Another block changed: the list is as it was, byte for byte.
  await richText(page).getByText('Last para.').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' More');
  await expect(reader.locator('.doc-reader-state')).toHaveText('Saved');
  expect(await fs.readFile(`${DOCS}/keys.md`, 'utf8')).toBe(text.replace('Last para.', 'Last para. More'));
  // The list itself changed: its tag stays.
  await richText(page).getByText('Then wait').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' a bit');
  await expect(reader.locator('.doc-reader-state')).toHaveText('Saved');
  expect(await fs.readFile(`${DOCS}/keys.md`, 'utf8')).toContain('- Press <kbd>K</kbd> to *search*\n- Then wait a bit');
});

test('a list with a block of HTML in an item opens formatted, and editing another item leaves the HTML as it was', async ({
  page,
}) => {
  await open(page);
  await fs.mkdir(DOCS, { recursive: true });
  const text =
    '# Release\n\n- Tell *support* first\n- Copy the numbers over\n\n  <details>\n    <summary>Which numbers</summary>\n    The ones from June.\n  </details>\n- Check the links\n- Tell everyone\n';
  await fs.writeFile(`${DOCS}/release.md`, text);
  await page.getByRole('button', { name: 'Outline', exact: true }).click();
  await page.getByRole('button', { name: /^Place release on the board/i }).click();
  await page.keyboard.press('Escape');
  await page.locator('.doc-card').dblclick();
  const reader = page.getByRole('dialog');
  await reader.getByRole('button', { name: 'Edit' }).click();
  await expect(richText(page).locator('li')).toHaveCount(4);
  await expect(richText(page).locator('li em')).toHaveText('support');
  const html = richText(page).locator('li .md-kept');
  await expect(html).toHaveText('<details>\n  <summary>Which numbers</summary>\n  The ones from June.\n</details>', {
    useInnerText: true,
  });
  await expect(html).toHaveAttribute('data-label', 'HTML, kept as written');
  await expect(richText(page).locator('.md-kept')).toHaveCount(1);
  await richText(page).getByText('Check the links').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' twice');
  await expect(reader.locator('.doc-reader-state')).toHaveText('Saved');
  expect(await fs.readFile(`${DOCS}/release.md`, 'utf8')).toBe(text.replace('links', 'links twice'));
  if (process.env.CANVAS_SHOTS) await reader.screenshot({ path: `${process.env.CANVAS_SHOTS}/html-in-a-list.png` });
  // Chosen with a click, it goes whole.
  await html.click();
  await page.keyboard.press('Backspace');
  await expect(reader.locator('.doc-reader-state')).toHaveText('Saved');
  await expect(richText(page).locator('.md-kept')).toHaveCount(0);
  await expect
    .poll(() => fs.readFile(`${DOCS}/release.md`, 'utf8'))
    .toBe('# Release\n\n- Tell *support* first\n- Copy the numbers over\n- Check the links twice\n- Tell everyone\n');
});

test('a list with a footnote in it opens formatted, and editing an item changes only that item in the file', async ({
  page,
}) => {
  await open(page);
  await fs.mkdir(DOCS, { recursive: true });
  const text =
    '# Launch\n\n- Ask *legal* first\n- Copy the numbers[^1] over\n- Read [the plan][plan] and [the brief](https://example.com/brief "Brief")\n- Tell everyone\n\n[^1]: From the *June* report.\n\n[plan]: https://example.com/plan\n';
  await fs.writeFile(`${DOCS}/launch.md`, text);
  await page.getByRole('button', { name: 'Outline', exact: true }).click();
  await page.getByRole('button', { name: /^Place launch on the board/i }).click();
  await page.keyboard.press('Escape');
  await page.locator('.doc-card').dblclick();
  const reader = page.getByRole('dialog');
  await reader.getByRole('button', { name: 'Edit' }).click();
  await expect(richText(page).locator('li')).toHaveCount(4);
  const pieces = richText(page).locator('li .md-piece');
  // The footnote is its number and the reference a link, as the reader draws them; their Markdown is in the title and
  // read out.
  await expect(pieces).toHaveText(['1', 'the plan', '[the brief](https://example.com/brief "Brief")']);
  await expect(pieces.nth(0)).toHaveAttribute('title', 'A footnote, kept as written: [^1]');
  await expect(pieces.nth(0)).toHaveAttribute('role', 'doc-noteref');
  await expect(pieces.nth(0)).toHaveAccessibleName('Footnote 1, written [^1]');
  await expect(pieces.nth(1)).toHaveAttribute('title', 'A reference, kept as written: [the plan][plan]');
  await expect(richText(page).getByRole('link', { name: 'the plan, written [the plan][plan]' })).toBeVisible();
  if (process.env.CANVAS_SHOTS) await reader.screenshot({ path: `${process.env.CANVAS_SHOTS}/footnote-in-editor.png` });
  // Only the definitions are blocks of Markdown.
  await expect(richText(page).locator('.md-kept')).toHaveCount(2);
  await richText(page).getByText('Tell everyone').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' (today)');
  await expect(reader.locator('.doc-reader-state')).toHaveText('Saved');
  const changed = text.replace('Tell everyone', 'Tell everyone (today)');
  expect(await fs.readFile(`${DOCS}/launch.md`, 'utf8')).toBe(changed);
  // Typed right after the footnote's marker, which stays itself, and deleted whole with one Backspace.
  await richText(page).getByText('over').click();
  await page.keyboard.press('End');
  for (let i = 0; i < ' over'.length; i++) await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('!');
  await expect(reader.locator('.doc-reader-state')).toHaveText('Saved');
  await expect.poll(() => fs.readFile(`${DOCS}/launch.md`, 'utf8')).toBe(changed.replace('[^1] over', '[^1]! over'));
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await expect(pieces).toHaveCount(2);
  await expect.poll(() => fs.readFile(`${DOCS}/launch.md`, 'utf8')).toBe(changed.replace('[^1] over', ' over'));
});

test('a list of tasks and plain items with links the canvas doesn’t follow opens formatted, and an item changes alone', async ({
  page,
}) => {
  await open(page);
  await fs.mkdir(DOCS, { recursive: true });
  const text =
    '# Setup\n\n- [ ] Read [the guide](../guide.md)\n- See ![the plan](img/plan.png) first\n- [x] Run [it](javascript:run())\n\n1. [ ] Pack\n2. Ship\n\nLast para.\n';
  await fs.writeFile(`${DOCS}/setup.md`, text);
  await page.getByRole('button', { name: 'Outline', exact: true }).click();
  await page.getByRole('button', { name: /^Place setup on the board/i }).click();
  await page.keyboard.press('Escape');
  await page.locator('.doc-card').dblclick();
  const reader = page.getByRole('dialog');
  await reader.getByRole('button', { name: 'Edit' }).click();
  const rich = richText(page);
  await expect(rich.locator('.md-kept')).toHaveCount(0);
  await expect(rich.locator('li')).toHaveCount(5);
  await expect(rich.locator('li input[type=checkbox]')).toHaveCount(3);
  await expect(rich.locator('.md-piece')).toHaveText([
    '[the guide](../guide.md)',
    '![the plan](img/plan.png)',
    '[it](javascript:run())',
  ]);
  // Nothing in it is a link to press.
  await expect(rich.locator('a')).toHaveCount(0);
  await rich.getByText('Last para.').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' More');
  await expect(reader.locator('.doc-reader-state')).toHaveText('Saved');
  const more = text.replace('Last para.', 'Last para. More');
  expect(await fs.readFile(`${DOCS}/setup.md`, 'utf8')).toBe(more);
  // A plain item typed in stays plain, and Enter after it makes another plain one, moved in under it with Tab.
  await rich.getByText('first').click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Then wait');
  await page.keyboard.press('Tab');
  const waiting = more.replace(' first\n', ' first\n  - Then wait\n');
  await expect.poll(() => fs.readFile(`${DOCS}/setup.md`, 'utf8')).toBe(waiting);
  // The checkbox of a numbered item is one to tick.
  await rich.locator('ol input[type=checkbox]').click();
  await expect.poll(() => fs.readFile(`${DOCS}/setup.md`, 'utf8')).toBe(waiting.replace('1. [ ] Pack', '1. [x] Pack'));
});

test('editing one block formatted rewrites only that block; Source shows the Markdown and back loses nothing', async ({
  page,
}) => {
  await open(page);
  await newDoc(page, 'Round trip');
  const source = await sourceText(page);
  await source.click();
  await page.keyboard.type('Intro *one* here\n\n<div>raw</div>\n\n* kept list');
  await expect(page.getByRole('dialog').locator('.doc-reader-state')).toHaveText('Saved');
  await page.getByRole('dialog').getByRole('button', { name: 'Source' }).click();
  const text = richText(page);
  await expect(text.locator('em')).toHaveText('one');
  await expect(text.locator('.md-kept')).toContainText('<div>raw</div>');
  // Type at the end of the first paragraph.
  await text.locator('p').first().click();
  await page.keyboard.press('End');
  await page.keyboard.type(' and two');
  const saved = await savedAs(page);
  expect(saved).toContain('Intro *one* here and two\n\n<div>raw</div>\n\n* kept list');
  const back = await sourceText(page);
  await expect(back).toHaveValue('Intro *one* here and two\n\n<div>raw</div>\n\n* kept list');
});

test('a remote image in a document is not fetched while writing until it is clicked', async ({ page }) => {
  const asked: string[] = [];
  await page.route('https://images.example/**', (route) => {
    asked.push(route.request().url());
    return route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg"/>',
    });
  });
  await open(page);
  await newDoc(page, 'Pictures');
  const source = await sourceText(page);
  await source.click();
  await page.keyboard.type('Look: ![a cat](https://images.example/cat.svg)');
  await page.getByRole('dialog').getByRole('button', { name: 'Source' }).click();
  const show = richText(page).getByRole('button', { name: /Show image: a cat/ });
  await expect(show).toContainText('from images.example');
  await page.waitForTimeout(500);
  expect(asked).toEqual([]);
  await show.click();
  await expect(richText(page).locator('img[alt="a cat"]')).toHaveAttribute('referrerpolicy', 'no-referrer');
  await expect.poll(() => asked).toEqual(['https://images.example/cat.svg']);
});

test('a link is only ever an http or https address', async ({ page }) => {
  await open(page);
  await newDoc(page, 'Links');
  await page.keyboard.type('site');
  await page.keyboard.press('Shift+Home');
  await page.keyboard.press('ControlOrMeta+k');
  const address = page.getByRole('textbox', { name: 'Link address' });
  await expect(address).toBeFocused();
  await page.keyboard.type('javascript:alert(1)');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('http');
  await address.fill('https://example.com/');
  await page.keyboard.press('Enter');
  await expect(richText(page).locator('a')).toHaveAttribute('href', 'https://example.com/');
  expect(await savedAs(page)).toContain('[site](https://example.com/)');
});

test('formatted writing: checkboxes, nesting with Tab, quotes and code', async ({ page }) => {
  await open(page);
  await newDoc(page, 'More shortcuts');
  const text = richText(page);
  await page.keyboard.type('[ ] call Sam');
  await expect(text.locator('ul[data-type="taskList"] li')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('- outer');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.type('inner');
  await expect(text.locator('ul ul li')).toHaveText('inner');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.type('back out');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('> said');
  await expect(text.locator('blockquote')).toHaveText('said');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('```');
  await page.keyboard.press('Enter');
  await page.keyboard.type('let x = 1;');
  await expect(text.locator('pre')).toHaveText('let x = 1;');
  expect(await savedAs(page)).toContain(
    // A different bullet from the checklist's, so the two lists stay apart.
    '- [ ] call Sam\n\n* outer\n  - inner\n* back out\n\n> said\n\n```\nlet x = 1;\n```',
  );
});

test('Enter in a table cell, at the end of a task and at the end of a quote: the file still saves as shown', async ({
  page,
}) => {
  await open(page);
  await newDoc(page, 'Enter everywhere');
  const source = await sourceText(page);
  await source.click();
  await page.keyboard.type('| a | b |\n| --- | --- |\n| c | d |\n\n- [ ] task\n\n> quote\n\nLast.');
  await expect(page.getByRole('dialog').locator('.doc-reader-state')).toHaveText('Saved');
  await page.getByRole('dialog').getByRole('button', { name: 'Source' }).click();
  const text = richText(page);
  const typeAtEndOf = async (target: ReturnType<Page['locator']>, typed: string) => {
    await target.click();
    await page.keyboard.press('End');
    await page.keyboard.type(typed);
  };
  const last = text.locator(':scope > p').last();

  // Enter in a cell goes to the cell below; in the last row it adds a row. Shift+Enter does nothing.
  await text.locator('th').nth(1).click();
  await page.keyboard.press('End');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('x');
  await expect(text.locator('td').nth(1)).toHaveText('xd');
  await page.keyboard.press('Enter');
  await page.keyboard.type('e');
  await expect(text.locator('tr')).toHaveCount(3);
  await typeAtEndOf(last, ' one');
  let saved = await savedAs(page);
  expect(saved).toContain('| a | b |\n| --- | --- |\n| c | xd |\n|   | e |\n');
  expect(saved).toContain('Last. one');

  // Enter at the end of a task leaves an empty task, which is written as nothing until it has text.
  await typeAtEndOf(text.locator('ul[data-type="taskList"] li').first(), '');
  await page.keyboard.press('Enter');
  await expect(text.locator('ul[data-type="taskList"] li')).toHaveCount(2);
  await typeAtEndOf(last, ' two');
  saved = await savedAs(page);
  expect(saved).toContain('- [ ] task\n\n> quote\n\nLast. one two');

  // Enter at the end of a quote leaves an empty paragraph in it, written as nothing too.
  await typeAtEndOf(text.locator('blockquote p').first(), '');
  await page.keyboard.press('Enter');
  await typeAtEndOf(last, ' three');
  saved = await savedAs(page);
  expect(saved).toContain('- [ ] task\n\n> quote\n\nLast. one two three');
  await expect(page.getByRole('dialog').getByText('Last change not saved')).toHaveCount(0);
});

/** Pastes into the focused editor as a browser would, with these sides of the clipboard. */
async function paste(page: Page, data: Record<string, string>) {
  await richText(page).evaluate((el, d) => {
    const transfer = new DataTransfer();
    for (const [type, value] of Object.entries(d)) transfer.setData(type, value);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }));
  }, data);
}

test('pasting: Markdown becomes formatted, HTML is reduced to what a document can hold', async ({ page }) => {
  const asked: string[] = [];
  await page.route('https://evil.example/**', (route) => {
    asked.push(route.request().url());
    return route.abort();
  });
  await open(page);
  await newDoc(page, 'Pasted');
  await paste(page, { 'text/plain': '## Pasted heading\n\n- one\n- **two**' });
  const text = richText(page);
  await expect(text.locator('h2')).toHaveText('Pasted heading');
  await expect(text.locator('li strong')).toHaveText('two');
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await paste(page, {
    'text/plain': 'x',
    'text/html':
      '<p>Safe <b>bold</b> <a href="javascript:alert(1)">bad</a> <img src="https://evil.example/p.png" onerror="window.__pasted=1" alt="pic"></p><script>window.__pasted=2</script><iframe src="https://evil.example/f"></iframe>',
  });
  await expect(text.getByRole('button', { name: /Show image: pic/ })).toBeVisible();
  const saved = await savedAs(page);
  expect(saved).toContain('## Pasted heading\n\n- one\n- **two**');
  expect(saved).toContain('Safe **bold** bad ![pic](https://evil.example/p.png)');
  expect(saved).not.toMatch(/<script|<iframe|onerror|javascript:/);
  expect(await page.evaluate(() => (window as unknown as { __pasted?: number }).__pasted)).toBeUndefined();
  expect(asked).toEqual([]);
});

test('a file changed by Claude while open and untouched shows in the formatted editor, and undo does not take it back', async ({
  page,
}) => {
  await open(page);
  const slug = await writeDoc(page, 'Live', 'Before');
  await page.locator('.doc-card').dblclick();
  await page.getByRole('dialog').getByRole('button', { name: 'Edit' }).click();
  const text = richText(page);
  await expect(text).toHaveText('Before');
  const client = await claude();
  await client.callTool({
    name: 'write_doc',
    arguments: { slug, text: '---\ntitle: Live\n---\n\n## After\n\n- from Claude' },
  });
  await expect(text.locator('h2')).toHaveText('After');
  await text.click();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(text.locator('li')).toHaveText('from Claude');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(800);
  expect(await fs.readFile(`${DOCS}/${slug}.md`, 'utf8')).toBe('---\ntitle: Live\n---\n\n## After\n\n- from Claude');
  await client.close();
});

test('Tab in the formatted text of a document with a link stays in the document', async ({ page }) => {
  await open(page);
  await writeDoc(page, 'Linked', 'See [the site](https://example.test/) for more.');
  await page.locator('.doc-card').dblclick();
  const reader = page.getByRole('dialog');
  await reader.getByRole('button', { name: 'Edit' }).click();
  await richText(page).click();
  const inside = () =>
    reader.evaluate((el) => el.contains(document.activeElement) && document.activeElement !== document.body);
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('Tab');
    expect(await inside()).toBe(true);
  }
  // Back from the first control goes round to the text, not nowhere.
  const first = reader.locator('button:not([disabled])').first();
  await first.focus();
  await page.keyboard.press('Shift+Tab');
  expect(await inside()).toBe(true);
  await expect(first).not.toBeFocused();
});

test('Claude renames a document, and its card follows', async ({ page }) => {
  await open(page);
  const slug = await writeDoc(page, 'Untitled thing', 'Words to keep');
  const client = await claude();
  const res = (await client.callTool({
    name: 'rename_doc',
    arguments: { slug, title: 'Pricing brief' },
  })) as { content: { text: string }[] };
  expect(JSON.parse(res.content[0].text)).toMatchObject({ slug: 'pricing-brief', renamed: true });
  await expect(page.locator('.doc-card[data-doc="pricing-brief"] .md')).toHaveText('Words to keep');
  await expect(page.locator(`.doc-card[data-doc="${slug}"]`)).toHaveCount(0);
  await client.close();
});

test('a link to a heading scrolls the open document to it, and leaves the address alone', async ({ page }) => {
  await open(page);
  const client = await claude();
  const filler = Array.from({ length: 40 }, (_, i) => `Line ${i}.`).join('\n\n');
  await client.callTool({
    name: 'write_doc',
    arguments: { title: 'Long one', text: `[Jump to the end](#the-end)\n\n${filler}\n\n## The end\n\nDone.` },
  });
  await page.locator('.doc-card').dblclick();
  const reader = page.getByRole('dialog');
  const heading = reader.getByRole('heading', { name: 'The end' });
  await expect(heading).not.toBeInViewport();
  const before = page.url();
  await reader.getByRole('link', { name: 'Jump to the end' }).click();
  await expect(heading).toBeInViewport();
  expect(page.url()).toBe(before);
  await client.close();
});

test('a long document shows formatted to its end on a page too slow to read it in time', async ({ page }) => {
  await open(page);
  const client = await claude();
  const sections = Array.from(
    { length: 400 },
    (_, i) => `## Part ${i}\n\n- **Item** ${i} with \`code\` &copy; and _more_ text`,
  );
  await client.callTool({
    name: 'write_doc',
    arguments: { title: 'Long one', text: `${sections.join('\n\n')}\n\n## The end\n\nDone **here**.` },
  });
  await expect(page.locator('.doc-card')).toHaveCount(1);
  // A slow device, by its clock: the page's time to parse is up after the first part of the document.
  await spendClock(page);
  await page.locator('.doc-card').dblclick();
  const reader = page.getByRole('dialog');
  await expect(reader.getByRole('heading', { name: 'The end' })).toHaveCount(1);
  await expect(reader.locator('strong').last()).toHaveText('here');
  await expect(reader.locator('li').last()).toHaveText('Item 399 with code © and more text');
  await expect(reader).not.toContainText('without formatting');
  await client.close();
});

test('a document near the longest there may be reads to its end and is edited formatted, and typing changes only its line', async ({
  page,
}) => {
  test.slow();
  await open(page);
  const client = await claude();
  const items = (part: number) =>
    Array.from({ length: 11 }, (_, i) => `- *a* **b** \`c\` ~~d~~ ${part}.${i}`).join('\n');
  const text = `${Array.from({ length: 620 }, (_, i) => `## Part ${i}\n\n${items(i)}`).join('\n\n')}\n\nThe end.\n`;
  expect(text.length).toBeGreaterThan(190_000);
  await client.callTool({ name: 'write_doc', arguments: { title: 'Everything', text } });
  await expect(page.locator('.doc-card')).toHaveCount(1);
  await page.locator('.doc-card').dblclick();
  const reader = page.getByRole('dialog');
  await expect(reader).toContainText('The end.', { timeout: 30_000 });
  await expect(reader.locator('li')).toHaveCount(6820);
  await reader.getByRole('button', { name: 'Edit' }).click();
  await expect(richText(page).locator('li')).toHaveCount(6820, { timeout: 30_000 });
  await expect(richText(page).locator('.md-kept')).toHaveCount(0);
  await richText(page).getByText('The end.').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' Really.');
  await expect(richText(page)).toContainText('The end. Really.');
  const file = `${DOCS}/everything.md`;
  await expect.poll(() => fs.readFile(file, 'utf8')).toContain('The end. Really.');
  expect(await fs.readFile(file, 'utf8')).toContain(text.replace('The end.', 'The end. Really.').trim());
  await client.close();
});

test('a footnote shows at the foot of the document, and its marker and note link to each other', async ({ page }) => {
  await open(page);
  const client = await claude();
  const filler = Array.from({ length: 40 }, (_, i) => `Line ${i}.`).join('\n\n');
  await client.callTool({
    name: 'write_doc',
    arguments: { title: 'Cited', text: `A claim[^src].\n\n${filler}\n\n[^src]: Where it comes from.` },
  });
  await page.locator('.doc-card').dblclick();
  const reader = page.getByRole('dialog');
  const note = reader.locator('.md-notes li');
  await expect(note).toContainText('Where it comes from.');
  await expect(note).not.toBeInViewport();
  await reader.getByRole('link', { name: 'Footnote 1', exact: true }).click();
  await expect(note).toBeInViewport();
  await note.getByRole('link', { name: /Back to where footnote 1/ }).click();
  await expect(reader.getByRole('link', { name: 'Footnote 1', exact: true })).toBeInViewport();
  await client.close();
});

test('an image of the project in a document is drawn, and one outside the project is not', async ({ page }) => {
  await open(page);
  // A 1 x 1 PNG, beside the documents, which the test removes with them.
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  await fs.mkdir(DOCS, { recursive: true });
  await fs.writeFile(`${DOCS}/shot.png`, Buffer.from(png, 'base64'));
  const client = await claude();
  await client.callTool({
    name: 'write_doc',
    arguments: { title: 'Pictured', text: 'Here ![the shot](.canvas/docs/shot.png) and ![away](../outside.png).' },
  });
  // Picked from the outline, which flies the card clear of the toolbar, wherever it was placed.
  await expect(page.locator('.doc-card[data-doc="pictured"]')).not.toHaveClass(/is-missing/);
  await page.keyboard.press('o');
  await page.getByRole('option', { name: /^Document, Pictured/ }).click();
  await page.locator('.doc-card[data-doc="pictured"]').dblclick();
  const reader = page.getByRole('dialog');
  const shot = reader.locator('.md img[alt="the shot"]');
  await expect(shot).toBeVisible();
  expect(await shot.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
  await expect(reader.locator('.md')).toContainText('and away.');
  await expect(reader.locator('.md img')).toHaveCount(1);
  await client.close();
});

test('a table gets a column added, one aligned and one deleted from the toolbar, and is written as a table', async ({
  page,
}) => {
  await open(page);
  const client = await claude();
  await client.callTool({
    name: 'write_doc',
    arguments: { title: 'Grid', text: '| a | b |\n| --- | --- |\n| c | d |\n' },
  });
  await expect(page.locator('.doc-card[data-doc="grid"]')).not.toHaveClass(/is-missing/);
  await page.keyboard.press('o');
  await page.getByRole('option', { name: /^Document, Grid/ }).click();
  await page.locator('.doc-card[data-doc="grid"]').dblclick();
  const reader = page.getByRole('dialog');
  await reader.getByRole('button', { name: 'Edit' }).click();

  const tools = reader.getByRole('toolbar', { name: 'Formatting' });
  // The table's buttons are there only with the caret in a table.
  await expect(tools.getByRole('button', { name: 'Add column' })).toHaveCount(0);
  await richText(page).locator('td', { hasText: 'c' }).click();
  await tools.getByRole('button', { name: 'Add column' }).click();
  await tools.getByRole('button', { name: 'Align column right' }).click();
  await expect(tools.getByRole('button', { name: 'Align column right' })).toHaveAttribute('aria-pressed', 'true');
  await richText(page).locator('td', { hasText: 'd' }).click();
  await tools.getByRole('button', { name: 'Align column center' }).click();
  await richText(page).locator('th', { hasText: 'b' }).click();
  await tools.getByRole('button', { name: 'Delete column' }).click();
  await expect(reader.locator('.doc-reader-state')).toHaveText('Saved');

  const source = await sourceText(page);
  await expect(source).toHaveValue(/\| a \| {3}\|\n\| --: \| --- \|\n\| c \| {3}\|/);
  await client.close();
});

test('a table row is deleted from the toolbar, except the head row and the last row', async ({ page }) => {
  await open(page);
  const client = await claude();
  await client.callTool({
    name: 'write_doc',
    arguments: { title: 'Rows', text: '| a | b |\n| --- | --- |\n| c | d |\n| e | f |\n' },
  });
  await expect(page.locator('.doc-card[data-doc="rows"]')).not.toHaveClass(/is-missing/);
  await page.keyboard.press('o');
  await page.getByRole('option', { name: /^Document, Rows/ }).click();
  await page.locator('.doc-card[data-doc="rows"]').dblclick();
  const reader = page.getByRole('dialog');
  await reader.getByRole('button', { name: 'Edit' }).click();

  const tools = reader.getByRole('toolbar', { name: 'Formatting' });
  const deleteRow = tools.getByRole('button', { name: 'Delete row' });
  await richText(page).locator('th', { hasText: 'a' }).click();
  await expect(deleteRow).toBeDisabled();
  await richText(page).locator('td', { hasText: 'c' }).click();
  await expect(deleteRow).toBeEnabled();
  await deleteRow.click();
  await expect(reader.locator('.doc-reader-state')).toHaveText('Saved');
  await richText(page).locator('td', { hasText: 'e' }).click();
  await expect(deleteRow).toBeDisabled();

  await expect(await sourceText(page)).toHaveValue(/\| a \| b \|\n\| --- \| --- \|\n\| e \| f \|/);
  await client.close();
});

test('a table row and a column are moved from the toolbar by keyboard, and the head row stays the head', async ({
  page,
}) => {
  await open(page);
  const client = await claude();
  await client.callTool({
    name: 'write_doc',
    arguments: { title: 'Moves', text: '| a | b | c |\n| --- | :-: | --: |\n| d | e | f |\n| g | h | i |\n' },
  });
  await expect(page.locator('.doc-card[data-doc="moves"]')).not.toHaveClass(/is-missing/);
  await page.keyboard.press('o');
  await page.getByRole('option', { name: /^Document, Moves/ }).click();
  await page.locator('.doc-card[data-doc="moves"]').dblclick();
  const reader = page.getByRole('dialog');
  await reader.getByRole('button', { name: 'Edit' }).click();

  const tools = reader.getByRole('toolbar', { name: 'Formatting' });
  const button = (name: string) => tools.getByRole('button', { name });
  await richText(page).locator('th', { hasText: 'a' }).click();
  await expect(button('Move row up')).toBeDisabled();
  await expect(button('Move row down')).toBeDisabled();
  await expect(button('Move column left')).toBeDisabled();
  await expect(button('Move column right')).toBeEnabled();

  // From the keyboard: the toolbar is one Tab stop, and the arrow keys go along it.
  await richText(page).locator('td', { hasText: 'd' }).click();
  await button('Move row down').focus();
  await page.keyboard.press('Enter');
  await expect(button('Move row down')).toBeDisabled();
  await expect(richText(page).locator('tr').nth(2).locator('td').first()).toHaveText('d');
  await expect(richText(page)).toBeFocused();
  await button('Move column right').focus();
  await page.keyboard.press('Space');
  await expect(reader.locator('.doc-reader-state')).toHaveText('Saved');

  await expect(await sourceText(page)).toHaveValue(
    /\| b \| a \| c \|\n\| :-: \| --- \| --: \|\n\| h \| g \| i \|\n\| e \| d \| f \|/,
  );
  await client.close();
});

test('a table row and a column are dragged by their grips to a new place, in one step, and Esc puts it back', async ({
  page,
}) => {
  await open(page);
  const client = await claude();
  await client.callTool({
    name: 'write_doc',
    arguments: {
      title: 'Drags',
      text: '| a | b | c |\n| --- | :-: | --: |\n| d | e | f |\n| g | h | i |\n| j | k | l |\n',
    },
  });
  await expect(page.locator('.doc-card[data-doc="drags"]')).not.toHaveClass(/is-missing/);
  await page.keyboard.press('o');
  await page.getByRole('option', { name: /^Document, Drags/ }).click();
  await page.locator('.doc-card[data-doc="drags"]').dblclick();
  const reader = page.getByRole('dialog');
  await reader.getByRole('button', { name: 'Edit' }).click();
  const cell = (text: string) => richText(page).locator('td, th', { hasText: new RegExp(`^${text}$`) });
  const centre = async (selector: string) => {
    const box = await page.locator(selector).boundingBox();
    if (!box) throw new Error(`${selector} isn't on screen`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const rowOf = (text: string) =>
    richText(page)
      .locator('tr')
      .filter({ has: page.locator('td', { hasText: new RegExp(`^${text}$`) }) });

  // The head row has no grip: nothing moves above it.
  await cell('a').click();
  await expect(page.locator('.table-grip-row')).toHaveCount(0);

  // A drag that is let go over the last row puts the row there.
  await cell('d').click();
  const grip = await centre('.table-grip-row');
  const target = await rowOf('j').boundingBox();
  if (!target) throw new Error('no last row');
  await page.mouse.move(grip.x, grip.y);
  await page.mouse.down();
  await page.mouse.move(grip.x, target.y + target.height / 2, { steps: 6 });
  await expect(page.locator('.table-drop-row')).toBeVisible();
  await page.mouse.up();
  await expect(richText(page).locator('tr').nth(1).locator('td').first()).toHaveText('g');
  await expect(richText(page).locator('tr').nth(2).locator('td').first()).toHaveText('j');
  await expect(richText(page).locator('tr').nth(3).locator('td').first()).toHaveText('d');

  // One step of undo puts it back.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(richText(page).locator('tr').nth(1).locator('td').first()).toHaveText('d');

  // Esc in a drag leaves it where it was, and keeps the document open.
  await cell('g').click();
  const again = await centre('.table-grip-row');
  const last = await rowOf('j').boundingBox();
  if (!last) throw new Error('no last row');
  await page.mouse.move(again.x, again.y);
  await page.mouse.down();
  await page.mouse.move(again.x, last.y + last.height / 2, { steps: 6 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(reader).toBeVisible();
  await expect(richText(page).locator('tr').nth(2).locator('td').first()).toHaveText('g');
  await expect(page.locator('.table-drop-row')).toHaveCount(0);

  // A column is dragged by the grip above it, its head and alignment with it.
  await cell('a').click();
  const top = await centre('.table-grip-col');
  const lastHead = await cell('c').boundingBox();
  if (!lastHead) throw new Error('no last column');
  await page.mouse.move(top.x, top.y);
  await page.mouse.down();
  await page.mouse.move(lastHead.x + lastHead.width / 2, top.y, { steps: 6 });
  await page.mouse.up();
  await expect(reader.locator('.doc-reader-state')).toHaveText('Saved');
  await expect(await sourceText(page)).toHaveValue(/\| b \| c \| a \|\n\| :-: \| --: \| --- \|\n\| e \| f \| d \|/);
  await client.close();
});

test('a document and the note Claude adds about it are one step to undo', async ({ page }) => {
  await open(page);
  const client = await claude();
  await client.callTool({ name: 'write_doc', arguments: { title: 'Pair', text: 'Written first.' } });
  await expect(page.locator('.doc-card[data-doc="pair"]')).not.toHaveClass(/is-missing/);
  // Longer than the pause that ends a step (400 ms), shorter than the window Claude's changes share.
  await page.waitForTimeout(900);
  await client.callTool({ name: 'add_note', arguments: { text: 'About the pair', near: { doc: 'pair' } } });
  await expect(page.locator('.note')).toHaveCount(1);
  await page.waitForTimeout(900);

  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.note')).toHaveCount(0);
  await expect(page.locator('.doc-card[data-doc="pair"]')).toHaveCount(0);
  await client.close();
});

test('a document Claude makes gets one card, with two tabs open', async ({ page, context, request }) => {
  const saved = async () => (await request.get('/__canvas/api/board/saved')).json();
  await open(page);
  const other = await context.newPage();
  await open(other);

  const client = await claude();
  await client.callTool({ name: 'write_doc', arguments: { title: 'Shared brief', text: 'Two tabs, one card.' } });
  const cards = async () => (await page.locator('.doc-card').count()) + (await other.locator('.doc-card').count());
  await expect.poll(cards).toBe(1);
  await expect.poll(async () => ((await saved())?.docs ?? []).length).toBe(1);

  // Neither tab was left with a card of its own to save over the other's.
  await expect(page.getByRole('alert').filter({ hasText: 'saved somewhere else' })).toHaveCount(0);
  await expect(other.getByRole('alert').filter({ hasText: 'saved somewhere else' })).toHaveCount(0);
  await page.reload();
  await other.reload();
  await expect(page.locator('.doc-card[data-doc="shared-brief"]')).toHaveCount(1);
  await expect(other.locator('.doc-card[data-doc="shared-brief"]')).toHaveCount(1);
  expect((await saved()).docs).toHaveLength(1);
  await client.close();
});

test('the outline says when the project holds more documents than the canvas lists', async ({ page }) => {
  await fs.mkdir(DOCS, { recursive: true });
  const names = Array.from({ length: 203 }, (_, i) => `doc-${String(i).padStart(3, '0')}`);
  await Promise.all(names.map((n) => fs.writeFile(`${DOCS}/${n}.md`, `Document ${n}.`)));
  await open(page);
  await page.getByRole('button', { name: 'Outline', exact: true }).click();
  await expect(page.locator('.outline-notice')).toContainText('lists 200 documents');
  await expect(page.locator('.outline-notice')).toContainText('3 more documents in .canvas/docs/');

  // Taking them away takes the notice with them.
  await Promise.all(names.slice(0, 5).map((n) => fs.rm(`${DOCS}/${n}.md`)));
  await expect(page.locator('.outline-notice')).toHaveCount(0);
});

/** Right-click a document's card and choose Duplicate. */
async function duplicateDoc(page: Page, slug: string) {
  await page.locator(`.doc-card[data-doc="${slug}"] .doc-card-title`).click({ button: 'right' });
  const menu = page.getByRole('menu', { name: 'Document', exact: true });
  await menu.getByRole('menuitem', { name: 'Duplicate', exact: true }).click();
}

test('Duplicate on a document’s card makes a new file with its own card beside it; undo takes the card, not the file', async ({
  page,
}) => {
  await open(page);
  await fs.mkdir(DOCS, { recursive: true });
  await fs.writeFile(`${DOCS}/brief.md`, '---\ntitle: Brief\nabout: /\nowner: design\n---\n\n# Goals\n\n- One\n');
  await page.getByRole('button', { name: 'Outline', exact: true }).click();
  await page.getByRole('button', { name: 'Place Brief on the board' }).click();
  await page.getByRole('button', { name: 'Close the outline' }).click();
  await expect(page.locator('.doc-card')).toHaveCount(1);
  await page.waitForTimeout(500); // a pause ends the step before, for undo

  await duplicateDoc(page, 'brief');
  const copy = page.locator('.doc-card[data-doc="brief-copy"]');
  await expect(copy.locator('.doc-card-title')).toHaveText('Brief (copy)');
  await expect(copy.locator('.md li')).toHaveText('One');
  await expect(copy).toHaveClass(/is-selected/);
  const file = await fs.readFile(`${DOCS}/brief-copy.md`, 'utf8');
  expect(file).toBe('---\ntitle: Brief (copy)\nabout: /\nowner: design\n---\n\n# Goals\n\n- One\n');
  expect(await fs.readFile(`${DOCS}/brief.md`, 'utf8')).toContain('title: Brief\n');
  // Beside the original, over nothing.
  const [a, b] = await Promise.all([page.locator('.doc-card[data-doc="brief"]').boundingBox(), copy.boundingBox()]);
  if (!a || !b) throw new Error('no cards');
  expect(b.x >= a.x + a.width || b.y >= a.y + a.height).toBe(true);

  // One step: the copy's card goes and the original's stays, and the file is still there, as a new document's is.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(copy).toHaveCount(0);
  await expect(page.locator('.doc-card')).toHaveCount(1);
  expect(await fs.readFile(`${DOCS}/brief-copy.md`, 'utf8')).toBe(file);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(copy).toHaveCount(1);

  // Another gets a name of its own.
  await duplicateDoc(page, 'brief');
  await expect(page.locator('.doc-card[data-doc="brief-copy-2"] .doc-card-title')).toHaveText('Brief (copy) 2');
});

test('the copy of a document hidden from AI is hidden from the start, and stays so when its card is undone', async ({
  page,
}) => {
  await open(page);
  const slug = await writeDoc(page, 'Private brief', 'Not for Claude.');
  await page.locator('.doc-card .doc-card-hide').click();
  await expect(page.locator('.doc-card .doc-card-hide input')).toBeChecked();
  await page.waitForTimeout(500); // a pause ends the step before, for undo
  // The board's saves are held up: what keeps the copy from Claude can't wait for one.
  await page.route('**/api/board/saved', async (route) => {
    if (route.request().method() === 'POST') await new Promise((done) => setTimeout(done, 1500));
    await route.continue();
  });

  const client = await claude();
  const listed = async () =>
    JSON.stringify(((await client.callTool({ name: 'list_docs', arguments: {} })) as { content: unknown }).content);
  await duplicateDoc(page, slug);
  await expect.poll(() => fs.readdir(DOCS)).toContain('private-brief-copy.md');
  expect(await listed()).not.toContain('private-brief');
  const copy = page.locator('.doc-card[data-doc="private-brief-copy"]');
  await expect(copy.locator('.doc-card-hide input')).toBeChecked();
  await page.waitForTimeout(2500); // the save has gone through
  expect(await listed()).not.toContain('private-brief');

  await page.keyboard.press('ControlOrMeta+z');
  await expect(copy).toHaveCount(0);
  await page.waitForTimeout(2500);
  expect(await listed()).not.toContain('private-brief');
  await client.close();
});

test('the Task item button turns the one item at the caret into a checkbox and back', async ({ page }) => {
  await open(page);
  await newDoc(page, 'One task');
  const text = richText(page);
  const button = page.getByRole('toolbar', { name: 'Formatting' }).getByRole('button', { name: 'Task item' });
  await page.keyboard.type('Intro.');
  await page.keyboard.press('Enter');
  // Outside a list there is no item to turn.
  await expect(button).toBeDisabled();
  await page.keyboard.type('- pack');
  await page.keyboard.press('Enter');
  await page.keyboard.type('ship');
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(text.locator('li input[type=checkbox]')).toHaveCount(1);
  expect(await savedAs(page)).toContain('- pack\n- [ ] ship');
  if (process.env.CANVAS_SHOTS)
    await page.getByRole('dialog').screenshot({ path: `${process.env.CANVAS_SHOTS}/task-item-button.png` });
  // The caret stayed in the item: typing goes on in it, and the button turns it back.
  await text.locator('li').nth(1).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' it');
  await button.click();
  await expect(text.locator('li input[type=checkbox]')).toHaveCount(0);
  expect(await savedAs(page)).toContain('- pack\n- ship it');
});
