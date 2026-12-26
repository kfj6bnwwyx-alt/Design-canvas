import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { connectClaude, inspectorStarted, screen } from './helpers.ts';

// Show similar (SPEC.md, "Show similar"): with an element selected, everything like it is outlined in every screen and
// counted per screen, a resting screen is woken to be counted, and an edit sent says how many there are.

const toggle = (p: Page) => p.getByRole('switch', { name: /Show similar/ });
const rows = (p: Page) => p.locator('.similar-screens li');
const total = (p: Page) => p.locator('.similar-total');
const shots = process.env.CANVAS_SHOTS;

test.describe('across two pages', () => {
  const frame = (id: string, at: string, x: number) => ({ id, path: at, device: 'Tablet', x, y: 0 });
  /** How many outlines a screen shows, as its inspector says (they are in a closed shadow root). */
  const outlined = (p: Page, i: number) => screen(p, i).locator('canvas-inspector-overlay');

  /** Show similar is on, with the counts the fixture starts with and its element still selected, and stays so. */
  const stillOn = async (page: Page) => {
    // Past the time an element not found again is given.
    await page.waitForTimeout(6000);
    await expect(outlined(page, 0)).toHaveAttribute('data-similar', '2');
    await expect(outlined(page, 1)).toHaveAttribute('data-similar', '2');
    await expect(total(page)).toHaveText('4 on 2 screens');
    await expect(toggle(page)).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('.sel-name')).toHaveText('article.card');
  };

  test.beforeEach(async ({ page, request }) => {
    await request.post('/__canvas/api/board/saved', {
      data: {
        version: 2,
        frames: [frame('f_one', '/similar.html', 0), frame('f_two', '/similar-more.html', 900)],
        notes: [],
        connectors: [],
      },
    });
    await page.goto('/__canvas/');
    for (const i of [0, 1]) await inspectorStarted(page, i);
    await screen(page, 0).locator('.card h2').first().hover();
    // The card itself, by its padding.
    await screen(page, 0)
      .locator('.card')
      .first()
      .click({ position: { x: 6, y: 6 } });
    await expect(page.locator('.sel-name')).toHaveText('article.card');
  });

  test.afterEach(async ({ request }) => {
    await request.post('/__canvas/api/edits/withdraw', { data: {} });
    await request.delete('/__canvas/api/board/saved');
  });

  const line = (p: Page) => p.getByRole('region', { name: 'Show similar turned off' });
  const again = (p: Page) => p.getByRole('button', { name: 'Pick it again' });

  test('says Show similar went off when its element is replaced with other words, and picks it again', async ({
    page,
  }) => {
    await toggle(page).click();
    await expect(total(page)).toHaveText('4 on 2 screens');
    await screen(page, 0)
      .locator('.card')
      .first()
      .evaluate((el) => {
        const card = el.cloneNode(true) as Element;
        card.innerHTML = '<h2>Invoices</h2><p>7 unpaid</p><a href="/similar-more.html">See all</a>';
        el.replaceWith(card);
      });
    await expect(line(page)).toContainText('Show similar is off: “Orders 12 new See all”', { timeout: 15_000 });
    await expect(toggle(page)).toHaveCount(0);
    for (const i of [0, 1]) await expect(outlined(page, i)).not.toHaveAttribute('data-similar');

    // Several cards could be it: nothing is picked until one is chosen.
    await again(page).focus();
    await page.keyboard.press('Enter');
    const matches = line(page).getByRole('list', { name: 'Likely matches' }).getByRole('button');
    await expect(matches).toHaveCount(3);
    await expect(matches.filter({ hasText: 'Refunds None See all' })).toHaveCount(1);
    await expect(page.locator('.sel-name')).toHaveCount(0);
    if (shots) await page.locator('.panel').screenshot({ path: path.join(shots, 'similar-let-go-matches.png') });

    await matches.filter({ hasText: 'Invoices' }).click();
    await expect(line(page)).toHaveCount(0);
    await expect(toggle(page)).toHaveAttribute('aria-checked', 'true');
    await expect(total(page)).toHaveText('4 on 2 screens');
    await expect(outlined(page, 0)).toHaveAttribute('data-similar', '2');
  });

  test('picks the one likely match at once, says when there is none, and lets the line go', async ({ page }) => {
    const quote = screen(page, 0).locator('blockquote');
    const rewrite = (text: string) =>
      quote.evaluate((el, words) => {
        const next = el.cloneNode() as Element;
        next.textContent = words;
        el.replaceWith(next);
      }, text);
    await quote.click();
    await expect(page.locator('.sel-name')).toHaveText('blockquote');
    await toggle(page).click();
    await rewrite('Changed words');
    await expect(line(page)).toContainText('“Odd one out”', { timeout: 15_000 });
    if (shots) await page.locator('.panel').screenshot({ path: path.join(shots, 'similar-let-go-line.png') });
    await again(page).click();
    await expect(page.locator('.sel-name')).toHaveText('blockquote');
    await expect(toggle(page)).toHaveAttribute('aria-checked', 'true');
    await expect(line(page)).toHaveCount(0);

    await quote.evaluate((el) => el.remove());
    await expect(line(page)).toContainText('“Changed words”', { timeout: 15_000 });
    await again(page).click();
    await expect(line(page)).toContainText('It isn’t on the page now.');
    await line(page).getByRole('button', { name: 'Dismiss' }).click();
    await expect(line(page)).toHaveCount(0);
    await expect(page.locator('.first-moves')).toBeVisible();
  });

  test('says nothing when the person lets the element go, and drops the line when something is selected', async ({
    page,
  }) => {
    await toggle(page).click();
    // From a checkbox Esc is the field's, not the board's.
    await toggle(page).blur();
    await page.keyboard.press('Escape');
    await expect(page.locator('.first-moves')).toBeVisible();
    await expect(line(page)).toHaveCount(0);

    const card = screen(page, 0).locator('.card').nth(2);
    await card.click({ position: { x: 6, y: 6 } });
    await toggle(page).click();
    await card.evaluate((el) => el.remove());
    await expect(line(page)).toContainText('“Refunds', { timeout: 15_000 });
    await screen(page, 0).locator('h2').first().click();
    await expect(page.locator('.sel-name')).toBeVisible();
    await expect(line(page)).toHaveCount(0);
  });

  test('outlines what is like the selection in both screens, less the odd ones, and counts it', async ({ page }) => {
    await expect(toggle(page)).toHaveAttribute('aria-checked', 'false');
    await toggle(page).click();
    // Two others here (the open one is one of them, the odd one isn't), two there (the promo isn't).
    await expect(outlined(page, 0)).toHaveAttribute('data-similar', '2');
    await expect(outlined(page, 1)).toHaveAttribute('data-similar', '2');
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).nth(0)).toContainText('/similar.html');
    await expect(rows(page).nth(0).locator('.similar-count')).toHaveText('2');
    await expect(rows(page).nth(1).locator('.similar-count')).toHaveText('2');
    await expect(total(page)).toHaveText('4 on 2 screens');
    if (shots) {
      await page.screenshot({ path: path.join(shots, 'outlines-two-screens.png') });
      await page.locator('.selection').screenshot({ path: path.join(shots, 'counts-in-the-panel.png') });
    }

    // The page itself is as it was: nothing is written to its elements.
    expect(
      await screen(page, 1)
        .locator('.card')
        .first()
        .evaluate((el) => el.outerHTML),
    ).not.toMatch(/style|data-/);

    // A card added by the page is outlined and counted too.
    await screen(page, 1)
      .locator('.cards')
      .evaluate((el) => el.append((el.firstElementChild as Element).cloneNode(true)));
    await expect(outlined(page, 1)).toHaveAttribute('data-similar', '3');
    await expect(total(page)).toHaveText('5 on 2 screens');

    await toggle(page).click();
    for (const i of [0, 1]) await expect(outlined(page, i)).not.toHaveAttribute('data-similar');
    await expect(rows(page)).toHaveCount(0);
  });

  test('a match is taken out by the × on its outline, stays out when looked for again, and can be put back', async ({
    page,
  }) => {
    await toggle(page).click();
    await expect(total(page)).toHaveText('4 on 2 screens');
    // The × sits on the top right corner of the second card's outline.
    // A box on the board's page, so the screen's zoom is in it.
    const box = await screen(page, 0).locator('.card').nth(1).boundingBox();
    if (!box) throw new Error('no card');
    await page.mouse.click(box.x + box.width - 1, box.y + 1);
    await expect(outlined(page, 0)).toHaveAttribute('data-similar', '1');
    await expect(total(page)).toHaveText('3 on 2 screens');
    await expect(rows(page).nth(0).locator('.similar-count')).toHaveText('1');
    await expect(rows(page).nth(1).locator('.similar-count')).toHaveText('2');
    await expect(page.locator('.similar')).not.toContainText('Still counting');
    // The press took the match out, and selected nothing else.
    await expect(page.locator('.sel-name')).toHaveText('article.card');
    await expect(page.locator('.similar')).toContainText('1 taken out');

    // Off and on again, it's still out.
    await toggle(page).click();
    await toggle(page).click();
    await expect(total(page)).toHaveText('3 on 2 screens');
    await page.getByRole('button', { name: 'Put back' }).click();
    await expect(total(page)).toHaveText('4 on 2 screens');
    await expect(outlined(page, 0)).toHaveAttribute('data-similar', '2');
  });

  test('goes when something else is selected', async ({ page }) => {
    await toggle(page).click();
    await expect(outlined(page, 1)).toHaveAttribute('data-similar', '2');
    await screen(page, 0).locator('.card h2').first().click();
    await expect(page.locator('.sel-name')).toHaveText('h2');
    await expect(toggle(page)).toHaveAttribute('aria-checked', 'false');
    for (const i of [0, 1]) await expect(outlined(page, i)).not.toHaveAttribute('data-similar');
  });

  test('stays on across a page load, on the element the new page draws', async ({ page }) => {
    await toggle(page).click();
    await expect(total(page)).toHaveText('4 on 2 screens');
    const body = screen(page, 0).locator('body');
    await body.evaluate(() => {
      (window as unknown as { old?: true }).old = true;
      location.reload();
    });
    await expect.poll(() => body.evaluate(() => (window as unknown as { old?: true }).old ?? false)).toBe(false);
    await expect(outlined(page, 0)).toHaveAttribute('data-similar', '2');
    await expect(outlined(page, 1)).toHaveAttribute('data-similar', '2');
    await expect(total(page)).toHaveText('4 on 2 screens');
    await expect(toggle(page)).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('.sel-name')).toHaveText('article.card');
    if (shots) await page.screenshot({ path: path.join(shots, 'still-on-after-a-reload.png') });
  });

  test('stays on when the app draws the selected element afresh without a load', async ({ page }) => {
    await toggle(page).click();
    await expect(total(page)).toHaveText('4 on 2 screens');
    const first = screen(page, 0).locator('.card').first();
    // A component mounted afresh: another element with the same look and text, in the same place.
    await first.evaluate((el) => el.replaceWith(el.cloneNode(true)));
    await stillOn(page);
    if (shots) await page.screenshot({ path: path.join(shots, 'still-on-after-a-remount.png') });
  });

  test('stays on when the app takes the whole list out and draws it afresh a moment later', async ({ page }) => {
    await toggle(page).click();
    await expect(total(page)).toHaveText('4 on 2 screens');
    await screen(page, 0)
      .locator('.cards')
      .evaluate((el) => {
        const html = el.innerHTML;
        el.innerHTML = '';
        setTimeout(() => {
          el.innerHTML = html;
        }, 400);
      });
    await expect(screen(page, 0).locator('.card').first()).toBeVisible();
    await stillOn(page);
  });

  test('goes when the selected element is taken away, though the one beside it reads the same', async ({ page }) => {
    const cards = screen(page, 0).locator('.cards');
    await cards.evaluate((el) => {
      el.children[1].innerHTML = el.children[0].innerHTML;
      el.children[1].className = 'card';
    });
    await toggle(page).click();
    await expect(total(page)).toHaveText('4 on 2 screens');
    await cards.evaluate((el) => el.children[0].remove());
    await expect(page.locator('.sel-name')).toHaveCount(0, { timeout: 10_000 });
    for (const i of [0, 1]) await expect(outlined(page, i)).not.toHaveAttribute('data-similar');
  });

  test('counts again when something changes inside an open shadow root', async ({ page }) => {
    await toggle(page).click();
    await expect(total(page)).toHaveText('4 on 2 screens');
    const cards = screen(page, 1).locator('.cards');
    await cards.evaluate((el) => {
      const host = document.createElement('div');
      host.id = 'host';
      // A size of its own, so what changes inside it changes nothing outside.
      host.style.cssText = 'display:block;height:40px;overflow:hidden';
      host.attachShadow({ mode: 'open' }).append((el.firstElementChild as Element).cloneNode(true));
      el.append(host);
    });
    await expect(total(page)).toHaveText('5 on 2 screens');
    // Counted and settled, so nothing is waiting to be looked at again; then only the root changes.
    await expect(page.locator('.similar-status')).toHaveCount(0);
    await cards.evaluate((el) => {
      const root = el.querySelector('#host')?.shadowRoot as ShadowRoot;
      root.append((root.firstElementChild as Element).cloneNode(true));
    });
    await expect(total(page)).toHaveText('6 on 2 screens');
    await expect(outlined(page, 1)).toHaveAttribute('data-similar', '4');
  });

  test('an edit sent says how many there are, and Claude reads it', async ({ page }) => {
    await toggle(page).click();
    await expect(total(page)).toHaveText('4 on 2 screens');
    // Whole: while a page is still arriving the edit would say "at least".
    await expect(page.locator('.similar-status')).toHaveCount(0);
    const size = page.locator('.field[title="font-size"] input');
    await size.click();
    await size.press('Shift+ArrowUp');
    await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
    await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
    const [edit] = await page.request.get('/__canvas/api/edits').then((r) => r.json());
    // The one edited is counted with them: five on two screens.
    expect(edit.similar).toEqual({ count: 5, screens: 2 });

    const claude = await connectClaude();
    const read = await claude.readResource({ uri: `canvas://edits/${edit.id}/context` });
    await claude.close();
    expect(JSON.parse((read.contents[0] as { text: string }).text)).toMatchObject({
      similarOnBoard: { count: 5, screens: 2 },
      sharedComponentLikely: true,
    });
    await page.getByRole('button', { name: 'Discard edit' }).click();
  });
});

