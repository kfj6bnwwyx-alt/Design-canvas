import fs from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, open, screen } from './helpers.ts';

clearBoardBeforeEach();

const DRAFTS = 'fixtures/vite-react/.canvas/drafts';
test.afterEach(() => fs.rm(DRAFTS, { recursive: true, force: true }));

// Anything Playwright runs in a page counts as a user's activity there, for about five seconds. So what's forged here
// comes from a script already in the page, set off from another tab, and the flows wait out what came before.
const QUIET = 5500;
const CHANNEL = 'forged-shortcuts';
const MOVED = 'forged-shortcuts: the board moved';

/** `late` is how long the script holds what it sends, as a busy machine would. */
async function plantScript(page: Page, late = 0) {
  await page.addInitScript(
    ([channel, wait]) => {
      if (window.parent === window) return;
      const post = (msgs: Record<string, unknown>[]) => {
        for (const msg of msgs) window.parent.postMessage({ channel: 'canvas', ...msg }, '*');
      };
      new BroadcastChannel(channel as string).onmessage = (e) => {
        // A page can move focus into itself with no help, so that says nothing about who pressed what.
        window.focus();
        if (wait) setTimeout(post, wait as number, e.data);
        else post(e.data);
      };
    },
    [CHANNEL, late] as const,
  );
}

/**
 * Waits for the board to move, told by the page itself. Asking the page would count as someone's activity there, and
 * a forged shortcut that arrived just after the question would be let through by the flow's own doing.
 */
async function boardMoves(page: Page) {
  const said = page.waitForEvent('console', (line) => line.text() === MOVED);
  await page.locator('.world').evaluate((world, word) => {
    const seen = new MutationObserver(() => {
      seen.disconnect();
      console.log(word);
    });
    seen.observe(world, { attributes: true, attributeFilter: ['style'] });
  }, MOVED);
  return () => said;
}

/** A way to set off the script, from a tab of the app's own whose activity doesn't reach this one. */
async function trigger(page: Page) {
  const tab = await page.context().newPage();
  await tab.goto('http://localhost:4420/');
  return (messages: Record<string, unknown>[]) =>
    tab.evaluate(([channel, msgs]) => new BroadcastChannel(channel as string).postMessage(msgs), [CHANNEL, messages]);
}

const shortcut = (action: string) => ({ type: 'shortcut', action });
const pan = { type: 'pan-by', dx: 25, dy: 25 };

const draftFiles = () => fs.readdir(DRAFTS).catch(() => [] as string[]);
const savedFrames = async (page: Page) => {
  const saved = await page.request.get('/__canvas/api/board/saved').then((r) => r.json());
  return saved?.frames?.length ?? 0;
};

/** Messages are handled in order, so once the pan after them has moved the board, the ones before it have been seen. */
async function sendAndSettle(page: Page, send: Awaited<ReturnType<typeof trigger>>, actions: string[]) {
  const moved = await boardMoves(page);
  await page.waitForTimeout(QUIET);
  await send([...actions.map(shortcut), pan]);
  await moved();
}

test('a forged add-draft writes no file and adds no screen', async ({ page }) => {
  // Late, so it lands after whatever the flow does next in the page.
  await plantScript(page, 300);
  await open(page);
  const send = await trigger(page);

  await sendAndSettle(page, send, ['add-draft', 'add-draft', 'add-draft']);
  // What a draft does is asynchronous, so give one that got through time to show.
  await page.waitForTimeout(500);

  expect(await draftFiles()).toEqual([]);
  await expect(page.locator('.device')).toHaveCount(1);
});

test('a forged delete leaves the selected screen on the board', async ({ page }) => {
  await plantScript(page);
  await open(page);
  const send = await trigger(page);
  await page.getByRole('button', { name: 'Add a screen' }).click();
  await expect(page.locator('.device')).toHaveCount(2);
  await expect.poll(() => savedFrames(page)).toBe(2);
  await page.locator('.device-label').first().click();
  await expect(page.getByRole('textbox', { name: 'Name of screen' })).toBeVisible();

  await sendAndSettle(page, send, ['delete']);
  await page.waitForTimeout(500);

  await expect(page.locator('.device')).toHaveCount(2);
  await expect(page.getByRole('textbox', { name: 'Name of screen' })).toBeVisible();
  expect(await savedFrames(page)).toBe(2);
});

