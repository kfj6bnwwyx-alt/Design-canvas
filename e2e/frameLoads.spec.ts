import { clearBoardBeforeEach, dragTo, renameScreen } from './helpers.ts';
import { expect, type Page, test } from './test.ts';

// Each screen has a boundary of its own (src/shell/ScreenBoundary.tsx), and one that is put in, taken out or keyed anew
// loads the page again. So an ordinary while at the board is counted: no screen's page loads but as it's put there.
clearBoardBeforeEach();

const device = (page: Page, id: string) => page.locator(`[data-canvas-item="frame:${id}"]`);
const pageOf = (page: Page, id: string) => device(page, id).locator('> iframe').contentFrame();

/** Every load of a page in a frame, by its address. */
function countLoads(page: Page): string[] {
  const loads: string[] = [];
  page.on('framenavigated', (f) => {
    if (f.parentFrame() === page.mainFrame() && f.url().startsWith('http')) loads.push(f.url());
  });
  return loads;
}

const BOARD = {
  version: 2,
  frames: ['one', 'two', 'three'].map((n, i) => ({ id: `f_${n}`, path: '/', device: 'Mobile', x: i * 600, y: 0 })),
  notes: [{ id: 'n_1', x: 0, y: -300, runs: [{ text: 'A note' }] }],
  headings: [{ id: 'h_1', x: 600, y: -200, text: 'A row', size: 'medium' }],
  connectors: [{ id: 'c_1', from: { item: 'f_one' }, to: { item: 'f_two' } }],
};
const IDS = BOARD.frames.map((f) => f.id);

test('moving, sizing, naming, picking, zooming, undoing and adding beside them loads no screen’s page again', async ({
  page,
}) => {
  await page.request.post('/__canvas/api/board/saved', { data: BOARD });
  const loads = countLoads(page);
  await page.goto('/__canvas/');
  for (const id of IDS) {
    await expect(pageOf(page, id).locator('canvas-inspector-overlay')).toBeAttached();
    await pageOf(page, id)
      .locator('body')
      .evaluate((el) => el.setAttribute('data-kept', 'yes'));
  }
  await expect(page.locator('[data-connector="c_1"]')).toBeAttached();
  await page.keyboard.press('Shift+1');
  await page.waitForTimeout(700);
  const atFirst = loads.length;
  expect(atFirst).toBe(IDS.length);
  const kept = async () => {
    for (const id of IDS) await expect(pageOf(page, id).locator('body')).toHaveAttribute('data-kept', 'yes');
    expect(loads).toHaveLength(atFirst);
  };

  // Moved by its name, sized by its edge, named, and one picked after another.
  const label = await device(page, 'f_one').locator('.device-label').boundingBox();
  if (!label) throw new Error('no name bar');
  const grip = { x: label.x + 4, y: label.y + label.height / 2 };
  await dragTo(page, grip, { x: grip.x, y: grip.y + 30 });
  const edge = await page.locator('[data-canvas-edge="frame:f_two"] .device-height').boundingBox();
  if (!edge) throw new Error('no edge');
  const at = { x: edge.x + edge.width / 2, y: edge.y + edge.height / 2 };
  await dragTo(page, at, { x: at.x, y: at.y - 40 });
  await renameScreen(page, 'First');
  await device(page, 'f_two').locator('.device-label').click();
  await expect(device(page, 'f_two')).toHaveClass(/is-selected/);
  await kept();

  // Each tool, the camera, and the interface away and back.
  for (const key of ['c', 'h', 'i', 'v', 'Shift+1', 'Escape']) await page.keyboard.press(key);
  await page.keyboard.press('ControlOrMeta+\\');
  await page.keyboard.press('ControlOrMeta+\\');
  await page.locator('.stage').hover({ position: { x: 5, y: 300 } });
  await page.mouse.wheel(0, 120);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, 60);
  await page.keyboard.up('Control');
  await kept();

  // A screen put in, taken off and put back: its own page loads, and no other's.
  await device(page, 'f_two').locator('.device-label').click();
  await page.keyboard.press('ControlOrMeta+d');
  await expect(page.locator('.device')).toHaveCount(4);
  await expect.poll(() => loads.length).toBe(atFirst + 1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.device')).toHaveCount(3);
  // The rest of the steps back and forward: the name, the size and the move.
  for (let i = 0; i < 3; i++) await page.keyboard.press('ControlOrMeta+z');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ControlOrMeta+Shift+z');
  for (const id of IDS) await expect(pageOf(page, id).locator('body')).toHaveAttribute('data-kept', 'yes');
  expect(loads).toHaveLength(atFirst + 1);
});
