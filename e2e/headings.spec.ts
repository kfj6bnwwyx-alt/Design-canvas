import { FRAME_GAP } from '../src/model/board.ts';
import { addFromMenu, clearBoardBeforeEach, connectClaude, dragTo, middle, open } from './helpers.ts';
import { expect, type Page, test } from './test.ts';

clearBoardBeforeEach();

const heading = (page: Page) => page.locator('.heading');
const menu = (page: Page, name: string) => page.getByRole('menu', { name, exact: true });
const item = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true });
/** A heading's place on the board, in world px. */
const placeOf = (page: Page, i = 0) =>
  heading(page)
    .nth(i)
    .evaluate((el) => [
      Number.parseFloat((el as HTMLElement).style.left),
      Number.parseFloat((el as HTMLElement).style.top),
    ]);

/** Wait until the heading has stopped moving on screen: a new one is panned into view, and a drag aimed at it before that misses. */
const heldStill = (page: Page) =>
  heading(page).evaluate(
    (el) =>
      new Promise<void>((resolve, reject) => {
        const key = () => JSON.stringify(el.getBoundingClientRect());
        const until = Date.now() + 10_000;
        let last = key();
        let still = 0;
        const look = () => {
          const now = key();
          still = now === last ? still + 1 : 0;
          last = now;
          if (still >= 10) resolve();
          else if (Date.now() > until) reject(new Error('the heading kept moving'));
          else requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      }),
  );

/** Adds a heading from the Add menu and types its text. */
async function addHeading(page: Page, text: string) {
  await addFromMenu(page, 'Heading');
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
  await heldStill(page);
}

test('adds a heading from the menu, types it, and keeps it across a reload', async ({ page }) => {
  await open(page);
  await addHeading(page, 'Main site');
  await expect(heading(page)).toHaveCount(1);
  await expect(heading(page).locator('.heading-text')).toHaveText('Main site');
  await expect(page.locator('.sel-name')).toHaveText('Heading');
  // Type, with no box until it is selected, and the heaviest weight the canvas has.
  await expect(heading(page).locator('.heading-text')).toHaveCSS('font-weight', '800');

  // Not waiting for the save: a reload straight after a change has to keep it.
  await page.reload();
  await expect(heading(page).locator('.heading-text')).toHaveText('Main site');
});

test('edits in place with a double-click, and its panel sets the size and a second line', async ({ page }) => {
  await open(page);
  await addHeading(page, 'Pricing');
  await heading(page).dblclick();
  await expect(page.locator('.heading-input')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type(' plans');
  await page.keyboard.press('Escape');
  await expect(heading(page).locator('.heading-text')).toHaveText('Pricing plans');

  await page.getByRole('textbox', { name: 'Second line' }).fill('For teams');
  await expect(heading(page).locator('.heading-sub')).toHaveText('For teams');
  const before = await heading(page)
    .locator('.heading-text')
    .evaluate((el) => getComputedStyle(el).fontSize);
  await page.getByRole('group', { name: 'Heading size' }).getByRole('button', { name: 'Large', exact: true }).click();
  const after = await heading(page)
    .locator('.heading-text')
    .evaluate((el) => getComputedStyle(el).fontSize);
  expect(Number.parseFloat(after)).toBeGreaterThan(Number.parseFloat(before));
});

test('stays at least its floor on screen however far out the board is zoomed', async ({ page }) => {
  await open(page);
  await addHeading(page, 'Case studies');
  const text = heading(page).locator('.heading-text');
  await page.locator('.stage').click({ position: { x: 4, y: 4 } });
  const zoom = page.locator('.zoom-menu .menu-select');
  for (let i = 0; i < 12; i++) await page.keyboard.press('ControlOrMeta+-');
  await expect(zoom).toHaveText('1%');
  // A medium heading is never under 20 px tall on screen, where a note at 1% is a speck.
  const box = await text.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(20);
  const note = await page.evaluate(() => document.querySelectorAll('.note').length);
  expect(note).toBe(0);
});

test('is dragged by its text, and undo and redo take the step back and forward', async ({ page }) => {
  await open(page);
  await addHeading(page, 'Drag me');
  const [x0, y0] = await placeOf(page);
  const from = await middle(page, '.heading .heading-text');
  await dragTo(page, from, { x: from.x + 120, y: from.y + 60 });
  // The board takes the move on release.
  await expect.poll(async () => (await placeOf(page))[0]).toBeGreaterThan(x0);
  const [x1, y1] = await placeOf(page);
  expect(y1).toBeGreaterThan(y0);

  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => placeOf(page)).toEqual([x0, y0]);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(() => placeOf(page)).toEqual([x1, y1]);
});

test('Duplicate and Delete in its right-click menu', async ({ page }) => {
  await open(page);
  await addHeading(page, 'Docs');
  await heading(page).click({ button: 'right' });
  await expect(menu(page, 'Heading')).toBeVisible();
  await expect(menu(page, 'Heading').locator('.menu-heading')).toHaveText('Heading · Docs');
  await item(page, 'Duplicate').click();
  await expect(heading(page)).toHaveCount(2);
  const [[x0, y0], [x1, y1]] = [await placeOf(page, 0), await placeOf(page, 1)];
  expect(x0 !== x1 || y0 !== y1).toBe(true);

  await heading(page).nth(1).click({ button: 'right' });
  await item(page, 'Delete').click();
  await expect(heading(page)).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(heading(page)).toHaveCount(2);
});

// Wide letters, then narrow ones: neither is as wide as a guess by their number would have it. Few
// of them, since the system's font sets its letters a little closer or wider at another size than the one measured.
for (const text of ['WWWWWWWW', 'iiiiii']) {
  test(`${text} takes the room it is drawn in: its copy goes just past it`, async ({ page }) => {
    await open(page);
    await addHeading(page, text);
    const width = await heading(page).evaluate((el) => Number.parseFloat(getComputedStyle(el).width));
    await heading(page).click({ button: 'right' });
    await item(page, 'Duplicate').click();
    await expect(heading(page)).toHaveCount(2);
    const [[x0, y0], [x1, y1]] = [await placeOf(page, 0), await placeOf(page, 1)];
    expect(y1).toBe(y0);
    expect(Math.abs(x1 - x0 - FRAME_GAP - width)).toBeLessThan(1);
  });
}

test('Claude puts a heading left of a screen, and reads headings back', async ({ page }) => {
  await open(page);
  const claude = await connectClaude();
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = await claude.callTool({ name, arguments: args });
    const said = (r.content as { text: string }[])[0].text;
    return r.isError ? { error: said } : JSON.parse(said);
  };

  expect((await call('add_heading', { text: 'x', near: { page: '/nowhere' } })).error).toContain('No screen shows');
  await expect(heading(page)).toHaveCount(0);

  const made = await call('add_heading', {
    text: 'Main site',
    sub: 'Marketing',
    size: 'l',
    near: { page: '/', side: 'left' },
  });
  expect(made.ok).toBe(true);
  await expect(heading(page)).toHaveCount(1);
  await expect(heading(page).locator('.heading-text')).toHaveText('Main site');
  await expect(heading(page).locator('.heading-sub')).toHaveText('Marketing');
  // Left of the screen, ending short of it, and not over it.
  const screenBox = await page.locator('.device').first().boundingBox();
  const box = await heading(page).boundingBox();
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(screenBox?.x ?? 0);

  await expect
    .poll(async () => {
      const { headings } = await call('get_board_notes', {});
      return headings?.find((h: { id: string }) => h.id === made.id)?.text;
    })
    .toBe('Main site');
});

