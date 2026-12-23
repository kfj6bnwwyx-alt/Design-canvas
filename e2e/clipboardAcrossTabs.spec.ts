import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, open } from './helpers.ts';

clearBoardBeforeEach();

// ⌘C writes the board's copy to the system clipboard (the browser's own copy event), and ⌘V reads it back: in another tab
// of the same canvas, and after a reload. Plain text on the clipboard pastes what the tab copied, as it always did.

const OTHER_PROJECT = "That screen was copied in another project's canvas, so it can't be pasted here.";

/** A note written on the board and left selected. */
async function noteWith(page: Page, words: string) {
  await page.keyboard.press('n');
  await page.keyboard.type(words);
  await page.keyboard.press('Escape');
  await page.locator('.note').last().click();
}

/** What a paste of a made-up clipboard does: the event the browser sends, with the data a copy elsewhere left. */
const pasteOf = (page: Page, data: Record<string, string>) =>
  page.evaluate((d) => {
    const dt = new DataTransfer();
    for (const [type, value] of Object.entries(d)) dt.setData(type, value);
    (document.activeElement ?? document.body).dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }),
    );
  }, data);

test('a note copied in one tab is pasted in another, and after a reload', async ({ page, context }) => {
  await open(page);
  await noteWith(page, 'Across tabs');
  await page.keyboard.press('ControlOrMeta+c');

  const other = await context.newPage();
  await open(other);
  // The note itself reaches the other tab by the saved board, so a paste there makes the second.
  await expect(other.locator('.note')).toHaveCount(1);
  await other.bringToFront();
  await other.mouse.move(400, 400);
  await other.keyboard.press('ControlOrMeta+v');
  await expect(other.locator('.note')).toHaveCount(2);
  await expect(other.locator('.note p').nth(1)).toHaveText('Across tabs');

  // The tab that copied is reloaded, which forgets what its own memory held: the clipboard still has it.
  await page.bringToFront();
  await page.reload();
  await expect(page.locator('.note')).toHaveCount(2);
  await page.mouse.move(600, 500);
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.locator('.note')).toHaveCount(3);
  await expect(page.locator('.note p').last()).toHaveText('Across tabs');
});

test('a screen copied in another project is refused with a line, and plain text pastes what this tab copied', async ({
  page,
}) => {
  await open(page);
  const foreign = JSON.stringify({
    canvas: 'clip',
    version: 1,
    project: 'another0project00',
    kind: 'frame',
    frame: { id: 'f_far', path: '/elsewhere', device: 'Laptop', x: 0, y: 0 },
    size: { width: 1280, height: 800 },
  });
  await pasteOf(page, { 'application/x-canvas-clip': foreign });
  await expect(page.locator('.app-down')).toContainText(OTHER_PROJECT);
  await expect(page.locator('.device')).toHaveCount(1);

  // Words from anywhere else paste what this tab copied, if it did, and nothing if it didn't.
  await pasteOf(page, { 'text/plain': 'just some words' });
  await expect(page.locator('.device')).toHaveCount(1);
  await page.locator('.device-label').first().click();
  await page.keyboard.press('ControlOrMeta+c');
  await pasteOf(page, { 'text/plain': 'just some words' });
  await expect(page.locator('.device')).toHaveCount(2);
});

test("a note from another project is pasted, and the keys stay a field's", async ({ page }) => {
  await open(page);
  const note = JSON.stringify({
    canvas: 'clip',
    version: 1,
    project: 'another0project00',
    kind: 'note',
    note: { id: 'n_far', x: 0, y: 0, runs: [{ text: 'From elsewhere' }] },
    height: 120,
  });
  await pasteOf(page, { 'application/x-canvas-clip': note });
  await expect(page.locator('.note p')).toHaveText('From elsewhere');

  // Typing into a note: ⌘V is the editor's, so nothing more is pasted onto the board. A note is edited by a double click.
  await page.locator('.note').click();
  await page.keyboard.press('ControlOrMeta+c');
  await page.locator('.note').dblclick();
  await expect(page.locator('.note [contenteditable]')).toBeFocused();
  await page.keyboard.press('ControlOrMeta+v');
  await pasteOf(page, { 'application/x-canvas-clip': note });
  await expect(page.locator('.note')).toHaveCount(1);
});

