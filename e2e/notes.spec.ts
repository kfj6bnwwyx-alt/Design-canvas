import fs from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, connectClaude, dragTo, middle, open } from './helpers.ts';

clearBoardBeforeEach();

// A flow here has Claude write a document; it's taken away so the next flow's outline doesn't list it.
const DOCS = process.env.CANVAS_E2E_DOCS ?? 'fixtures/vite-react/.canvas/docs';
test.afterEach(() => fs.rm(DOCS, { recursive: true, force: true }));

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

test('dragging inside a note being written selects the text between', async ({ page }) => {
  await open(page);
  await page.keyboard.press('n');
  await page.keyboard.type('alpha beta gamma delta');
  const box = await page.locator('.note-editor').boundingBox();
  if (!box) throw new Error('no editor');
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 12, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 12, y, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => getSelection()?.toString().length ?? 0)).toBeGreaterThan(8);
});

/**
 * What Claude does a moment apart is one step to undo (the flow is in docs.spec.ts); a key of the person's in between
 * makes what follows a step of its own, which is what these flows undo one at a time.
 */
const ownStep = (page: Page) => page.keyboard.press('Shift');

test('Claude puts a note beside a screen, ends a line on it, and undo takes the note off', async ({ page }) => {
  await open(page);
  const claude = await connectClaude();
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = await claude.callTool({ name, arguments: args });
    const said = (r.content as { text: string }[])[0].text;
    return r.isError ? { error: said } : JSON.parse(said);
  };

  expect((await call('add_note', { text: 'x', near: { page: '/nowhere' } })).error).toContain('No screen shows');
  await expect(page.locator('.note')).toHaveCount(0);

  const made = await call('add_note', { text: 'Check **this** first', near: { page: '/' } });
  expect(made.ok).toBe(true);
  await expect(page.locator('.note')).toHaveCount(1);
  await expect(page.locator('.note p')).toHaveText('Check this first');
  await expect(page.locator('.note b')).toHaveText('this');
  // Beside the screen, not over it.
  const screenBox = await page.locator('.device').first().boundingBox();
  const noteBox = await page.locator('.note').boundingBox();
  expect(noteBox?.x ?? 0).toBeGreaterThanOrEqual((screenBox?.x ?? 0) + (screenBox?.width ?? 0));

  // A second one doesn't land on the first.
  await ownStep(page);
  await call('add_note', { text: 'Second', near: { page: '/' } });
  await expect(page.locator('.note')).toHaveCount(2);
  const [a, b] = await page.locator('.note').evaluateAll((els) =>
    els.map((el) => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return { x, y, width, height };
    }),
  );
  expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);

  // Claude reads it back, and draws a line from it to the screen.
  await expect
    .poll(async () => {
      const { notes } = await call('get_board_notes', {});
      return notes.find((n: { id: string }) => n.id === made.id)?.text;
    })
    .toBe('Check **this** first');
  await ownStep(page);
  expect((await call('draw_line', { from: { note: made.id }, to: { page: '/' } })).ok).toBe(true);
  await expect(page.locator('.connector')).toHaveCount(1);

  // One step of undo each, the line first.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.connector')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.note')).toHaveCount(1);
  await claude.close();
});