test('fitting a board of many screens keeps every right-aligned large heading in the window, not under the panel', async ({
  page,
  request,
}) => {
  const frames = Array.from({ length: 32 }, (_, i) => ({
    id: `fit${i}`,
    path: '/',
    device: 'Laptop',
    x: (i % 8) * 1400,
    y: Math.floor(i / 8) * 1000,
  }));
  const headings = ['Marketing site', 'Customer portal', 'Billing', 'Administration'].map((text, i) => ({
    id: `hfit${i}`,
    x: -80,
    y: i * 1000,
    text,
    size: 'l',
    align: 'right',
  }));
  await request.post('/__canvas/api/board/saved', {
    data: { version: 2, frames, notes: [], connectors: [], headings },
  });
  await page.goto('/__canvas/');
  await expect(heading(page)).toHaveCount(4);
  await page.locator('.stage').click({ position: { x: 4, y: 4 } });
  await page.keyboard.press('1');
  const lands = async () =>
    page.evaluate(() => {
      const panel = document.querySelector('.panel')?.getBoundingClientRect();
      const stage = document.querySelector('.stage')?.getBoundingClientRect();
      const right = Math.min(panel?.left ?? Number.POSITIVE_INFINITY, stage?.right ?? Number.POSITIVE_INFINITY);
      const left = stage?.left ?? 0;
      return [...document.querySelectorAll('.heading .heading-text')].map((el) => {
        // The text's own width, not its block's.
        const range = document.createRange();
        range.selectNodeContents(el);
        const r = range.getBoundingClientRect();
        return { text: el.textContent, left: r.left - left, right: right - r.right };
      });
    });
  // The view springs to the fit: wait for it to stop.
  await expect
    .poll(async () => (await lands()).every((h) => h.left >= -1 && h.right >= -1), { timeout: 8000 })
    .toBe(true);
  for (const h of await lands()) {
    expect(h.left, `${h.text} runs off the left`).toBeGreaterThanOrEqual(-1);
    expect(h.right, `${h.text} runs under the panel`).toBeGreaterThanOrEqual(-1);
  }
});

