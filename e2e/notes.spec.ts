import { expect, test } from '@playwright/test';
import { clearBoardBeforeEach, dragTo, middle, open } from './helpers.ts';

clearBoardBeforeEach();

test('writes a note with bold text, keeps it across reloads and deletes it', async ({ page }) => {
  await open(page);
  await page.keyboard.press('n');
  await page.keyboard.type('Check ');
  await page.keyboard.press('ControlOrMeta+b');
  await page.keyboard.type('this');
  await page.keyboard.press('Escape');

  const note = page.locator('.note');
  await expect(note.locator('p')).toHaveText('Check this');
  await expect(note.locator('b')).toHaveText('this');
  await expect(note).toHaveCSS('border-radius', '12px');
  await expect(note).toHaveCSS('font-family', /mono/i);
  await expect(note.locator('b')).toHaveCSS('font-weight', '700');
  await expect(note.locator('span')).toHaveCSS('font-weight', '400');
  expect(await note.evaluate((el) => (el as HTMLElement).style.transform)).toBe('rotate(-5deg)');

  // Not waiting for the save: a reload straight after a change has to keep it.
  await page.reload();
  await expect(note.locator('b')).toHaveText('this');

  // Edit it: the text comes back with its bold, and typing goes on from the end.
  await note.dblclick();
  await page.keyboard.type('!');
  await page.keyboard.press('Escape');
  await expect(note.locator('p')).toHaveText('Check this!');

  await expect(page.locator('.sel-name')).toHaveText('Note');
  await page.getByRole('button', { name: 'Delete note' }).click();
  await expect(note).toHaveCount(0);
});

test('hides a note from Claude with its checkbox, without moving or opening it', async ({ page }) => {
  await open(page);
  const told = (check: (body: string) => boolean) =>
    page.waitForRequest((r) => r.url().endsWith('/__canvas/api/board') && check(r.postData() ?? ''));

  const shown = told((body) => body.includes('Secret plan'));
  await page.keyboard.press('n');
  await page.keyboard.type('Secret plan');
  await page.keyboard.press('Escape');
  await shown;

  const note = page.locator('.note');
  const box = page.getByRole('checkbox', { name: 'Hide from AI' });
  await expect(box).not.toBeChecked();
  const before = await note.getAttribute('style');

  const hidden = told((body) => !body.includes('Secret plan'));
  await box.click();
  await expect(box).toBeChecked();
  await hidden;
  expect(await note.getAttribute('style')).toBe(before);
  await expect(page.locator('.note-editor')).toHaveCount(0);

  // Not waiting for the save: a reload straight after a change has to keep it.
  await page.reload();
  await expect(box).toBeChecked();

  // Clicking it leaves shortcuts working on the selected note.
  const back = told((body) => body.includes('Secret plan'));
  await box.click();
  await back;
  await note.locator('p').click();
  await page.keyboard.press('Backspace');
  await expect(note).toHaveCount(0);
});

test('draws a line between things; it follows them, can be edited, and goes with them', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Shift+Digit0');
  // Two notes, apart from each other.
  const notes = page.locator('.note');
  await page.keyboard.press('n');
  await page.keyboard.press('Escape');
  const centre = await middle(page, '.note');
  await dragTo(page, centre, { x: centre.x - 300, y: centre.y });
  await page.keyboard.press('n');
  await page.keyboard.press('Escape');
  const first = await middle(page, '.note >> nth=0');
  const second = await middle(page, '.note >> nth=1');

  // Draw one with the tool. While over something, its side points show.
  await page.keyboard.press('l');
  await page.mouse.move(first.x, first.y);
  await page.mouse.down();
  await expect(page.locator('.connector-port')).toHaveCount(4);
  // In the middle of a thing no side is picked yet; near an edge, the nearest is.
  await page.mouse.move(second.x, second.y, { steps: 5 });
  await expect(page.locator('.connector-port')).toHaveCount(4);
  await expect(page.locator('.connector-port.is-on')).toHaveCount(0);
  await page.mouse.move(second.x, second.y - 45, { steps: 2 });
  await expect(page.locator('.connector-port.is-on[data-side="top"]')).toHaveCount(1);
  await page.mouse.up();
  await expect(page.locator('.connector-port')).toHaveCount(0);
  const connector = page.locator('.connector');
  await expect(connector).toHaveCount(1);
  await expect(page.locator('.sel-name')).toHaveText('Line');
  await expect(page.getByRole('radio', { name: 'Inspect' })).toBeChecked();

  // It follows the second note.
  const line = connector.locator('.connector-line');
  const path = () => line.getAttribute('d');
  const before = await path();
  await dragTo(page, second, { x: second.x + 80, y: second.y });
  await expect.poll(path).not.toBe(before);
  // It bends rather than running straight.
  expect(await path()).toContain('Q');

  // Edit it: press the line, then change its style and arrows.
  const lineMiddle = () =>
    connector.locator('.connector-hit').evaluate((el) => {
      const svg = el as SVGPathElement;
      const m = svg.getScreenCTM();
      if (!m) throw new Error('no matrix');
      const p = svg.getPointAtLength(svg.getTotalLength() / 2);
      return { x: p.x * m.a + m.e, y: p.y * m.d + m.f };
    });
  const hit = await lineMiddle();
  await page.mouse.click(hit.x, hit.y);
  await expect(page.locator('.sel-name')).toHaveText('Line');
  await page.getByRole('combobox', { name: 'Line style' }).selectOption('dashed');
  await expect(line).toHaveClass(/is-dashed/);
  await page.getByRole('combobox', { name: 'Arrow' }).selectOption('both');
  await expect(connector.locator('.connector-arrow')).toHaveCount(2);

  // Double-clicking it goes to its label, and Claude hears about it.
  const told = page.waitForRequest(
    (r) => r.url().endsWith('/__canvas/api/board') && (r.postData() ?? '').includes('goes to checkout'),
  );
  await page.mouse.dblclick(hit.x, hit.y);
  await expect(page.getByRole('textbox', { name: 'Line label' })).toBeFocused();
  await page.keyboard.type('goes to checkout');
  await expect(connector.locator('.connector-label')).toHaveText('goes to checkout');
  await told;

  // Drag its end off the note, onto open canvas: it stays where it's let go.
  await page.locator('.note').nth(0).click();
  await page.mouse.click(hit.x, hit.y);
  const end = await middle(page, '.connector-handle[data-end="to"]');
  await dragTo(page, end, { x: end.x + 60, y: end.y + 220 });
  await expect(connector).toHaveCount(1);

  // Deleting the first note takes the line attached to it.
  await notes.nth(0).click();
  await page.keyboard.press('Backspace');
  await expect(notes).toHaveCount(1);
  await expect(connector).toHaveCount(0);

  // And a line is deleted on its own.
  await page.keyboard.press('l');
  const left = await middle(page, '.note');
  await dragTo(page, left, { x: left.x, y: left.y + 240 });
  await expect(connector).toHaveCount(1);
  await page.keyboard.press('Backspace');
  await expect(connector).toHaveCount(0);
  await expect(notes).toHaveCount(1);
});

