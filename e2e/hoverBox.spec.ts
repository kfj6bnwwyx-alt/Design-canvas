import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, inspectorStarted, middle, open, screen, screenSettled } from './helpers.ts';

clearBoardBeforeEach();

// The inspector's hover box is drawn in a closed shadow root, so a flow can't ask the page whether it is there: it looks
// at what is drawn, comparing pictures of where the box would be. A framed page doesn't always hear `pointerleave` on its document
// when the pointer goes out of the window onto the board, which left the box drawn; `pointerout` with nothing on the
// other side is what clears it too (src/inspector/leftWindow.ts). The page here never hears `pointerleave`, as that
// happened, so only the `pointerout` can do it.

// Only where the box would be is compared: the element, and above it the tag naming it (20px of the page, at most that
// on the board). The fixture's page has a dot that fades for ever, which the inspector holds still wherever it had got
// to once the screen isn't in use (and a picture can't reset a held animation), so the whole screen never looks the same
// twice.
//
// The ends of the header are left out, as far in as the card's corners round: after the box has been drawn and cleared,
// Chrome now and then draws a pixel of a curve one shade of 255 off what it drew before, which made the two pictures
// differ with no box there. A box left drawn tints and outlines the whole width, so what's compared still shows it.
const CORNER = 8;
const picture = async (page: Page) => {
  const header = await screen(page, 0).locator('.card-header').first().boundingBox();
  if (!header) throw new Error('no header');
  const clip = { x: header.x + CORNER, y: header.y - 24, width: header.width - 2 * CORNER, height: header.height + 26 };
  return page.screenshot({ clip, animations: 'disabled', caret: 'hide' });
};

test('the hover box goes when the pointer leaves the page’s window, though the page never hears pointerleave', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('radio', { name: 'Inspect' }).click();
  await inspectorStarted(page, 0);
  await screenSettled(page, 0);
  await screen(page, 0)
    .locator('body')
    .evaluate(() => {
      // As a framed page that never hears it: nothing reaches the inspector's own listener on the document.
      document.addEventListener('pointerleave', (e) => e.stopImmediatePropagation(), true);
    });

  const toolbar = await middle(page, '.toolbar');
  await page.mouse.move(toolbar.x, toolbar.y);
  const bare = await picture(page);

  const header = await screen(page, 0).locator('.card-header').first().boundingBox();
  if (!header) throw new Error('no header');
  await page.mouse.move(header.x + 20, header.y + header.height / 2, { steps: 4 });
  // The box is drawn: the element no longer looks as it did.
  await expect.poll(async () => (await picture(page)).equals(bare)).toBe(false);

  await page.mouse.move(toolbar.x, toolbar.y, { steps: 6 });
  await expect.poll(async () => (await picture(page)).equals(bare)).toBe(true);
});