test('the Headings switch hides headings and keeps the setting, and adding one shows them again', async ({ page }) => {
  await open(page);
  await addHeading(page, 'Main site');
  await page.locator('.stage').click({ position: { x: 4, y: 4 } });
  const switchFor = (name: string) => page.getByRole('menuitemcheckbox', { name, exact: true });
  await page.getByRole('button', { name: 'Show or hide' }).click();
  await switchFor('Headings').click();
  await expect(heading(page)).toHaveCount(0);
  await expect(switchFor('Headings')).toHaveAttribute('aria-checked', 'false');
  await expect(switchFor('Notes')).toHaveAttribute('aria-checked', 'true');

  // A way of looking, kept per browser: the board still has the heading.
  await page.reload();
  await expect(page.locator('.device').first()).toBeVisible();
  await expect(heading(page)).toHaveCount(0);
  const saved = (await (await page.request.get('/__canvas/api/board/saved')).json()) as { headings?: unknown[] };
  expect(saved.headings?.length).toBe(1);

  await addFromMenu(page, 'Heading');
  await expect(heading(page)).toHaveCount(2);
});

interface SavedBoard {
  frames: { id: string; x: number; y: number }[];
  headings?: { id: string; x: number; y: number }[];
}
const savedBoard = async (page: Page) =>
  (await (await page.request.get('/__canvas/api/board/saved')).json()) as SavedBoard;
const placeIn = (b: SavedBoard, id: string) => {
  const { x, y } = [...b.frames, ...(b.headings ?? [])].find((thing) => thing.id === id) ?? { x: Number.NaN, y: 0 };
  return { x, y };
};

test('Tidy up carries a row name and a section title with the screens they name, in one step of undo', async ({
  page,
  request,
}) => {
  // Five screens in a ragged line, which Tidy up wraps into a row of four and a row of one.
  const frames = Array.from({ length: 5 }, (_, i) => ({
    id: `t${i}`,
    path: '/',
    device: 'Laptop',
    x: i * 1400,
    y: i * 40,
  }));
  const headings = [
    { id: 'row', x: -80, y: 0, text: 'Main site', size: 'm', align: 'right' },
    { id: 'title', x: 4 * 1400, y: 4 * 40 - 300, text: 'Later', size: 'l' },
    { id: 'alone', x: 20000, y: 20000, text: 'Parked', size: 's' },
  ];
  await request.post('/__canvas/api/board/saved', {
    data: { version: 2, frames, notes: [], connectors: [], headings },
  });
  await page.goto('/__canvas/');
  await expect(heading(page)).toHaveCount(3);
  const before = await savedBoard(page);

  await page.getByRole('button', { name: 'Tidy up screens' }).click();
  await expect.poll(async () => placeIn(await savedBoard(page), 't4').x).toBe(0);
  const after = await savedBoard(page);
  const last = placeIn(after, 't4');
  expect(last.y).toBeGreaterThan(placeIn(after, 't0').y);
  // The title is over the screen it named, the row name left of its row, and the one naming nothing stayed.
  expect(placeIn(after, 'title')).toEqual({ x: 0, y: last.y - 300 });
  expect(placeIn(after, 'row')).toEqual({ x: -80, y: placeIn(after, 't0').y });
  expect(placeIn(after, 'alone')).toEqual({ x: 20000, y: 20000 });
  // Drawn there too.
  const drawnAt = await heading(page)
    .filter({ hasText: 'Later' })
    .evaluate((el) => ({
      x: Number.parseFloat((el as HTMLElement).style.left),
      y: Number.parseFloat((el as HTMLElement).style.top),
    }));
  expect(drawnAt).toEqual({ x: 0, y: last.y - 300 });

  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => placeIn(await savedBoard(page), 'title')).toEqual(placeIn(before, 'title'));
  expect(placeIn(await savedBoard(page), 't4')).toEqual(placeIn(before, 't4'));
});