test('Claude puts notes below a screen, beside another note and beside a document, each one undo step', async ({
  page,
}) => {
  await open(page);
  const claude = await connectClaude();
  const call = async (name: string, args: Record<string, unknown>) => {
    // A request the tool's own schema refuses may come back as an error result or as a protocol error.
    const r = await claude
      .callTool({ name, arguments: args })
      .catch((err: Error) => ({ isError: true, content: [{ text: err.message }] }));
    const said = (r.content as { text: string }[])[0].text;
    return r.isError ? { error: said } : JSON.parse(said);
  };
  const box = async (selector: string, nth: number) => {
    const b = await page.locator(selector).nth(nth).boundingBox();
    if (!b) throw new Error(`no ${selector}`);
    return b;
  };

  // Below the screen, not beside it.
  const below = await call('add_note', { text: 'Under the screen', near: { page: '/', side: 'below' } });
  expect(below.ok).toBe(true);
  await expect(page.locator('.note')).toHaveCount(1);
  const screen = await box('.device', 0);
  const under = await box('.note', 0);
  expect(under.y).toBeGreaterThanOrEqual(screen.y + screen.height);
  expect(under.x).toBeLessThan(screen.x + screen.width);

  // Beside that note, by the id get_board_notes gives; a note that isn't there, or a side that isn't one, is refused.
  await ownStep(page);
  const right = await call('add_note', { text: 'Next to it', near: { note: below.id } });
  expect(right.ok).toBe(true);
  await expect(page.locator('.note')).toHaveCount(2);
  const first = await box('.note', 0);
  const second = await box('.note', 1);
  expect(second.x).toBeGreaterThanOrEqual(first.x + first.width);
  expect((await call('add_note', { text: 'x', near: { note: 'n_missing' } })).error).toContain('No note');
  expect((await call('add_note', { text: 'x', near: { note: below.id, side: 'above' } })).error).toBeTruthy();
  await expect(page.locator('.note')).toHaveCount(2);

  // Beside a document's card, which has to be on the board.
  expect((await call('add_note', { text: 'x', near: { doc: 'no-such-doc' } })).error).toContain('no card');
  await ownStep(page);
  const doc = await call('write_doc', { title: 'Flow brief', text: 'What this flow is for.' });
  await expect(page.locator(`.doc-card[data-doc="${doc.slug}"]`)).toBeVisible();
  await ownStep(page);
  const beside = await call('add_note', { text: 'About the brief', near: { doc: doc.slug } });
  expect(beside.ok).toBe(true);
  await expect(page.locator('.note')).toHaveCount(3);
  const card = await box('.doc-card', 0);
  const third = await box('.note', 2);
  expect(third.x).toBeGreaterThanOrEqual(card.x + card.width);

  // The notes are on the board for Claude to read back, and each took one step of undo.
  // The board reports its notes a moment after they change.
  await expect
    .poll(async () => ((await call('get_board_notes', {})).notes as { id: string }[]).map((n) => n.id))
    .toContain(beside.id);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.note')).toHaveCount(2);
  // The document's card was a step of its own, between the two notes.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.doc-card')).toHaveCount(0);
  await expect(page.locator('.note')).toHaveCount(2);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.note')).toHaveCount(1);
  await claude.close();
});

test('Claude puts a note at a point of open canvas, and a taken one beside it', async ({ page }) => {
  await open(page);
  const claude = await connectClaude();
  const call = async (name: string, args: Record<string, unknown>) => {
    // A request the tool's own schema refuses may come back as an error result or as a protocol error.
    const r = await claude
      .callTool({ name, arguments: args })
      .catch((err: Error) => ({ isError: true, content: [{ text: err.message }] }));
    const said = (r.content as { text: string }[])[0].text;
    return r.isError ? { error: said } : JSON.parse(said);
  };
  const box = async (selector: string, nth: number) => {
    const b = await page.locator(selector).nth(nth).boundingBox();
    if (!b) throw new Error(`no ${selector}`);
    return b;
  };

  // Both near and a point, a page with no screen, and a spot the board can't hold are refused, and put nothing down.
  const spot = { page: '/', x: 120, y: 160 };
  expect((await call('add_note', { text: 'x', near: { page: '/' }, point: spot })).error).toContain('not both');
  expect((await call('add_note', { text: 'x', point: { ...spot, page: '/nowhere' } })).error).toContain(
    'No screen shows',
  );
  expect((await call('add_note', { text: 'x', point: { ...spot, x: 100_001 } })).error).toBeTruthy();
  await expect(page.locator('.note')).toHaveCount(0);

  // A free spot: the note's top left is there, on the screen, and the reply doesn't say it moved.
  const first = await call('add_note', { text: 'At the spot', point: spot });
  expect(first.ok).toBe(true);
  expect(first.placedAt).toBeUndefined();
  await expect(page.locator('.note')).toHaveCount(1);
  const screen = await box('.device', 0);
  const placed = await box('.note', 0);
  expect(placed.x).toBeGreaterThan(screen.x);
  expect(placed.y).toBeGreaterThan(screen.y);
  expect(placed.x + placed.width).toBeLessThan(screen.x + screen.width);

  // The same spot again is taken: the note goes to free space, and the reply says where.
  await ownStep(page);
  const second = await call('add_note', { text: 'Same spot', point: spot });
  expect(second.ok).toBe(true);
  expect(second.placedAt).toEqual({ x: expect.any(Number), y: expect.any(Number) });
  expect(second.placedAt).not.toEqual({ x: spot.x, y: spot.y });
  await expect(page.locator('.note')).toHaveCount(2);
  const a = await box('.note', 0);
  const b = await box('.note', 1);
  expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);

  // Each is one step of undo.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.note')).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.note')).toHaveCount(0);
  await claude.close();
});
