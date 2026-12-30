import {
  clearBoardBeforeEach,
  clearComments,
  connectClaude,
  dragTo,
  open,
  renameScreen,
  screen,
  screenSettled,
  showComments,
  view,
} from './helpers.ts';
import { barOff, expect, test } from './test.ts';

clearBoardBeforeEach();

test('keeps the board layout across reloads', async ({ page }) => {
  await open(page);
  await page.keyboard.press('f');
  await page.keyboard.press('n');
  await page.keyboard.type('Check spacing');
  await page.keyboard.press('Escape');
  await expect(page.locator('.note p')).toHaveText('Check spacing');

  await page.reload();
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(page.locator('.note p')).toHaveText('Check spacing');
});

test('shows and hides comments, notes and connectors, and remembers it', async ({ page }) => {
  await open(page);
  await clearComments(page);
  await page.keyboard.press('n');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  const note = page.locator('.note');
  const line = page.locator('.connector');
  const pin = page.locator('.comment-pin[data-thread]');

  // A line from open canvas to the screen, so hiding notes leaves it be.
  await page.keyboard.press('l');
  const stage = (await page.locator('.stage').boundingBox()) ?? { x: 0, y: 0 };
  const device = (await page.locator('.device').boundingBox()) ?? { x: 0, y: 0, height: 0 };
  await dragTo(page, { x: stage.x + 6, y: stage.y + 6 }, { x: device.x + 30, y: device.y + device.height / 2 });
  await expect(line).toHaveCount(1);

  await page.keyboard.press('c');
  await screen(page, 0).locator('.card-header').click();
  await page.getByRole('textbox', { name: 'Comment' }).fill('A comment');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(pin).toHaveCount(1);
  await page.keyboard.press('v');

  const menu = page.getByRole('button', { name: 'Show or hide' });
  const item = (name: string) => page.getByRole('menuitemcheckbox', { name });
  await menu.click();
  await item('Notes').click();
  await expect(note).toHaveCount(0);
  await expect(line).toHaveCount(1);
  await expect(pin).toHaveCount(1);
  await item('Connectors').click();
  await expect(line).toHaveCount(0);
  await item('Comments').click();
  await expect(pin).toHaveCount(0);
  await expect(page.locator('.comment-float')).toHaveCount(0);
  await expect(item('Notes')).toHaveAttribute('aria-checked', 'false');

  // Hiding is only how the board is drawn here: Claude still reads the note and the line, and the saved board keeps both.
  const claude = await connectClaude();
  const read = async () => {
    const r = await claude.callTool({ name: 'get_board_notes', arguments: {} });
    return JSON.parse((r.content as { text: string }[])[0].text) as { notes: unknown[]; lines: unknown[] };
  };
  await expect.poll(async () => [(await read()).notes.length, (await read()).lines.length]).toEqual([1, 1]);
  await claude.close();
  await expect
    .poll(async () => {
      const saved = (await (await page.request.get('/__canvas/api/board/saved')).json()) as {
        notes?: unknown[];
        connectors?: unknown[];
      } | null;
      return [saved?.notes?.length, saved?.connectors?.length];
    })
    .toEqual([1, 1]);

  // It's remembered, and the threads themselves are all still there.
  // Not waiting for the save: a reload straight after a change has to keep it.
  await page.reload();
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
  await expect(note).toHaveCount(0);
  await expect(line).toHaveCount(0);
  await expect(pin).toHaveCount(0);
  await showComments(page);
  await expect(page.getByRole('region', { name: 'Comments' }).getByRole('button', { name: /A comment/ })).toBeVisible();

  // Adding a note, or picking a tool, brings its kind back.
  await page.keyboard.press('n');
  await page.keyboard.press('Escape');
  await expect(note).toHaveCount(2);
  await page.keyboard.press('l');
  await expect(line).toHaveCount(1);
  await page.keyboard.press('c');
  await expect(pin).toHaveCount(1);
  await page.keyboard.press('v');
  await clearComments(page);
});