test.describe('sibling variants', () => {
  test.beforeEach(async ({ page, request }) => {
    const frames = [{ id: 'f_variants', path: '/similar-variants.html', device: 'Tablet', x: 0, y: 0 }];
    await request.post('/__canvas/api/board/saved', { data: { version: 2, frames, notes: [], connectors: [] } });
    await page.goto('/__canvas/');
    await inspectorStarted(page, 0);
    await screen(page, 0).locator('.btn-primary').first().click();
    await expect(page.locator('.sel-name')).toHaveText('button.btn');
  });

  test.afterEach(async ({ request }) => {
    await request.post('/__canvas/api/edits/withdraw', { data: {} });
    await request.delete('/__canvas/api/board/saved');
  });

  test('count as like it, the panel says how many are variants, and so does the edit sent', async ({ page }) => {
    await toggle(page).click();
    // The secondary beside it, the danger one and the wide one; not the one with a class of no kin, nor the link.
    await expect(screen(page, 0).locator('canvas-inspector-overlay')).toHaveAttribute('data-similar', '3');
    await expect(total(page)).toHaveText('3 on 1 screen, 3 variants');
    await expect(page.locator('.similar-status')).toHaveCount(0);
    if (shots) await page.locator('.selection').screenshot({ path: path.join(shots, 'similar-variants.png') });
    const size = page.locator('.field[title="font-size"] input');
    await size.click();
    await size.press('Shift+ArrowUp');
    await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
    await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
    const [edit] = await page.request.get('/__canvas/api/edits').then((r) => r.json());
    expect(edit.similar).toEqual({ count: 4, variants: 3, screens: 1 });
  });
});

