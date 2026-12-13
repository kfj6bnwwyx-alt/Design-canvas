import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, connectClaude, open, screen } from './helpers.ts';

clearBoardBeforeEach();

const API = '/__canvas/api/board/saved';
const frames = [
  { id: 'f_one', path: '/', device: 'Laptop', x: 0, y: 0 },
  { id: 'f_two', path: '/', device: 'Laptop', x: 1700, y: 0 },
];

async function twoScreens(page: Page) {
  await page.request.post(API, { data: { version: 2, frames, notes: [], connectors: [] } });
  await open(page);
  await page.keyboard.press('Shift+Digit1');
  await expect(screen(page, 1).locator('.card-header')).toBeVisible();
}

type Box = { x: number; y: number; width: number; height: number };
const boxOf = async (page: Page, selector: string): Promise<Box> => {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} isn't on screen`);
  return box;
};
const buttonBox = async (page: Page, i: number): Promise<Box> => {
  const box = await screen(page, i).locator('.button').boundingBox();
  if (!box) throw new Error("the screen's button isn't on screen");
  return box;
};
const centre = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
/** Whether a point is on a box, to within what rounding and a zoomed stroke come to. */
const on = (p: { x: number; y: number }, b: Box, slack = 3) =>
  p.x >= b.x - slack && p.x <= b.x + b.width + slack && p.y >= b.y - slack && p.y <= b.y + b.height + slack;
const saved = async (page: Page) => (await page.request.get(API)).json();

/** Draw a line with the Connector tool from one place to another. */
async function draw(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, alt = false) {
  await page.keyboard.press('l');
  if (alt) await page.keyboard.down('Alt');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  if (alt) await page.keyboard.up('Alt');
}

test('a line drawn from an element starts at it, follows it, and is kept', async ({ page }) => {
  await twoScreens(page);
  const button = await buttonBox(page, 0);
  const second = await boxOf(page, '.device >> nth=1');
  // Let go at the second screen's top edge, which is the screen itself.
  await draw(page, centre(button), { x: second.x + second.width / 2, y: second.y + 3 });

  // It's selected, with the element it starts at outlined, and its end handle on the element's edge.
  const connector = page.locator('.connector');
  await expect(connector).toHaveCount(1);
  const anchor = page.locator('.connector-anchor[data-anchor="from"]');
  await expect(anchor).toHaveCount(1);
  const start = () => boxOf(page, '.connector-handle[data-end="from"]').then(centre);
  await expect.poll(async () => on(await start(), await buttonBox(page, 0))).toBe(true);
  // The other end is on the whole screen.
  await expect(page.locator('.connector-anchor[data-anchor="to"]')).toHaveCount(0);

  // The panel says what each end is on.
  await expect(page.locator('.line-end[data-end="from"] .line-end-name')).toHaveText('“Clicked 0 times” on /');
  await expect(page.locator('.line-end[data-end="to"] .line-end-name')).toHaveText('Screen /');

  // What's saved names the element, not a place.
  await expect
    .poll(async () => (await saved(page))?.connectors?.[0]?.from?.element?.selector ?? '')
    .toContain('button');
  const kept = (await saved(page)).connectors[0];
  expect(kept.from.item).toBe('f_one');
  expect(kept.from.element.page).toBe('/');
  expect(kept.to).toEqual({ item: 'f_two', side: 'top' });

  // The element moves in its page: the line's end goes with it.
  const before = await start();
  await screen(page, 0)
    .locator('.button')
    .evaluate((el) => {
      (el as HTMLElement).style.marginLeft = '120px';
    });
  await expect.poll(async () => (await start()).x).toBeGreaterThan(before.x + 20);
  await expect.poll(async () => on(await start(), await buttonBox(page, 0))).toBe(true);

  // The element goes: the end falls back to its screen's side.
  await screen(page, 0)
    .locator('.button')
    .evaluate((el) => el.remove());
  await expect(anchor).toHaveCount(0);
  await expect(page.locator('.line-end[data-end="from"] .hint')).toContainText('isn’t on the page now');
  const first = await boxOf(page, '.device >> nth=0');
  await expect
    .poll(
      async () =>
        on(await start(), first) &&
        !on(await start(), {
          ...first,
          x: first.x + 8,
          width: first.width - 16,
          y: first.y + 8,
          height: first.height - 16,
        }),
    )
    .toBe(true);

  // A reload brings the page back, and the line is on its element again.
  await page.reload();
  await expect(screen(page, 0).locator('.button')).toBeVisible();
  await expect(connector).toHaveCount(1);
  const hit = await connector.locator('.connector-hit').evaluate((el) => {
    const path = el as SVGPathElement;
    const m = path.getScreenCTM();
    if (!m) throw new Error('no matrix');
    const p = path.getPointAtLength(path.getTotalLength() / 2);
    return { x: p.x * m.a + m.e, y: p.y * m.d + m.f };
  });
  await page.mouse.click(hit.x, hit.y);
  await expect(anchor).toHaveCount(1);
  await expect.poll(async () => on(await start(), await buttonBox(page, 0))).toBe(true);
});