test('names a frame: its name and size sit above it, and Esc goes back', async ({ page }) => {
  await open(page);
  const label = page.locator('.device-label');
  await expect(label.locator('.device-name')).toHaveText('Laptop');
  // The height is the device's until the page has been measured, and the page's after: either is a size.
  const size = /^1280×\d+$/;
  await expect(label.locator('.device-meta')).toHaveText(size);

  await label.dblclick();
  const input = page.getByRole('textbox', { name: 'Screen name' });
  await expect(input).toBeFocused();
  await page.keyboard.type('Checkout');
  await page.keyboard.press('Enter');
  await expect(input).toHaveCount(0);
  await expect(label.locator('.device-name')).toHaveText('Checkout');
  await expect(label.locator('.device-meta')).toHaveText(size);

  // The panel has it too, and it survives a reload.
  await expect(page.getByRole('textbox', { name: 'Name of screen' })).toHaveValue('Checkout');
  // Not waiting for the save: a reload straight after a change has to keep it.
  await page.reload();
  await expect(label.locator('.device-name')).toHaveText('Checkout');

  await label.dblclick();
  await page.keyboard.type('Nope');
  await page.keyboard.press('Escape');
  await expect(label.locator('.device-name')).toHaveText('Checkout');

  // Clearing it goes back to the device.
  await page.locator('.device-label').click();
  await page.getByRole('textbox', { name: 'Name of screen' }).fill('');
  await expect(label.locator('.device-name')).toHaveText('Laptop');
});

test('loads a damaged saved board, keeping what is valid', async ({ page }) => {
  await page.addInitScript(() => {
    const board = {
      frames: [
        { id: 'f_ok', path: '/', device: 'Mobile', x: 0, y: 0 },
        { id: 'f_far', path: '/', device: 'Mobile', x: 1e300, y: 0 },
      ],
      stickies: [{ id: 's_ok', x: 500, y: 0, text: 'Still here', color: 'nope' }],
    };
    localStorage.setItem('canvas:board:http://localhost:5174/', JSON.stringify(board));
  });
  await open(page);
  await expect(page.locator('.device')).toHaveCount(1);
  // An older board's sticky note comes back as a note.
  await expect(page.locator('.note p')).toHaveText('Still here');
});

test('saves the board in the project: another browser opens it, and an older browser-saved board moves there', async ({
  page,
  browser,
  request,
}) => {
  const api = '/__canvas/api/board/saved';
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    const board = {
      version: 2,
      frames: [{ id: 'f_old', path: '/', device: 'Mobile', x: 0, y: 0 }],
      notes: [{ id: 'n_old', x: 500, y: 0, runs: [{ text: 'From this browser' }] }],
      connectors: [],
    };
    localStorage.setItem('canvas:board:http://localhost:5174/', JSON.stringify(board));
  });
  await open(page);
  await expect(page.locator('.note p')).toHaveText('From this browser');
  await expect.poll(async () => (await (await request.get(api)).json())?.notes?.length).toBe(1);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('canvas:board:http://localhost:5174/'))).toBeNull();

  // A change made just before a reload isn't lost, though the save hasn't gone out.
  await page.keyboard.press('f');
  await page.reload();
  await expect(page.locator('.device')).toHaveCount(2);
  await expect.poll(async () => (await (await request.get(api)).json())?.frames?.length).toBe(2);

  const other = await browser.newContext({ baseURL: 'http://localhost:4410' });
  await barOff(other);
  const elsewhere = await other.newPage();
  await elsewhere.goto('/__canvas/');
  await expect(elsewhere.locator('.device')).toHaveCount(2);
  await expect(elsewhere.locator('.note p')).toHaveText('From this browser');
  await other.close();
});