test("a click on the board doesn't let a page's waiting delete through", async ({ page }) => {
  await plantScript(page);
  await open(page);
  const send = await trigger(page);
  await page.getByRole('button', { name: 'Add a screen' }).click();
  await expect(page.locator('.device')).toHaveCount(2);
  await expect.poll(() => savedFrames(page)).toBe(2);
  await page.waitForTimeout(QUIET);

  // The page sends one the moment the click has selected the screen, while the click counts as someone being there.
  await page.locator('.device-label').first().click();
  await expect(page.getByRole('textbox', { name: 'Name of screen' })).toBeVisible();
  const moved = await boardMoves(page);
  await send([shortcut('delete'), pan]);
  await moved();
  await page.waitForTimeout(500);

  await expect(page.locator('.device')).toHaveCount(2);
  expect(await savedFrames(page)).toBe(2);
});

test('forged undo, redo and the rest change nothing that is saved', async ({ page }) => {
  await plantScript(page);
  await open(page);
  const send = await trigger(page);
  await page.getByRole('button', { name: 'Add a screen' }).click();
  await expect(page.locator('.device')).toHaveCount(2);
  await expect.poll(() => savedFrames(page)).toBe(2);

  await sendAndSettle(page, send, ['undo', 'add-frame', 'add-note', 'tidy-up']);
  await page.waitForTimeout(500);

  await expect(page.locator('.device')).toHaveCount(2);
  await expect(page.locator('.note')).toHaveCount(0);
  expect(await savedFrames(page)).toBe(2);
});

test('a forged menu key, right-click or duplicate opens nothing and copies nothing', async ({ page }) => {
  await plantScript(page);
  await open(page);
  const send = await trigger(page);
  await page.locator('.device-label').first().click();
  await expect(page.getByRole('textbox', { name: 'Name of screen' })).toBeVisible();

  const moved = await boardMoves(page);
  await page.waitForTimeout(QUIET);
  await send([shortcut('context-menu'), { type: 'context-menu', x: 10, y: 10 }, shortcut('duplicate'), pan]);
  await moved();
  await page.waitForTimeout(500);

  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(page.locator('.device')).toHaveCount(1);
});

test('a harmless forged shortcut still runs, so the script really got through', async ({ page }) => {
  await plantScript(page);
  await open(page);
  const send = await trigger(page);
  await page.waitForTimeout(QUIET);

  await send([shortcut('help')]);

  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
});

test.describe('a key really pressed with focus in the screen still works', () => {
  /** Inspect mode keeps the page from taking focus on a click, but it gets there other ways: a text edit, or Tab. */
  async function focusInScreen(page: Page) {
    await screen(page, 0)
      .locator('body')
      .evaluate(() => window.focus());
    await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe('IFRAME');
  }

  test('adding a draft', async ({ page }) => {
    await open(page);
    await focusInScreen(page);

    await page.waitForTimeout(QUIET);
    await page.keyboard.press('d');
    await expect.poll(draftFiles).toEqual(['new-draft.html']);
    await expect(page.locator('.device')).toHaveCount(2);
  });

  test('undo and redo', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Add a screen' }).click();
    await expect(page.locator('.device')).toHaveCount(2);
    await focusInScreen(page);

    await page.waitForTimeout(QUIET);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.locator('.device')).toHaveCount(1);

    await page.waitForTimeout(QUIET);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect(page.locator('.device')).toHaveCount(2);
  });

  test('deleting the selected screen', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Add a screen' }).click();
    await expect(page.locator('.device')).toHaveCount(2);
    await page.locator('.device-label').first().click();
    await expect(page.getByRole('textbox', { name: 'Name of screen' })).toBeVisible();
    await focusInScreen(page);

    await page.waitForTimeout(QUIET);
    await page.keyboard.press('Backspace');
    await expect(page.locator('.device')).toHaveCount(1);
  });
});
