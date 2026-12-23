import { expect, test } from '@playwright/test';
import { bumpHeaderFont, clearBoardBeforeEach, connectClaude, inspectorStarted, open, screen } from './helpers.ts';

clearBoardBeforeEach();

// `screenshot_page` with `as_seen` pictures the snapshot kept, which may be a minute and a half old. With the screen
// open and live, the canvas asks it for a fresh one first (`snapshot-now`), and says the picture is from just now.

test('as_seen asks the live screen for a fresh snapshot first', async ({ page, request }) => {
  test.setTimeout(60_000);
  const start = Date.now();
  await open(page);
  await inspectorStarted(page, 0);
  // The screen is keeping snapshots once its first usual one for this load is kept (one from an earlier run isn't it).
  await expect
    .poll(
      async () =>
        (
          (await (await request.get('/__canvas/api/snapshots')).json()).snapshots as { page: string; takenAt: number }[]
        ).some((s) => s.page === '/' && s.takenAt >= start),
      { timeout: 40_000 },
    )
    .toBe(true);
  // The page changes after the usual snapshot would have been taken, and nothing the usual timing would send for a minute.
  const marker = `Fresh ${Date.now()}`;
  await screen(page, 0)
    .locator('.card-header')
    .first()
    .evaluate((el, text) => {
      el.setAttribute('data-fresh-marker', text);
      el.insertAdjacentHTML('afterend', `<p id="fresh-marker">${text}</p>`);
    }, marker);
  // Off the screen, so it isn't in use.
  await page.mouse.move(5, 450);

  const claude = await connectClaude();
  const r = await claude.callTool({ name: 'screenshot_page', arguments: { page: '/', as_seen: true } });
  await claude.close();
  expect(r.isError, JSON.stringify(r.content).slice(0, 300)).toBeFalsy();
  const text = (r.content as { type: string; text?: string }[]).find((c) => c.type === 'text')?.text ?? '';
  expect(text).toMatch(/just now/);

  const { snapshots } = await (await request.get('/__canvas/api/snapshots')).json();
  const kept = (snapshots as { id: string; page: string; width: number }[]).find(
    (s) => s.page === '/' && s.width === 1280,
  );
  expect(kept).toBeTruthy();
  const html = await (await request.get(`http://localhost:4430/__canvas-snapshot/${kept?.id}`)).text();
  expect(html).toContain(marker);
});

test('a saved copy wears the edits waiting in the canvas too', async ({ page, request }) => {
  test.setTimeout(60_000);
  await open(page);
  await inspectorStarted(page, 0);
  await expect
    .poll(
      async () =>
        ((await (await request.get('/__canvas/api/snapshots')).json()).snapshots as { page: string }[]).some(
          (s) => s.page === '/',
        ),
      { timeout: 40_000 },
    )
    .toBe(true);
  await bumpHeaderFont(page);
  const claude = await connectClaude();
  const shot = async (args: Record<string, unknown> = {}) => {
    const r = await claude.callTool({ name: 'screenshot_page', arguments: { page: '/', as_seen: true, ...args } });
    expect(r.isError, JSON.stringify(r.content).slice(0, 300)).toBeFalsy();
    const content = r.content as { type: string; data?: string; text?: string }[];
    return { png: content[0].data, said: content.find((c) => c.type === 'text')?.text ?? '' };
  };
  await expect.poll(async () => (await shot()).said, { timeout: 20_000 }).toContain('wears 1 edit waiting');
  const plain = await shot({ edits: false });
  expect(plain.said).toContain('not in this picture');
  expect((await shot()).png).not.toBe(plain.png);
  await page.getByRole('button', { name: 'Discard edit' }).click();
  await claude.close();
});