test("a browser's old board doesn't replace a newer one in the project", async ({ page, request }) => {
  const api = '/__canvas/api/board/saved';
  const doc = (text: string, extra: object = {}) => ({
    version: 2,
    frames: [{ id: 'f_1', path: '/', device: 'Laptop', x: 0, y: 0 }],
    notes: [{ id: 'n_1', x: 500, y: 0, runs: [{ text }] }],
    connectors: [],
    ...extra,
  });
  await page.goto('/__canvas/');
  const { project } = (await (await request.get('/__canvas/api/config')).json()) as { project: string };
  const KEY = `canvas:board:${project}:http://localhost:5174/`;
  const hold = (held: ReturnType<typeof doc>, key = KEY) =>
    page.evaluate(([k, h]) => localStorage.setItem(k, JSON.stringify(h)), [key, held] as const);

  const { savedAt } = await (await request.post(api, { data: doc('Project', { savedBy: 'p_other' }) })).json();
  // From before boards lived in the project.
  await hold(doc('Old browser'));
  await page.reload();
  await expect(page.locator('.note p')).toHaveText('Project');

  // A change built on an earlier save, overtaken by someone else's: the browser's clock doesn't come into it.
  await hold(doc('Overtaken change', { base: savedAt - 1, by: 'p_gone', project }));
  await page.reload();
  await expect(page.locator('.note p')).toHaveText('Project');
  expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBeNull();

  // A change built on the project's current board is the newest there is, and gets sent.
  await hold(doc('Current change', { base: savedAt, by: 'p_gone', project }));
  await page.reload();
  await expect(page.locator('.note p')).toHaveText('Current change');
  await expect.poll(async () => (await (await request.get(api)).json()).notes[0].runs[0].text).toBe('Current change');
});

test('a board held for another project is never opened here, nor lost to it', async ({ page, request }) => {
  const api = '/__canvas/api/board/saved';
  const doc = (text: string, extra: object = {}) => ({
    version: 2,
    frames: [{ id: 'f_1', path: '/', device: 'Laptop', x: 0, y: 0 }],
    notes: [{ id: 'n_1', x: 500, y: 0, runs: [{ text }] }],
    connectors: [],
    ...extra,
  });
  const ADDRESS = 'http://localhost:5174/';
  await page.goto('/__canvas/');
  const { project } = (await (await request.get('/__canvas/api/config')).json()) as {
    project: string;
  };
  const others = `canvas:board:p_another_project:${ADDRESS}`;
  const own = `canvas:board:${project}:${ADDRESS}`;
  const legacy = `canvas:board:${ADDRESS}`;
  const hold = (key: string, held: object) =>
    page.evaluate(([k, h]) => localStorage.setItem(k, JSON.stringify(h)), [key, held] as const);
  const held = (key: string) => page.evaluate((k) => localStorage.getItem(k), key);

  // This project has no board yet. Another project's held board, and a copy made since boards lived in the project
  // that doesn't say whose it is, are both left alone; neither is opened.
  await hold(others, doc('Another project', { base: null, by: 'p_gone', project: 'p_another_project' }));
  await hold(legacy, doc('Unknown project', { base: 5, by: 'p_gone' }));
  await page.reload();
  await expect(page.locator('.device')).toHaveCount(1);
  await expect(page.locator('.note')).toHaveCount(0);
  expect(await held(others)).not.toBeNull();
  expect(await held(legacy)).not.toBeNull();
  expect(await (await request.get(api)).json()).toBeNull();

  // This project's own held board is opened, and then belongs to the project's file.
  await hold(own, doc('This project', { base: null, by: 'p_gone', project }));
  await page.reload();
  await expect(page.locator('.note p')).toHaveText('This project');
  await expect.poll(async () => (await (await request.get(api)).json())?.notes?.length).toBe(1);
  await expect.poll(() => held(own)).toBeNull();
  expect(await held(others)).not.toBeNull();
});

test('opening the canvas alone saves nothing in the project', async ({ page, request }) => {
  await open(page);
  // Nothing should happen, so all there is to wait for is time: longer than a save's delay.
  await page.waitForTimeout(600);
  expect(await (await request.get('/__canvas/api/board/saved')).json()).toBeNull();
});

