import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, open } from './helpers.ts';

clearBoardBeforeEach();

const grabber = (page: Page, name: string) => page.getByRole('separator', { name });
const widthOf = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())?.width ?? 0;

/** Drag a grabber by `dx`, `dy` from its middle, in steps the pointer passes over the screens' frames in. */
async function drag(page: Page, name: string, dx: number, dy = 0) {
  const box = await grabber(page, name).boundingBox();
  if (!box) throw new Error(`${name} isn't on screen`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 6 });
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  await page.mouse.up();
}

test('dragging the panel grabber widens the panel and narrows the board, over the screens too', async ({ page }) => {
  await open(page);
  const panel = grabber(page, 'Resize the panel');
  await expect(panel).toHaveAttribute('aria-orientation', 'vertical');
  await expect(panel).toHaveAttribute('aria-valuenow', '240');
  const [panelBefore, stageBefore] = [await widthOf(page, '.panel'), await widthOf(page, '.stage')];

  // Leftwards, across the board, whose screens are frames that would take the pointer if it weren't held.
  await drag(page, 'Resize the panel', -120);
  await expect(panel).toHaveAttribute('aria-valuenow', '360');
  expect(await widthOf(page, '.panel')).toBeCloseTo(panelBefore + 120, 0);
  expect(await widthOf(page, '.stage')).toBeCloseTo(stageBefore - 120, 0);

  await drag(page, 'Resize the panel', 2000);
  await expect(panel).toHaveAttribute('aria-valuenow', '200');
  await drag(page, 'Resize the panel', -2000);
  await expect(panel).toHaveAttribute('aria-valuenow', '560');
});

test('the keyboard resizes it: arrows step, Shift steps more, Home and End go to the ends', async ({ page }) => {
  await open(page);
  const panel = grabber(page, 'Resize the panel');
  await panel.focus();
  await expect(panel).toHaveAttribute('aria-valuemin', '200');
  await page.keyboard.press('ArrowLeft');
  await expect(panel).toHaveAttribute('aria-valuenow', '256');
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(panel).toHaveAttribute('aria-valuenow', '320');
  await page.keyboard.press('ArrowRight');
  await expect(panel).toHaveAttribute('aria-valuenow', '304');
  expect(await widthOf(page, '.panel')).toBeCloseTo(304, 0);
  await page.keyboard.press('Home');
  await expect(panel).toHaveAttribute('aria-valuenow', '200');
  await page.keyboard.press('End');
  await expect(panel).toHaveAttribute('aria-valuenow', '560');
  // The other axis's keys are the board's, not the grabber's.
  await page.keyboard.press('ArrowUp');
  await expect(panel).toHaveAttribute('aria-valuenow', '560');
});

test('a size is kept across a reload, and a double-click puts it back', async ({ page }) => {
  await open(page);
  await drag(page, 'Resize the panel', -60);
  await expect(grabber(page, 'Resize the panel')).toHaveAttribute('aria-valuenow', '300');

  await page.reload();
  await expect(grabber(page, 'Resize the panel')).toHaveAttribute('aria-valuenow', '300');
  expect(await widthOf(page, '.panel')).toBeCloseTo(300, 0);

  await grabber(page, 'Resize the panel').dblclick();
  await expect(grabber(page, 'Resize the panel')).toHaveAttribute('aria-valuenow', '240');
  await page.reload();
  expect(await widthOf(page, '.panel')).toBeCloseTo(240, 0);
});

test('the panel never takes more than two fifths of a small window', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 700 });
  await open(page);
  await page.keyboard.press('Escape');
  await grabber(page, 'Resize the panel').focus();
  await page.keyboard.press('End');
  await expect(grabber(page, 'Resize the panel')).toHaveAttribute('aria-valuemax', '280');
  await expect(grabber(page, 'Resize the panel')).toHaveAttribute('aria-valuenow', '280');
  expect(await widthOf(page, '.panel')).toBeCloseTo(280, 0);
});

test('the outline has a grabber too, and the board keeps what is clear of it', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Outline', exact: true }).click();
  const outline = grabber(page, 'Resize the outline');
  await expect(outline).toHaveAttribute('aria-valuenow', '252');
  expect(await widthOf(page, '.outline')).toBeCloseTo(252, 0);

  await drag(page, 'Resize the outline', 80);
  await expect(outline).toHaveAttribute('aria-valuenow', '332');
  expect(await widthOf(page, '.outline')).toBeCloseTo(332, 0);

  await outline.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(outline).toHaveAttribute('aria-valuenow', '316');
  // The outline's own keys didn't take the arrow: the grabber still has the focus and the outline is open.
  await expect(outline).toBeFocused();

  await page.reload();
  await page.getByRole('button', { name: 'Outline', exact: true }).click();
  await expect(grabber(page, 'Resize the outline')).toHaveAttribute('aria-valuenow', '316');
  await grabber(page, 'Resize the outline').dblclick();
  await expect(grabber(page, 'Resize the outline')).toHaveAttribute('aria-valuenow', '252');
});

test('the boundary above Activity resizes its list', async ({ page }) => {
  // Without the opening transition the grabber is where it will stay as soon as the section is open.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await expect(grabber(page, 'Resize the activity list')).toHaveCount(0);
  await page.getByRole('button', { name: /^Activity/ }).click();
  const list = grabber(page, 'Resize the activity list');
  await expect(list).toHaveAttribute('aria-orientation', 'horizontal');
  await expect(list).toHaveAttribute('aria-valuenow', '200');
  const maxHeight = () => page.evaluate(() => document.documentElement.style.getPropertyValue('--activity-h'));

  await list.focus();
  await page.keyboard.press('ArrowUp');
  await expect(list).toHaveAttribute('aria-valuenow', '216');
  await expect.poll(maxHeight).toBe('216px');

  await drag(page, 'Resize the activity list', 0, -50);
  await expect(list).toHaveAttribute('aria-valuenow', '266');
  await list.dblclick();
  await expect(list).toHaveAttribute('aria-valuenow', '200');
});