// The right-click menu's Copy and Paste go through the system clipboard as the keys do. Reading it can raise the
// browser's prompt, so Paste reads it only when clicked; where the browser refuses, the tab's own memory is used and
// nothing is said.

const menuItem = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true });

test('a note copied from the menu is pasted from the menu in another tab', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await noteWith(page, 'From the menu');
  await page.locator('.note').click({ button: 'right' });
  await menuItem(page, 'Copy').click();

  const other = await context.newPage();
  await open(other);
  await other.bringToFront();
  await expect(other.locator('.note')).toHaveCount(1);
  // This tab copied nothing itself: Paste is on, reads the clipboard when clicked, and pastes what the other tab copied.
  await other.locator('.note').click({ button: 'right' });
  await menuItem(other, 'Paste').click();
  await expect(other.locator('.note')).toHaveCount(2);
  await expect(other.locator('.note p').nth(1)).toHaveText('From the menu');
});

test('with the clipboard refused, the menu copies and pastes in its own tab and says nothing', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        write: () => Promise.reject(new DOMException('no', 'NotAllowedError')),
        read: () => Promise.reject(new DOMException('no', 'NotAllowedError')),
      },
    });
  });
  await open(page);
  await noteWith(page, 'Kept in the tab');
  await page.locator('.note').click({ button: 'right' });
  await menuItem(page, 'Copy').click();
  await page.locator('.note').click({ button: 'right' });
  await menuItem(page, 'Paste').click();
  await expect(page.locator('.note')).toHaveCount(2);
  await expect(page.locator('.app-down')).toHaveCount(0);
});

test('where the browser refuses the menu’s write, ⌘V pastes the menu copy, not the older ⌘C one', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        write: () => Promise.reject(new DOMException('no', 'NotAllowedError')),
        read: () => Promise.reject(new DOMException('no', 'NotAllowedError')),
      },
    });
  });
  await open(page);
  await noteWith(page, 'Copied from the menu');
  // The screen goes to the system clipboard by the key's own event; the note, copied after it, only to the tab's memory.
  await page.locator('.device-label').first().click();
  await page.keyboard.press('ControlOrMeta+c');
  await page.locator('.note').click({ button: 'right' });
  await menuItem(page, 'Copy').click();
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.locator('.note')).toHaveCount(2);
  await expect(page.locator('.device')).toHaveCount(1);

  // A ⌘C after that is on the system clipboard again, and is what pastes.
  await page.locator('.device-label').first().click();
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.locator('.device')).toHaveCount(2);
});

test('a note copied from the menu is pasted with ⌘V in another tab', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await noteWith(page, 'Menu then keys');
  await page.locator('.note').click({ button: 'right' });
  await menuItem(page, 'Copy').click();

  const other = await context.newPage();
  await open(other);
  await other.bringToFront();
  await expect(other.locator('.note')).toHaveCount(1);
  await other.mouse.move(400, 400);
  await other.keyboard.press('ControlOrMeta+v');
  await expect(other.locator('.note')).toHaveCount(2);
  await expect(other.locator('.note p').nth(1)).toHaveText('Menu then keys');
});

test('a note copied with ⌘C is pasted from the menu in another tab', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await noteWith(page, 'Keys then menu');
  await page.keyboard.press('ControlOrMeta+c');

  const other = await context.newPage();
  await open(other);
  await other.bringToFront();
  await expect(other.locator('.note')).toHaveCount(1);
  await other.locator('.note').click({ button: 'right' });
  await menuItem(other, 'Paste').click();
  await expect(other.locator('.note')).toHaveCount(2);
  await expect(other.locator('.note p').nth(1)).toHaveText('Keys then menu');
});