test('a screen takes its width from the device, and its height from its page unless one is set', async ({ page }) => {
  await open(page);
  const device = page.locator('.device').first();
  const size = async () => {
    const b = await device.evaluate((el) => ({ w: el.style.width, h: el.style.height }));
    return `${b.w} ${b.h}`;
  };
  const tall = async () => Number((await size()).split(' ')[1].replace('px', ''));
  const first = screen(page, 0);

  // A new screen fits its page, and follows it as the content changes.
  await expect.poll(tall).toBeLessThan(800);
  const fitted = await size();
  await first.locator('body').evaluate((body) => {
    const extra = document.createElement('div');
    extra.id = 'extra';
    extra.style.height = '700px';
    body.append(extra);
  });
  await expect.poll(tall).toBeGreaterThan(800);
  await first.locator('#extra').evaluate((el) => el.remove());
  await expect.poll(size).toBe(fitted);

  // It keeps fitting across a reload, with no saved height of its own.
  await page.reload();
  await expect(first.locator('.card-header')).toBeVisible();
  await expect.poll(size).toBe(fitted);

  // Passing through the field doesn't stop it following; typing a height does, and the device changes only the width.
  await page.locator('.device-label').first().click();
  const height = page.getByRole('textbox', { name: 'Screen height' });
  await height.focus();
  await height.blur();
  await expect(page.getByRole('button', { name: 'Fit', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await height.fill('1500');
  await height.press('Enter');
  await expect.poll(size).toBe('1280px 1500px');
  await page.getByRole('combobox', { name: 'Screen size' }).selectOption('Mobile');
  await expect.poll(size).toBe('390px 1500px');
  await page.getByRole('combobox', { name: 'Screen size' }).selectOption('Laptop');
  await expect.poll(size).toBe('1280px 1500px');

  // Dragging the bottom edge, at the current zoom. A tall screen's edge can be off the bottom of the window.
  await height.fill('600');
  await height.press('Enter');
  await expect.poll(size).toBe('1280px 600px');
  // Changing the device moves the camera to the screen: wait for it to stop first.
  const world = page.locator('.world');
  const transform = () => world.evaluate((el) => el.style.transform);
  let last = '';
  await expect
    .poll(async () => {
      const now = await transform();
      const still = now === last;
      last = now;
      return still;
    })
    .toBe(true);
  const edge = await page.locator('.device-height').first().boundingBox();
  if (!edge) throw new Error('no edge');
  const z = await world.evaluate((el) => Number(/scale\(([^)]+)\)/.exec(el.style.transform)?.[1]));
  const x = edge.x + edge.width / 2;
  const y = edge.y + edge.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 100, { steps: 4 });
  await page.mouse.up();
  await expect.poll(size).toBe(`1280px ${Math.round(600 - 100 / z)}px`);

  // A set height survives a reload; Fit goes back to following the page.
  const set = await size();
  await page.reload();
  await expect(first.locator('.card-header')).toBeVisible();
  await expect.poll(size).toBe(set);
  await page.locator('.device-label').first().click();
  await page.getByRole('button', { name: 'Fit', exact: true }).click();
  await expect.poll(size).toBe(fitted);
});

test('a window-sized hero stays the height of the device when its screen fits the page', async ({ page }) => {
  await open(page);
  const device = page.locator('.device').first();
  const tall = async () => Number((await device.evaluate((el) => el.style.height)).replace('px', ''));
  await expect.poll(tall).toBeLessThan(800);
  const before = await tall();

  await screen(page, 0)
    .locator('body')
    .evaluate((body) => {
      const style = document.createElement('style');
      style.textContent = '.whole { height: 100vh; } .half { min-height: calc(50svh + 10px); }';
      document.head.append(style);
      for (const name of ['whole', 'half']) {
        const el = document.createElement('div');
        el.className = name;
        body.prepend(el);
      }
      const inline = document.createElement('div');
      inline.id = 'inline';
      inline.style.height = '10vh';
      body.prepend(inline);
    });
  await expect.poll(tall).toBe(before + 800 + 410 + 80);
  const heightOf = (selector: string) =>
    screen(page, 0)
      .locator(selector)
      .evaluate((el) => el.getBoundingClientRect().height);
  expect(await heightOf('.whole')).toBe(800);
  expect(await heightOf('.half')).toBe(410);
  expect(await heightOf('#inline')).toBe(80);

  // Another device has its own height.
  await page.locator('.device-label').first().click();
  await page.getByRole('combobox', { name: 'Screen size' }).selectOption('Mobile');
  await expect.poll(() => heightOf('.whole')).toBe(844);
});

test('a screen follows a long page only so far, and says so', async ({ page }) => {
  await open(page);
  const device = page.locator('.device').first();
  await screen(page, 0)
    .locator('body')
    .evaluate((body) => {
      const long = document.createElement('div');
      long.style.height = '9000px';
      body.append(long);
    });
  await expect.poll(() => device.evaluate((el) => el.style.height)).toBe('4000px');
  await page.locator('.device-label').first().click();
  await expect(page.getByText(/The page is [\d,]+px tall, so it scrolls in the screen/)).toBeVisible();

  // A height someone types goes past it.
  const height = page.getByRole('textbox', { name: 'Screen height' });
  await height.fill('6000');
  await height.press('Enter');
  await expect.poll(() => device.evaluate((el) => el.style.height)).toBe('6000px');
  await expect(page.getByText(/The page is [\d,]+px tall/)).toBeHidden();
});

test("a page that sizes itself to the window from script can't be fitted: its screen stays at the device's height", async ({
  page,
}) => {
  await open(page);
  const device = page.locator('.device').first();
  const tall = () => device.evaluate((el) => el.style.height);
  await expect.poll(async () => Number((await tall()).replace('px', ''))).toBeLessThan(800);

  // Always taller than its window: following it would grow the screen forever.
  await screen(page, 0)
    .locator('body')
    .evaluate((body) => {
      const hero = document.createElement('div');
      const size = () => {
        hero.style.height = `${window.innerHeight + 400}px`;
      };
      size();
      window.addEventListener('resize', size);
      body.prepend(hero);
    });
  await page.locator('.device-label').first().click();
  await expect(page.getByText('This page sizes itself to the window')).toBeVisible();
  await expect.poll(tall).toBe('800px');
});

test('↵ after a toolbar button was clicked moves the selection, and does not press the button again', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: 'Add a screen' }).click();
  await expect(page.locator('.device')).toHaveCount(2);

  // The board moves to show the new screen: a click lands where it's aimed once that is over.
  let was = '';
  await expect
    .poll(async () => {
      const now = await view(page);
      const still = now === was;
      was = now;
      return still;
    })
    .toBe(true);
  // Picking an element in a page doesn't move the focus by itself: the button lets go of it.
  await screen(page, 0).locator('.card-header').click();
  await expect(page.locator('.sel-name')).toHaveText('div.card-header');
  // ⇧↵ goes to the parent, ↵ back to its first child.
  await page.keyboard.press('Shift+Enter');
  await expect(page.locator('.sel-name')).toHaveText('section.card');
  await page.keyboard.press('Enter');
  await expect(page.locator('.sel-name')).not.toHaveText('section.card');
  await expect(page.locator('.device')).toHaveCount(2);

  // A button clicked after the selection was made keeps the focus: ↵ is still the selection's, not a second press.
  await page.keyboard.press('Shift+Enter');
  await expect(page.locator('.sel-name')).toHaveText('section.card');
  await page.getByRole('button', { name: 'Add a screen' }).click();
  await expect(page.locator('.device')).toHaveCount(3);
  await page.keyboard.press('Enter');
  await expect(page.locator('.sel-name')).not.toHaveText('section.card');
  await expect(page.locator('.device')).toHaveCount(3);
  // Reached with the keyboard, the button is what ↵ presses.
  await page.getByRole('button', { name: 'Add a screen' }).focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.locator('.device')).toHaveCount(4);
});

