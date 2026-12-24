import fs from 'node:fs';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { inspectorStarted, screen, screenSettled } from './helpers.ts';

// The canvas writing an edit that only swaps one class for another in the source itself, once someone has turned that
// on and pressed the button on the edit's row: on a static site that shows a change only when it loads again, and on
// Vite, whose watcher has to hear the write.
test.setTimeout(60_000);

const STATIC = { at: 'http://localhost:4520', file: path.resolve('fixtures/direct-swap/index.html') };
const VITE = { at: 'http://localhost:4530', file: path.resolve('fixtures/direct-swap-vite/src/Card.tsx') };
const OFF = { at: 'http://localhost:4540', file: STATIC.file };
const originals = new Map([STATIC, VITE].map(({ file }) => [file, fs.readFileSync(file)]));
const now = (file: string) => fs.readFileSync(file, 'utf8');
const untouched = (file: string) => expect(fs.readFileSync(file).equals(originals.get(file) as Buffer)).toBe(true);

test.afterEach(async ({ request }) => {
  for (const [file, was] of originals) if (!fs.readFileSync(file).equals(was)) fs.writeFileSync(file, was);
  for (const { at } of [STATIC, VITE, OFF]) {
    const held = await request.get(`${at}/__canvas/api/edits`).then((r) => r.json());
    for (const e of held) await request.post(`${at}/__canvas/api/edits/withdraw`, { data: { id: e.id } });
    await request.delete(`${at}/__canvas/api/board/saved`);
  }
});

const SWITCH = 'Write simple class swaps directly';
const direct = (page: Page) => page.locator('.edit-direct');
const button = (page: Page) => direct(page).getByRole('button');
const state = (page: Page) => page.locator('.edit-state');
const send = (page: Page) => page.getByRole('button', { name: /^Send 1 edit to Claude$/ });

async function open(page: Page, { at }: { at: string }) {
  await page.goto(`${at}/__canvas/`);
  await inspectorStarted(page, 0);
  await screenSettled(page, 0);
}

/** Give an element the next padding up its scale, which is one class for another. */
async function stepPadding(page: Page, selector: string, name: string) {
  await screen(page, 0).locator(selector).first().click();
  await expect(page.locator('.sel-name')).toHaveText(name);
  await page.locator('.field[title^="padding-top"] input').press('ArrowUp');
  await expect(page.locator('.changes .vals')).toHaveCount(1);
}

const turnOn = (page: Page) => page.getByRole('switch', { name: SWITCH }).check();
const undo = (page: Page) => page.getByRole('button', { name: 'Undo', exact: true }).click();

/** Requests to find, write or put back, from now on. */
function askedDirect(page: Page) {
  const asked: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/edits/direct'))
      asked.push(new URL(r.url()).pathname.replace('/__canvas/api/edits/', ''));
  });
  return asked;
}

test('writes the class where it is, and verifies once the static page has loaded again', async ({ page }) => {
  await open(page, STATIC);
  await stepPadding(page, '.card', 'section.card');
  await turnOn(page);
  await expect(button(page)).toHaveText('Apply directly· index.html:9');
  await expect(send(page)).toBeEnabled();
  untouched(STATIC.file);
  await button(page).click();
  await expect(state(page)).toContainText('Written by the canvas: index.html:9 pt-4 → pt-5');
  expect(now(STATIC.file)).toBe(originals.get(STATIC.file)?.toString().replace('card pt-4', 'card pt-5'));
  await expect(state(page)).toContainText('Verified', { timeout: 25_000 });
  // None went to Claude.
  await expect(page.getByRole('button', { name: 'Nothing to send' })).toBeDisabled();
  // From the file, not a preview.
  await expect(screen(page, 0).locator('.card')).toHaveClass('card pt-5');
  await expect(direct(page)).toHaveCount(0);
});