test('attaches a line to the middle of the side of a screen it was let go near', async ({ page }) => {
  await open(page);
  await page.keyboard.press('n');
  await page.keyboard.press('Escape');
  const device = await page.locator('.device').boundingBox();
  if (!device) throw new Error('no screen');
  await page.keyboard.press('l');
  const start = { x: device.x - 40, y: device.y + device.height + 30 };
  // Let go near the top edge, away from its middle.
  await dragTo(page, start, { x: device.x + 30, y: device.y + 4 });

  const line = page.locator('.connector-line');
  const point = await line.evaluate((el) => {
    const svg = el as SVGPathElement;
    const m = svg.getScreenCTM();
    if (!m) throw new Error('no matrix');
    const p = svg.getPointAtLength(svg.getTotalLength());
    return { x: p.x * m.a + m.e, y: p.y * m.d + m.f };
  });
  expect(Math.abs(point.x - (device.x + device.width / 2))).toBeLessThan(2);
  expect(Math.abs(point.y - device.y)).toBeLessThan(2);
});

test('a note made while zoomed in is in view, the one after it too, and none lands on another', async ({ page }) => {
  await open(page);
  // Zoom in to about 3x on the middle of the stage.
  const stage = page.locator('main.stage');
  const area = await stage.boundingBox();
  if (!area) throw new Error('no stage');
  await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
  await page.keyboard.down('ControlOrMeta');
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, -60);
  await page.keyboard.up('ControlOrMeta');
  await expect
    .poll(async () =>
      Number.parseFloat(
        (await page.locator('.world').evaluate((el) => (el as HTMLElement).style.transform)).split('scale(')[1],
      ),
    )
    .toBeGreaterThan(2.5);

  const notes = page.locator('.note');
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('n');
    await expect(notes).toHaveCount(i + 1);
    // Once the camera has settled, the whole note is in the stage.
    await expect
      .poll(async () => {
        const note = await notes.nth(i).boundingBox();
        const now = await stage.boundingBox();
        if (!note || !now) return false;
        return (
          note.x >= now.x &&
          note.y >= now.y &&
          note.x + note.width <= now.x + now.width &&
          note.y + note.height <= now.y + now.height
        );
      })
      .toBe(true);
    await page.keyboard.press('Escape');
  }
  const places = await notes.evaluateAll((els) =>
    els.map((el) => `${(el as HTMLElement).style.left},${(el as HTMLElement).style.top}`),
  );
  expect(new Set(places).size).toBe(5);
});

test('dragging to select text in a note being written keeps the selection past the note’s edge', async ({ page }) => {
  await page.request.post('/__canvas/api/board/saved', {
    data: {
      version: 2,
      frames: [{ id: 'a', path: '/', device: 'Laptop', x: 0, y: 0, height: 600 }],
      notes: [{ id: 'n0', x: 0, y: 760, runs: [{ text: 'alpha beta gamma delta' }] }],
      connectors: [],
    },
  });
  await page.goto('/__canvas/');
  await expect(page.locator('.note')).toBeVisible();
  await page.keyboard.press('Shift+Digit1');
  await page.locator('.note').dblclick();
  const editor = page.locator('.note-editor');
  await expect(editor).toBeVisible();
  const box = await editor.boundingBox();
  if (!box) throw new Error('no editor');
  // The note is tilted, so press well inside its box, then drag out onto the board beside and below it.
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 12, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, y + 4, { steps: 5 });
  await page.mouse.move(box.x + box.width + 150, y + 20, { steps: 12 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => getSelection()?.toString().length ?? 0)).toBeGreaterThan(10);
});