test.describe('with screens at rest', () => {
  // A canvas of its own, in front of a site this file serves: six screens of one page, which stay live, and four of
  // pages of their own, which rest.
  const W = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
  const SITE = 5250 + W;
  const CANVAS = 4696 + 4 * W;
  const SCREENS = 10;
  const LIVE = 6;
  const REST_AFTER = 2000;

  const card = (title: string) => `<article class="card"><h2>${title}</h2><p>Text</p></article>`;
  const body = (cards: number) =>
    `<!doctype html><title>Cards</title><style>body{margin:0}.card{padding:20px}.tall{height:1000px}</style>
${Array.from({ length: cards }, (_, i) => card(`Card ${i}`)).join('')}<article class="card">Odd</article><div class="tall"></div>`;

  let site: http.Server;
  let canvas: ChildProcess;
  let project: string;
  /** How long a page of its own takes to answer, so loads overlap if they are let. */
  let slow = 0;
  let inFlight = 0;
  let mostInFlight = 0;

  const id = (i: number) => `f_similar${i}`;
  const device = (p: Page, i: number) => p.locator(`[data-canvas-item="frame:${id(i)}"]`);
  const live = (p: Page, i: number) => device(p, i).locator('> iframe');
  const resting = (p: Page) => p.locator('.device.is-resting');

  test.use({ baseURL: `http://localhost:${CANVAS}` });

  test.beforeAll(async () => {
    project = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-e2e-similar-'));
    await fs.writeFile(path.join(project, 'package.json'), '{}');
    await fs.mkdir(path.join(project, '.canvas'));
    const frames = Array.from({ length: SCREENS }, (_, i) => ({
      id: id(i),
      path: i < LIVE ? '/' : `/p${i}`,
      device: 'Mobile',
      x: (i % 5) * 500,
      y: Math.floor(i / 5) * 1300,
    }));
    const board = { version: 2, frames, notes: [], connectors: [] };
    await fs.writeFile(path.join(project, '.canvas', 'board.json'), JSON.stringify(board));
    site = http.createServer((req, res) => {
      const { pathname } = new URL(req.url ?? '/', 'http://x');
      const html = { 'content-type': 'text/html; charset=utf-8' };
      if (pathname === '/') return res.writeHead(200, html).end(body(3));
      if (!/^\/p\d$/.test(pathname)) return res.writeHead(404).end();
      mostInFlight = Math.max(mostInFlight, ++inFlight);
      setTimeout(() => {
        inFlight--;
        res.writeHead(200, html).end(body(2));
      }, slow);
    });
    await new Promise<void>((resolve) => site.listen(SITE, '127.0.0.1', resolve));
    const args = ['bin/canvas.js', '--target', `http://localhost:${SITE}`, '--port', String(CANVAS)];
    args.push('--app-port', String(CANVAS + 1), '--draft-port', String(CANVAS + 2), '--project', project);
    canvas = spawn('node', args, { stdio: 'ignore' });
    const up = () =>
      fetch(`http://localhost:${CANVAS}/__canvas/`).then(
        (r) => r.ok,
        () => false,
      );
    await expect.poll(up, { timeout: 20_000 }).toBe(true);
  });

  test.afterAll(async () => {
    canvas?.kill();
    site?.closeAllConnections();
    site?.close();
    await fs.rm(project, { recursive: true, force: true });
  });

  test('wakes them two at a time to be counted, says it is still counting, and lets them rest again', async ({
    page,
  }) => {
    test.setTimeout(150_000);
    slow = 0;
    await page.goto(`/__canvas/?rest-after=${REST_AFTER}`);
    await expect(live(page, 0)).toHaveCount(1);
    await page.mouse.move(5, 450);
    await expect(resting(page)).toHaveCount(SCREENS - LIVE, { timeout: 60_000 });

    slow = 1500;
    mostInFlight = 0;
    const box = await device(page, 0).boundingBox();
    if (!box) throw new Error('the first screen is not on the board');
    // The first card, by its padding: the board is zoomed out, so the point goes through the screen's own scale.
    await page.mouse.click(box.x + (8 * box.width) / 390, box.y + (8 * box.width) / 390);
    await expect(page.locator('.sel-name')).toHaveText('article.card');
    await toggle(page).click();
    await expect(page.locator('.similar-status')).toContainText('Still counting');
    await expect(rows(page).nth(LIVE).locator('.similar-count')).toHaveText('…');
    if (shots) {
      await rows(page).last().scrollIntoViewIfNeeded();
      await page.locator('.selection').screenshot({ path: path.join(shots, 'still-counting.png') });
    }

    // Two others on the first screen, three on each of the five that show its page, two on each of the four that rested.
    await expect(total(page)).toHaveText('25 on 10 screens', { timeout: 60_000 });
    await expect(page.locator('.similar-status')).toHaveCount(0);
    await expect(rows(page).nth(LIVE).locator('.similar-count')).toHaveText('2');
    expect(mostInFlight).toBeLessThanOrEqual(2);
    expect(mostInFlight).toBeGreaterThan(0);

    // Counted, they rest again, and the count stands.
    await page.mouse.move(5, 450);
    await expect(resting(page)).toHaveCount(SCREENS - LIVE, { timeout: 60_000 });
    await expect(total(page)).toHaveText('25 on 10 screens');
    // What stands in for them is outlined as they were.
    const shown = device(page, LIVE).locator('.device-snapshot iframe').contentFrame();
    await expect(shown.locator('canvas-inspector-overlay')).toHaveAttribute('data-similar', '2');

    // The edit counts each page once: three on the page shown six times, two on each of the others.
    const size = page.locator('.field[title="font-size"] input');
    await size.click();
    await size.press('Shift+ArrowUp');
    await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
    await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
    const [edit] = await page.request.get('/__canvas/api/edits').then((r) => r.json());
    expect(edit.similar).toEqual({ count: 11, screens: 10 });
    await page.getByRole('button', { name: 'Discard edit' }).click();
  });
});