test('Tab reaches the canvas’s own controls without going through the pages, and into a screen once it’s selected', async ({
  page,
}) => {
  await open(page);
  await page.keyboard.press('Escape');
  const frames = page.locator('.device iframe');
  await expect(frames.first()).toHaveAttribute('tabindex', '-1');
  await page.keyboard.press('Tab');
  // The focus is on a control of the canvas, not inside a page.
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BUTTON');

  await page.locator('.device-label').first().click();
  await expect(frames.first()).toHaveAttribute('tabindex', '0');
});

test('the Add menu names what it adds, and adds it', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Add more' }).click();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem')).toHaveText([
    /Several pages/,
    /Screen at a size/,
    /Draft/,
    /Note/,
    /Heading/,
    /Doc/,
  ]);
  await menu.getByRole('menuitem', { name: /^Note/ }).click();
  await expect(menu).toHaveCount(0);
  await expect(page.locator('.note')).toHaveCount(1);
});

test('the shortcuts open from the toolbar, in groups', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Keyboard shortcuts' }).click();
  const help = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(help.getByRole('heading', { level: 3 })).toHaveText(['Tools', 'Add', 'Selection', 'Edit', 'View']);
});

test('Esc closes every toolbar menu, puts the focus back on its button and leaves the selection alone', async ({
  page,
}) => {
  await open(page);
  await page.locator('.device-label').first().click();
  await expect(page.locator('.device.is-selected')).toHaveCount(1);
  for (const name of ['Show or hide', 'Add more']) {
    const menu = page.getByRole('button', { name, exact: true });
    await menu.click();
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
    // From inside the popup, as someone who tabbed into it would press it.
    await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    await expect(menu).toBeFocused();
    await expect(page.locator('.device.is-selected')).toHaveCount(1);
  }
});