test('Vite hears the write, and the page takes it without a reload', async ({ page }) => {
  await open(page, VITE);
  const clicks = screen(page, 0).getByRole('button');
  await clicks.evaluate((el) => (el as HTMLElement).click());
  await expect(clicks).toHaveText('Clicked 1 times');
  await stepPadding(page, '.card', 'article.card');
  await turnOn(page);
  await expect(button(page)).toHaveText('Apply directly· Card.tsx:2');
  await expect(direct(page)).toContainText('changes 3 like it');
  await button(page).click();
  await expect(state(page)).toContainText('Verified', { timeout: 25_000 });
  await expect(state(page)).toContainText('Written by the canvas: src/Card.tsx:2 pt-4 → pt-5');
  await expect(screen(page, 0).locator('.card.pt-5')).toHaveCount(3);
  await expect(clicks).toHaveText('Clicked 1 times');
});

test('says why an edit is left to Claude, with nothing to press', async ({ page }) => {
  await open(page, STATIC);
  await stepPadding(page, '.row', 'li.row');
  await turnOn(page);
  await expect(direct(page)).toHaveText(/^Can’t apply directly: .*\(2 found\)\.$/);
  await expect(button(page)).toHaveCount(0);
  await expect(send(page)).toBeEnabled();

  await open(page, VITE);
  await stepPadding(page, '.tip', 'p.tip');
  await turnOn(page);
  await expect(direct(page)).toHaveText(/^Can’t apply directly: .*condition/);
  await expect(button(page)).toHaveCount(0);
});

test('puts back a write the page does not show, to the byte', async ({ page }) => {
  await open(page, STATIC);
  await stepPadding(page, '.note', 'section.note');
  await turnOn(page);
  await button(page).click();
  await expect.poll(() => now(STATIC.file)).toContain('note pt-7');
  const [became, measured] = [state(page).first(), state(page).nth(1)];
  await expect(became).toHaveText('Put back: index.html:11 pt-7 → pt-6', { timeout: 30_000 });
  // The measurement alone, and the whole reason in its title and for a screen reader.
  await expect(measured.locator('[aria-hidden]')).toHaveText('padding-top: wanted 28px, got 0px');
  const whole = /the page was reloaded after the apply.*Put back by the canvas: index\.html:11/;
  await expect(measured).toHaveAttribute('title', whole);
  await expect(measured.locator('.sr-only')).toHaveText(whole);
  await expect(direct(page)).toHaveText('Written, but the page didn’t show it.');
  untouched(STATIC.file);
  await expect(send(page)).toBeEnabled();
  await expect(button(page)).toHaveCount(0);
});

test('undo leaves the source alone, and Put back directly takes the write back', async ({ page }) => {
  await open(page, VITE);
  await stepPadding(page, '.card', 'article.card');
  await turnOn(page);
  await button(page).click();
  await expect(state(page)).toContainText('Verified', { timeout: 25_000 });
  await undo(page);
  await expect(button(page)).toHaveText('Put back directly· Card.tsx:2');
  expect(now(VITE.file)).toContain('card pt-5');
  await button(page).click();
  await expect(state(page)).toContainText('Verified', { timeout: 25_000 });
  untouched(VITE.file);
  await expect(screen(page, 0).locator('.card.pt-4')).toHaveCount(3);
});

test('asks nothing and offers nothing until it is turned on, in this browser', async ({ page }) => {
  const asked = askedDirect(page);
  await open(page, STATIC);
  await stepPadding(page, '.card', 'section.card');
  const toggle = page.getByRole('switch', { name: SWITCH });
  await expect(toggle).not.toBeChecked();
  // Longer than a look at the source waits.
  await page.waitForTimeout(1500);
  await expect(direct(page)).toHaveCount(0);
  expect(asked).toEqual([]);

  await toggle.check();
  await expect(button(page)).toBeVisible();
  expect(asked).toEqual(['direct/find']);
  await page.reload();
  await expect(toggle).toBeChecked();
  await expect(button(page)).toBeVisible();
  await toggle.uncheck();
  await expect(direct(page)).toHaveCount(0);
  untouched(STATIC.file);
});