test('arrange_screens carries the name of a page’s row with it', async ({ page, request }) => {
  const frames = [
    { id: 'pa', path: '/a', device: 'Laptop', x: 0, y: 0 },
    { id: 'pb', path: '/b', device: 'Laptop', x: 600, y: 2600 },
  ];
  const headings = [{ id: 'bname', x: 520, y: 2600, text: 'Page B', size: 'm', align: 'right' }];
  await request.post('/__canvas/api/board/saved', {
    data: { version: 2, frames, notes: [], connectors: [], headings },
  });
  await page.goto('/__canvas/');
  await expect(heading(page)).toHaveCount(1);
  const claude = await connectClaude();
  const r = await claude.callTool({ name: 'arrange_screens', arguments: { by: 'page', pages: ['/a', '/b'] } });
  expect(r.isError).toBeFalsy();
  await claude.close();
  await expect.poll(async () => placeIn(await savedBoard(page), 'pb').x).toBe(0);
  await expect
    .poll(async () => {
      const b = await savedBoard(page);
      const pb = placeIn(b, 'pb');
      return [placeIn(b, 'bname').x - pb.x, placeIn(b, 'bname').y - pb.y];
    })
    .toEqual([-80, 0]);
});

test('far out, the later of two headings that would run into each other gives way, and comes back nearer in', async ({
  page,
  request,
}) => {
  const frames = [{ id: 'y0', path: '/', device: 'Laptop', x: 0, y: 400 }];
  const headings = [
    { id: 'first', x: 0, y: 0, text: 'Marketing', size: 'm' },
    { id: 'second', x: 900, y: 0, text: 'Pricing', size: 'm' },
  ];
  await request.post('/__canvas/api/board/saved', {
    data: { version: 2, frames, notes: [], connectors: [], headings },
  });
  await page.goto('/__canvas/');
  await expect(heading(page)).toHaveCount(2);
  const shown = (text: string) =>
    heading(page)
      .filter({ hasText: text })
      .evaluate((el) => getComputedStyle(el).visibility);
  await expect.poll(() => shown('Pricing')).toBe('visible');
  await page.locator('.stage').click({ position: { x: 4, y: 4 } });
  for (let i = 0; i < 12; i++) await page.keyboard.press('ControlOrMeta+-');
  await expect(page.locator('.zoom-menu .menu-select')).toHaveText('1%');
  await expect.poll(() => shown('Pricing')).toBe('hidden');
  expect(await shown('Marketing')).toBe('visible');
  // Nearer in there is room for both again.
  for (let i = 0; i < 12; i++) await page.keyboard.press('ControlOrMeta+=');
  await expect.poll(() => shown('Pricing')).toBe('visible');
});

test('far out, a heading over a screen grows upward and leaves the screen’s name clear', async ({ page, request }) => {
  // Put close over the screens' names, as by hand, and where add_heading puts one above a screen.
  const frames = [
    { id: 'a0', path: '/', device: 'Laptop', x: 0, y: 400 },
    { id: 'a1', path: '/', device: 'Laptop', x: 1800, y: 400 },
  ];
  const headings = [
    { id: 'snug', x: 0, y: 292, text: 'Marketing', size: 'm' },
    { id: 'over', x: 1800, y: 210, text: 'Pricing', size: 'm', sub: 'Plans' },
  ];
  await request.post('/__canvas/api/board/saved', {
    data: { version: 2, frames, notes: [], connectors: [], headings },
  });
  await page.goto('/__canvas/');
  await expect(heading(page)).toHaveCount(2);
  const label = (i: number) => page.locator('.device-label').nth(i);
  await expect(label(1)).toBeVisible();
  await page.locator('.stage').click({ position: { x: 4, y: 4 } });
  const zoom = page.locator('.zoom-menu .menu-select');

  // At its own size a heading is where it was put: its top left is its point.
  await page.keyboard.press('Shift+0');
  await expect(zoom).toHaveText('100%');
  const corner = (i: number) =>
    heading(page)
      .nth(i)
      .evaluate((el) => {
        const drawn = el.getBoundingClientRect();
        const world = el.parentElement?.getBoundingClientRect();
        return [drawn.x - (world?.x ?? 0), drawn.y - (world?.y ?? 0)];
      });
  for (const [i, h] of headings.entries()) {
    const [x, y] = await corner(i);
    expect(x).toBeCloseTo(h.x, 0);
    expect(y).toBeCloseTo(h.y, 0);
  }

  // 10% is further out than the 12% this was seen at: a heading's type is at its floor and far taller than its own.
  for (let i = 0; i < 12; i++) await page.keyboard.press('ControlOrMeta+-');
  await expect(zoom).toHaveText('1%');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ControlOrMeta+=');
  await expect(zoom).toHaveText('10%');
  for (const i of [0, 1]) {
    const [title, name] = [await heading(page).nth(i).boundingBox(), await label(i).boundingBox()];
    if (!title || !name) throw new Error('not drawn');
    expect(title.height).toBeGreaterThan(20);
    expect(title.y + title.height).toBeLessThanOrEqual(name.y);
  }
});

