// A comment on a document as a whole: left on its card with the Comment tool, following it as it moves or is renamed.
import fs from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { addFromMenu, clearBoardBeforeEach, clearComments, connectClaude, dragTo, middle, open } from './helpers.ts';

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
