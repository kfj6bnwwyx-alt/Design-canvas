// A comment on a document as a whole: left on its card with the Comment tool, following it as it moves or is renamed.
import fs from 'node:fs/promises';
import {
  addFromMenu,
  clearBoardBeforeEach,
  clearComments,
  connectClaude,
  dragTo,
  middle,
  open,
  showComments,
} from './helpers.ts';
import { expect, type Locator, type Page, test } from './test.ts';

clearBoardBeforeEach();

const DOCS = process.env.CANVAS_E2E_DOCS ?? 'fixtures/vite-react/.canvas/docs';
test.afterEach(async ({ page }) => {
  await clearComments(page);
  await fs.rm(DOCS, { recursive: true, force: true });
});

/** A card for a new document called Pricing. */
async function addDoc(page: Page) {
  await addFromMenu(page, 'Doc');
  const reader = page.getByRole('dialog');
  await expect(reader.getByRole('textbox', { name: 'Title' })).toBeFocused();
  await page.keyboard.type('Pricing');
  await page.keyboard.press('Enter');
  await expect(reader.locator('.doc-reader-file')).toHaveText('.canvas/docs/pricing.md');
  await page.keyboard.press('Escape');
  await expect(reader).toHaveCount(0);
  await expect(page.locator('.doc-card')).toHaveAttribute('data-doc', 'pricing');
}

/** The thread's pin, not the one a comment being written has. */
const thePin = (page: Page) => page.locator('.comment-pin:not(.is-draft)');

/** How far the pin is from the card's top right corner, on screen. */
async function pinFromCard(page: Page) {
  const card = await page.locator('.doc-card').boundingBox();
  const pin = await thePin(page).boundingBox();
  if (!card || !pin) throw new Error('no card or pin');
  return { x: card.x + card.width - pin.x, y: card.y - pin.y, at: pin };
}

test('a comment left on a document card follows it, survives a rename and is Claude’s to read unless hidden', async ({
  page,
}) => {
  await open(page);
  await clearComments(page);
  await addDoc(page);
  const card = page.locator('.doc-card');

  await page.keyboard.press('c');
  await card.locator('.doc-card-preview').click();
  await page.getByRole('textbox', { name: 'Comment' }).fill('Prices are out of date');
  await page.keyboard.press('ControlOrMeta+Enter');

  const listed = page.getByRole('region', { name: 'Comments' }).getByRole('button', { name: /Prices are out of date/ });
  await expect(listed).toContainText('Document · pricing');
  const pin = thePin(page);
  await expect(pin).toBeVisible();

  // Moved, the pin goes with the card. Measured with the thread closed: an open one's pin is drawn larger.
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await expect(page.locator('.comment-pin.is-selected')).toHaveCount(0);
  // Leaving the Comment tool leaves the threads too: not looked for again until the panel has turned back.
  await expect(page.getByRole('tab', { name: 'Controls' })).toHaveAttribute('aria-selected', 'true');
  await showComments(page);
  const before = await pinFromCard(page);
  const from = await middle(page, '.doc-card .doc-card-head');
  await dragTo(page, from, { x: from.x - 150, y: from.y + 90 });
  // Within a pixel: the two boxes are each snapped to the screen's pixels.
  await expect
    .poll(async () => {
      const now = await pinFromCard(page);
      const off = Math.max(Math.abs(now.x - before.x), Math.abs(now.y - before.y));
      return { moved: now.at.x !== before.at.x, follows: off <= 1 };
    })
    .toEqual({ moved: true, follows: true });

  const claude = await connectClaude();
  const threads = async () => {
    const r = await claude.callTool({ name: 'list_comments', arguments: {} });
    return JSON.parse((r.content as { text: string }[])[0].text).threads;
  };
  await expect.poll(threads).toMatchObject([{ anchor: { kind: 'doc', document: 'pricing' } }]);

  // Renamed, the thread goes with the file.
  await claude.callTool({ name: 'rename_doc', arguments: { slug: 'pricing', title: 'Plans' } });
  await expect(card).toHaveAttribute('data-doc', 'plans');
  await expect(listed).toContainText('Document · plans');
  await expect(pin).toBeVisible();
  await expect.poll(threads).toMatchObject([{ anchor: { kind: 'doc', document: 'plans' } }]);

  // Hidden from Claude, its thread is too, and Claude can't be asked about it.
  await card.getByRole('checkbox', { name: 'Hide from AI' }).check();
  await expect.poll(threads).toEqual([]);
  await listed.click();
  const thread = page.getByRole('region', { name: 'Thread' });
  await thread.getByRole('button', { name: 'Ask Claude' }).click();
  await expect(thread.getByRole('alert')).toContainText('hidden from Claude');
});

/** Opens the document's card, to read. */
async function openToRead(page: Page) {
  await page.locator('.doc-card .doc-card-preview').dblclick();
  const reader = page.getByRole('dialog', { name: 'Pricing' });
  await reader.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(reader.locator('.doc-reader-heading')).toHaveText('Pricing');
  return reader;
}

/** Tab until the control has the focus, never leaving the dialog. */
async function tabTo(page: Page, reader: Locator, control: Locator) {
  await expect(async () => {
    await page.keyboard.press('Tab');
    await expect(reader.locator(':focus')).toHaveCount(1);
    await expect(control).toBeFocused({ timeout: 50 });
  }).toPass();
}