test('far out, a heading stops growing before it covers what is above it, and stays readable where it cannot', async ({
  page,
  request,
}) => {
  // A screen above the first heading and a note above the second, each with a screen under the heading.
  const frames = [
    { id: 'up', path: '/', device: 'Laptop', x: 0, y: -780 },
    { id: 'under', path: '/', device: 'Laptop', x: 0, y: 420 },
    { id: 'by', path: '/', device: 'Laptop', x: 1800, y: 420 },
    { id: 'over', path: '/', device: 'Laptop', x: 3600, y: -780 },
  ];
  const notes = [{ id: 'n1', x: 1800, y: -100, runs: [{ text: 'Ask about prices' }] }];
  const headings = [
    { id: 'screened', x: 0, y: 260, text: 'Marketing', size: 'm' },
    { id: 'noted', x: 1800, y: 260, text: 'Pricing', size: 'm' },
    // Nothing under this one.
    { id: 'free', x: 3600, y: 100, text: 'Archive', size: 'm' },
  ];
  await request.post('/__canvas/api/board/saved', {
    data: { version: 2, frames, notes, connectors: [], headings },
  });
  await page.goto('/__canvas/');
  await expect(heading(page)).toHaveCount(3);
  await page.locator('.stage').click({ position: { x: 4, y: 4 } });
  const zoom = page.locator('.zoom-menu .menu-select');
  const above = [page.locator('.device').first(), page.locator('.note')];
  const covers = async (i: number) => {
    if (
      (await heading(page)
        .nth(i)
        .evaluate((el) => getComputedStyle(el).visibility)) === 'hidden'
    )
      return false;
    const [title, thing] = [await heading(page).nth(i).boundingBox(), await above[i].boundingBox()];
    if (!title || !thing) throw new Error('not drawn');
    return title.y < thing.y + thing.height - 0.5;
  };
  // From the floor, as many steps in as reach the zoom wanted.
  const out = async (steps: number, to: string) => {
    await expect(async () => {
      await page.keyboard.press('ControlOrMeta+-');
      await expect(zoom).toHaveText('1%', { timeout: 500 });
    }).toPass();
    for (let i = 0; i < steps; i++) await page.keyboard.press('ControlOrMeta+=');
    await expect(zoom).toHaveText(to);
  };

  // Where the floor alone would have run them over what is above, they stop short of it, still readable.
  await out(3, '10%');
  for (const i of [0, 1]) {
    await expect.poll(() => covers(i)).toBe(false);
    await expect(heading(page).nth(i)).toBeVisible();
    expect((await heading(page).nth(i).boundingBox())?.height).toBeGreaterThanOrEqual(11);
  }
  if (process.env.CANVAS_SHOTS)
    await page.screenshot({ path: `${process.env.CANVAS_SHOTS}/heading-makes-room-10.png` });

  // Further out than there is room for even the smallest readable type, they stay at it: a row's name is what a view
  // of the whole board is read by, so it shows even over what is above it.
  await out(2, '5%');
  for (const i of [0, 1]) {
    await expect(heading(page).nth(i)).toBeVisible();
    const small = (await heading(page).nth(i).boundingBox())?.height ?? 0;
    expect(small).toBeGreaterThanOrEqual(11);
    expect(small).toBeLessThan(20);
  }
  // With room under it, a heading goes down instead: as large as ever, and over nothing.
  const free = await heading(page).nth(2).boundingBox();
  const screenOver = await page.locator('.device').nth(3).boundingBox();
  if (!free || !screenOver) throw new Error('not drawn');
  await expect(heading(page).nth(2)).toBeVisible();
  expect(free.height).toBeGreaterThanOrEqual(20);
  expect(free.y).toBeGreaterThanOrEqual(screenOver.y + screenOver.height - 0.5);
  if (process.env.CANVAS_SHOTS)
    await page.screenshot({ path: `${process.env.CANVAS_SHOTS}/heading-stays-readable-5.png` });
});