test('has no switch on a canvas started with --no-direct', async ({ page, request }) => {
  const asked = askedDirect(page);
  await open(page, OFF);
  // Even where this browser once had it on.
  const { projectKey } = await request.get(`${OFF.at}/__canvas/api/config`).then((r) => r.json());
  await page.evaluate((key) => localStorage.setItem(`canvas:direct:${key}`, 'on'), projectKey);
  await page.reload();
  await inspectorStarted(page, 0);
  await screenSettled(page, 0);
  await stepPadding(page, '.card', 'section.card');
  await expect(send(page)).toBeEnabled();
  await expect(page.getByRole('switch', { name: SWITCH })).toHaveCount(0);
  await page.waitForTimeout(1500);
  await expect(direct(page)).toHaveCount(0);
  expect(asked).toEqual([]);
});

test('is blocked, with the reason, while an agent works', async ({ page }) => {
  await open(page, STATIC);
  await stepPadding(page, '.card', 'section.card');
  await turnOn(page);
  await expect(button(page)).toHaveAttribute('aria-disabled', 'false');
  const claude = (what: string, data: unknown) =>
    page.request.post(`${STATIC.at}/__canvas/api/claude/${what}`, { data, headers: { origin: STATIC.at } });
  // This run waits for a yes that never comes.
  expect((await claude('ask', { prompt: 'change the source', target: { kind: 'board' } })).ok()).toBe(true);
  await expect(button(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(button(page)).toHaveAccessibleDescription(/^Claude is working/);
  await expect(button(page)).toHaveAttribute('title', /^Claude is working/);
  await button(page).click({ force: true });
  await claude('stop', {});
  await expect(button(page)).toHaveAttribute('aria-disabled', 'false');
  untouched(STATIC.file);
});

test('a page’s own script, and a click no hand made, write nothing', async ({ page }) => {
  const { at } = STATIC;
  await page.addInitScript((shell) => {
    if (window.parent === window) return;
    new BroadcastChannel('forged-direct').onmessage = async ({ data }) => {
      window.focus();
      for (const type of ['shortcut', 'apply-direct', 'direct', 'click'])
        for (const action of ['apply-direct', 'apply', 'send'])
          window.parent.postMessage({ channel: 'canvas', type, action, id: data.edit.id }, '*');
      const said: string[] = [];
      for (const [name, body] of [
        ['direct/find', { edit: data.edit }],
        ['direct', { edit: data.edit }],
        ['direct/put-back', { id: data.edit.id }],
      ] as const)
        for (const mode of ['cors', 'no-cors'] as const)
          said.push(
            await fetch(`${shell}/__canvas/api/edits/${name}`, {
              method: 'POST',
              mode,
              body: JSON.stringify(body),
            }).then(
              (r) => r.type,
              () => 'refused',
            ),
          );
      console.log(`forged-direct: ${said.join(' ')}`);
    };
  }, at);
  await open(page, STATIC);
  await stepPadding(page, '.card', 'section.card');
  await turnOn(page);
  const found = page.waitForRequest((r) => r.url().endsWith('/direct/find'));
  await expect(button(page)).toBeVisible();
  const { edit } = (await found).postDataJSON();

  // From another tab, so that nothing here counts as a person's doing in this one.
  const other = await page.context().newPage();
  await other.goto('http://localhost:4521/');
  const done = page.waitForEvent('console', (line) => line.text().startsWith('forged-direct'));
  await other.evaluate((data) => new BroadcastChannel('forged-direct').postMessage(data), { edit });
  // A page can't read any answer, and the server answers a page of another origin with nothing but a refusal.
  expect((await done).text()).toBe('forged-direct: refused opaque refused opaque refused opaque');
  untouched(STATIC.file);

  const asked = askedDirect(page);
  await button(page).evaluate((el) => {
    (el as HTMLElement).click();
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await page.waitForTimeout(1000);
  expect(asked).toEqual([]);
  untouched(STATIC.file);
  await expect(state(page)).not.toContainText('Written');
  // The same button, pressed by hand.
  await button(page).click();
  await expect.poll(() => now(STATIC.file)).toContain('card pt-5');
});