test('a document is commented on while it is open, and its comments are listed beside it', async ({ page }) => {
  await open(page);
  await clearComments(page);
  await addDoc(page);
  const reader = await openToRead(page);
  const add = reader.getByRole('button', { name: 'Comment', exact: true });
  const field = reader.getByRole('textbox', { name: 'Comment' });

  // By the keyboard alone, inside the dialog.
  await tabTo(page, reader, add);
  await page.keyboard.press('Enter');
  await expect(field).toBeFocused();
  // Esc closes the box, not the document.
  await page.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
  await expect(add).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.type('Prices are out of date');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(add).toBeFocused();
  await expect(field).toHaveCount(0);

  // Said to a screen reader, not shown.
  const said = await reader.getByRole('status').filter({ hasText: 'Comment posted' }).boundingBox();
  expect(said?.width).toBeLessThanOrEqual(1);
  const count = reader.getByRole('button', { name: '1 comment' });
  await expect(count).toBeVisible();
  await tabTo(page, reader, count);
  await page.keyboard.press('Enter');
  const panel = page.getByRole('region', { name: 'Comments' });
  await expect(panel.getByRole('checkbox', { name: 'Only on the document Pricing' })).toBeFocused();
  await expect(panel.getByRole('button', { name: /Prices are out of date/ })).toContainText('Document · pricing');
  await expect(reader).toBeVisible();
  // The board's keys still do nothing behind the document: C would take up the Comment tool.
  await page.keyboard.press('c');
  await expect(page.locator('.stage.is-comment')).toHaveCount(0);
});

test('only the open document’s threads are listed until all of them are asked for', async ({ page }) => {
  await open(page);
  await clearComments(page);
  await addDoc(page);
  await page.request.post('/__canvas/api/comments', {
    data: { anchor: { kind: 'canvas', x: 5, y: 5 }, body: 'On the board' },
  });
  await page.request.post('/__canvas/api/comments', {
    data: { anchor: { kind: 'doc', slug: 'pricing' }, body: 'On the document' },
  });
  const reader = await openToRead(page);
  await reader.getByRole('button', { name: '1 comment' }).click();
  const threads = page.getByRole('region', { name: 'Comments' }).locator('.thread-list > li');
  await expect(threads).toHaveCount(1);
  await expect(threads).toContainText('On the document');
  await page.keyboard.press('Space');
  await expect(threads).toHaveCount(2);
  await expect(page.getByRole('checkbox', { name: /Only this page/ })).toBeFocused();
});

test('closing the document asks first when a comment is typed and not posted', async ({ page }) => {
  await open(page);
  await clearComments(page);
  await addDoc(page);
  const reader = await openToRead(page);
  await reader.getByRole('button', { name: 'Comment', exact: true }).click();
  await reader.getByRole('textbox', { name: 'Comment' }).fill('Half a thought');
  page.once('dialog', (d) => d.dismiss());
  await reader.getByRole('button', { name: 'Close' }).click();
  await expect(reader.getByRole('textbox', { name: 'Comment' })).toHaveValue('Half a thought');
  page.once('dialog', (d) => d.accept());
  await reader.getByRole('button', { name: 'Close' }).click();
  await expect(reader).toHaveCount(0);
});

test('a comment left in an open document hidden from AI never asks Claude', async ({ page }) => {
  await open(page);
  await clearComments(page);
  await addDoc(page);
  await page.locator('.doc-card').getByRole('checkbox', { name: 'Hide from AI' }).check();
  const reader = await openToRead(page);
  await reader.getByRole('button', { name: 'Comment', exact: true }).click();
  await page.keyboard.type('@Cl');
  await expect(reader.locator('.mention-options')).toHaveCount(0);
  await page.keyboard.type('aude is this right?');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(reader.getByRole('button', { name: '1 comment' })).toBeVisible();
  const { threads } = await (await page.request.get('/__canvas/api/comments')).json();
  expect(threads[0].askedClaude).toBeUndefined();
  const claude = await connectClaude();
  // The board says the document is hidden a moment after the box is ticked, when its save lands.
  await expect
    .poll(async () => {
      const listed = await claude.callTool({ name: 'list_comments', arguments: {} });
      return JSON.parse((listed.content as { text: string }[])[0].text).threads;
    })
    .toEqual([]);
});

test('text selected in an open document is quoted into the comment started there', async ({ page }) => {
  await open(page);
  await clearComments(page);
  await addDoc(page);
  await fs.writeFile(`${DOCS}/pricing.md`, 'The Team plan is twelve a month.\n\nAsk @Claude about yearly plans.\n');
  await page.locator('.doc-card').dblclick();
  const reader = page.getByRole('dialog');
  await expect(reader.locator('.doc-reader-page')).toContainText('yearly plans');
  const box = reader.getByRole('textbox', { name: 'Comment' });
  const comment = reader.getByRole('button', { name: 'Comment', exact: true });

  // With nothing selected the box is empty.
  await comment.click();
  await expect(box).toHaveValue('');
  await comment.click();

  await reader.locator('.doc-reader-page p').last().selectText();
  await comment.click();
  // The `@` is escaped, so a quoted name neither asks Claude nor tells anyone.
  await expect(box).toHaveValue('> Ask \\@Claude about yearly plans.\n\n');
  await page.keyboard.type('Which ones?');
  await expect(box).toHaveValue('> Ask \\@Claude about yearly plans.\n\nWhich ones?');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(reader.locator('.doc-comments-count')).toHaveText('1 comment');
});