test('Alt keeps an end on the whole screen, and undo takes a line off', async ({ page }) => {
  await twoScreens(page);
  const button = await buttonBox(page, 0);
  const second = await boxOf(page, '.device >> nth=1');
  await draw(page, centre(button), { x: second.x + second.width / 2, y: second.y + 40 }, true);
  await expect(page.locator('.connector')).toHaveCount(1);
  await expect(page.locator('.connector-anchor')).toHaveCount(0);
  await expect.poll(async () => (await saved(page))?.connectors?.length).toBe(1);
  expect((await saved(page)).connectors[0].from.element).toBeUndefined();

  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.connector')).toHaveCount(0);
});

test('a line joins two elements of one screen, and an end can be dragged onto another element', async ({ page }) => {
  await twoScreens(page);
  const button = await buttonBox(page, 0);
  const link = await screen(page, 0).locator('.link').boundingBox();
  if (!link) throw new Error('no link');
  await draw(page, centre(button), centre(link));
  await expect(page.locator('.connector-anchor')).toHaveCount(2);

  // Drag its far end to the other screen's button.
  const other = await buttonBox(page, 1);
  const handle = await boxOf(page, '.connector-handle[data-end="to"]').then(centre);
  await page.mouse.move(handle.x, handle.y);
  await page.mouse.down();
  await page.mouse.move(centre(other).x, centre(other).y, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await saved(page))?.connectors?.[0]?.to?.item).toBe('f_two');
  const end = () => boxOf(page, '.connector-handle[data-end="to"]').then(centre);
  await expect.poll(async () => on(await end(), await buttonBox(page, 1))).toBe(true);

  // From the panel, an end goes onto its whole screen.
  await page.locator('.line-end[data-end="to"]').getByRole('button', { name: 'Attach to the whole screen' }).click();
  await expect(page.locator('.connector-anchor[data-anchor="to"]')).toHaveCount(0);
  await expect.poll(async () => (await saved(page))?.connectors?.[0]?.to).toEqual({ item: 'f_two' });
});

test('Claude draws a line from an element, reads it back, and takes it off', async ({ page }) => {
  await twoScreens(page);
  const claude = await connectClaude();
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = await claude.callTool({ name, arguments: args });
    const said = (r.content as { text: string }[])[0].text;
    return r.isError ? { error: said } : JSON.parse(said);
  };

  // An element that isn't there is refused, with the reason, and nothing is drawn.
  const missing = await call('draw_line', { from: { page: '/', selector: '.no-such-thing' }, to: { page: '/' } });
  expect(missing.error).toContain('No element on / matches .no-such-thing');
  expect((await call('draw_line', { from: { page: '/nowhere' }, to: { page: '/' } })).error).toContain(
    'No screen shows /nowhere',
  );
  expect((await call('draw_line', { from: { page: '/', note: 'n_1' }, to: { page: '/' } })).error).toContain(
    'exactly one of page, note, doc or point',
  );
  await expect(page.locator('.connector')).toHaveCount(0);

  // A note to point at.
  await page.keyboard.press('n');
  await page.keyboard.type('Start here');
  await page.keyboard.press('Escape');
  // The board is saved a moment after it changes.
  await expect.poll(async () => (await saved(page))?.notes?.length).toBe(1);
  const note = (await saved(page)).notes[0].id as string;

  const drawn = await call('draw_line', {
    from: { page: '/', selector: '.button' },
    to: { note },
    label: 'Counts up',
    arrow: 'both',
  });
  expect(drawn.ok).toBe(true);
  await expect(page.locator('.connector')).toHaveCount(1);
  await expect(page.locator('.connector-label')).toHaveText('Counts up');
  await expect(page.locator('.connector-arrow')).toHaveCount(2);
  await expect.poll(async () => (await saved(page))?.connectors?.[0]?.id).toBe(drawn.id);
  const kept = (await saved(page)).connectors[0];
  expect(kept.from.element.text).toBe('Clicked 0 times');

  // Claude reads it back with the element it starts at.
  await expect
    .poll(async () => (await call('get_board_notes', {})).lines?.[0]?.from?.element?.text)
    .toBe('Clicked 0 times');
  const { lines } = await call('get_board_notes', {});
  expect(lines[0].label).toBe('Counts up');
  expect(lines[0].to).toEqual({ note });

  // It's a step of its own to undo, and Claude can take it off itself.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.connector')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(page.locator('.connector')).toHaveCount(1);
  expect(await call('remove_line', { id: drawn.id })).toEqual({ ok: true });
  await expect(page.locator('.connector')).toHaveCount(0);
  expect((await call('remove_line', { id: drawn.id })).error).toContain(`No line ${drawn.id}`);

  // An end can be a spot of open canvas, found from a screen's corner and kept where it is.
  const frame = (await saved(page)).frames.find((f: { path: string }) => f.path === '/');
  const toPoint = await call('draw_line', {
    from: { page: '/', selector: '.button' },
    to: { point: { page: '/', x: -300, y: 40 } },
  });
  expect(toPoint.ok).toBe(true);
  await expect(page.locator('.connector')).toHaveCount(1);
  await expect
    .poll(async () => (await saved(page))?.connectors?.[0]?.to)
    .toEqual({ x: frame.x - 300, y: frame.y + 40 });
  const back = await call('get_board_notes', {});
  expect(back.lines[0].to).toEqual({ point: { x: frame.x - 300, y: frame.y + 40 } });
  const noScreen = await call('draw_line', { from: { point: { page: '/nowhere', x: 0, y: 0 } }, to: { page: '/' } });
  expect(noScreen.error).toContain('No screen shows /nowhere');
  expect((await call('remove_line', { id: toPoint.id })).ok).toBe(true);
});