test('a toolbar menu closes on a press on a screen’s name, on a note, and inside a screen', async ({ page }) => {
  await open(page);
  await page.keyboard.press('n');
  await page.keyboard.press('Escape');
  const menu = page.getByRole('button', { name: 'Show or hide' });
  const spots = [
    page.locator('.device-label').first(),
    page.locator('.note').first(),
    screen(page, 0).locator('h1').first(),
  ];
  for (const spot of spots) {
    await menu.click();
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
    await spot.click();
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
  }
});

test('a tab that missed another tab’s save asks before it saves over it, when both changed the same thing', async ({
  page,
  context,
  request,
}) => {
  const api = '/__canvas/api/board/saved';
  const saved = async () => (await request.get(api)).json();
  const nameOf = async () => (await saved())?.frames?.[0]?.name;
  // The first tab's events are cut, as when its connection dropped meanwhile: other tabs' saves are announced to the
  // open ones (`board-changed`), and a tab that doesn't hear one still finds out at its next save.
  await page.route('**/__canvas/api/events*', (route) => route.abort());
  await open(page);
  await page.keyboard.press('f');
  await expect.poll(async () => (await saved())?.frames?.length).toBe(2);

  // A second tab opens that board and names the first screen; the first tab doesn't hear of it.
  const other = await context.newPage();
  await open(other);
  await renameScreen(other, 'Theirs');
  await expect.poll(nameOf).toBe('Theirs');

  // The first tab names the same screen: the two clash, and its change is held back, and it says so.
  await renameScreen(page, 'Mine');
  const notice = page.getByRole('alert').filter({ hasText: 'saved somewhere else' });
  await expect(notice).toBeVisible();
  await expect(notice).toContainText('1 thing changed in both');
  expect(await nameOf()).toBe('Theirs');

  // Keep mine saves this tab's board over the other's.
  await notice.getByRole('button', { name: 'Keep mine' }).click();
  await expect.poll(nameOf).toBe('Mine');
  await expect(notice).toBeHidden();

  // Reload drops what this tab changed and opens what the project holds: the name the other tab gives now, which
  // Keep mine had left out.
  await open(other);
  await renameScreen(other, 'Again');
  await expect.poll(nameOf).toBe('Again');
  await page.bringToFront();
  await renameScreen(page, 'Third');
  await expect(notice).toBeVisible();
  await notice.getByRole('button', { name: 'Reload' }).click();
  await expect(page.locator('.device-label .device-name').first()).toHaveText('Again');
  await expect(notice).toBeHidden();
});

test('a tab that missed another tab’s save merges it in when they changed different things', async ({
  page,
  context,
  request,
}) => {
  const api = '/__canvas/api/board/saved';
  const saved = async () => (await request.get(api)).json();
  await page.route('**/__canvas/api/events*', (route) => route.abort());
  await open(page);
  await page.keyboard.press('f');
  await expect.poll(async () => (await saved())?.frames?.length).toBe(2);

  const other = await context.newPage();
  await open(other);
  await other.keyboard.press('n');
  await other.keyboard.press('Escape');
  await expect.poll(async () => (await saved())?.notes?.length).toBe(1);

  // This tab adds a screen without having heard of the note: its save is held back, merged, and sent again.
  await page.keyboard.press('f');
  await expect(page.locator('.device')).toHaveCount(3);
  await expect(page.locator('.note')).toHaveCount(1);
  await expect.poll(async () => (await saved())?.frames?.length).toBe(3);
  expect((await saved()).notes).toHaveLength(1);
  const added = page.getByRole('alert').filter({ hasText: 'were added to this board' });
  await expect(added).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'saved somewhere else' })).toBeHidden();
  await added.getByRole('button', { name: 'Dismiss' }).click();
  await expect(added).toBeHidden();

  // Undo takes back this tab's screen only; the other tab's note stays.
  await page.locator('.stage').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(page.locator('.note')).toHaveCount(1);
});

test('a board that keeps failing to save says so, and says no more once a save lands', async ({ page, request }) => {
  const api = '/__canvas/api/board/saved';
  const saved = async () => (await request.get(api)).json();
  const refuse = (route: { abort: () => Promise<void>; fallback: () => Promise<void> }, method: string) =>
    method === 'POST' ? route.abort() : route.fallback();
  await open(page);
  await page.keyboard.press('f');
  await expect.poll(async () => (await saved())?.frames?.length).toBe(2);

  // The server can't be reached for saves: the first failure is retried quietly, and a second says what's going on.
  await page.route(`**${api}`, (route) => refuse(route, route.request().method()));
  await page.keyboard.press('f');
  await expect(page.locator('.device')).toHaveCount(3);
  const notice = page.getByRole('status').filter({ hasText: "isn't being saved to the project" });
  await expect(notice).toBeVisible({ timeout: 20_000 });
  await expect(notice).toContainText('kept in this browser');
  expect((await saved()).frames).toHaveLength(2);

  // Saves get through again (the wait between tries is up to 30 s, so the next change doesn't wait for it): the board
  // lands in the project, with what the failed saves held, and the notice goes.
  await page.unroute(`**${api}`);
  await page.keyboard.press('f');
  await expect.poll(async () => (await saved())?.frames?.length).toBe(4);
  await expect(notice).toBeHidden();
});

test('a toolbar menu opened with Enter is used with the arrows, and gives the focus back when a row is chosen', async ({
  page,
}) => {
  await open(page);
  const zoom = page.getByRole('button', { name: /^Zoom, / });
  const menu = page.getByRole('menu', { name: 'Zoom' });
  // A row that can't be chosen now (Zoom to selection, with nothing selected) is passed over.
  const rows = menu.locator('[role="menuitem"]:not(:disabled)');

  // Opened with Enter, its first row has the focus; Down and Up move, End goes to the last, and Up from the first wraps.
  await zoom.focus();
  await page.keyboard.press('Enter');
  await expect(rows.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(rows.nth(1)).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(rows.last()).toBeFocused();
  await page.keyboard.press('Home');
  await expect(rows.first()).toBeFocused();

  // Choosing a row closes the menu and puts the focus back on its button, not nowhere.
  await page.keyboard.press('Enter');
  await expect(menu).toHaveCount(0);
  await expect(zoom).toBeFocused();

  // Opened with the pointer, the menu leaves the focus where it was.
  await zoom.click();
  await expect(menu).toBeVisible();
  await expect(rows.first()).not.toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
});

test('the tool group is one tab stop: the arrow keys move along it, wrapping, and Enter chooses', async ({ page }) => {
  await open(page);
  // A new screen starts at its device's height and takes its page's once that is measured. Compared below, so wait.
  await expect(page.locator('.device').first()).not.toHaveCSS('height', '800px');
  await screenSettled(page, 0);
  const radio = (name: string) => page.getByRole('radio', { name, exact: true });
  await radio('Inspect').click();
  await expect(radio('Inspect')).toHaveAttribute('tabindex', '0');
  await expect(radio('Hand')).toHaveAttribute('tabindex', '-1');

  // With a screen selected, the arrow is still the group's: it moves along the tools and doesn't nudge the screen.
  await page.locator('.device-name').first().click();
  await expect(page.locator('.device.is-selected')).toHaveCount(1);
  const before = await page.locator('.device').first().boundingBox();
  await radio('Inspect').focus();
  await page.keyboard.press('ArrowRight');
  await expect(radio('Hand')).toBeFocused();
  expect(await page.locator('.device').first().boundingBox()).toEqual(before);
  // Moving along chooses nothing: a tool passed over would show its layer. Enter chooses.
  await expect(radio('Inspect')).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Enter');
  await expect(radio('Hand')).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(radio('Interact with the page')).toBeFocused();

  // Before the first, round to the last; past the last, round to the first.
  await radio('Inspect').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(radio('Draw a screen')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(radio('Connector')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(radio('Inspect')).toBeFocused();
  await expect(radio('Hand')).toHaveAttribute('aria-checked', 'true');
});
