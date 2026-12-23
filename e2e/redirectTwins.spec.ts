import { expect, test } from '@playwright/test';
import { clearBoardBeforeEach, connectClaude, open } from './helpers.ts';

clearBoardBeforeEach();

/** The board's first screen is named by its page's title, its address and its size. */
const FIRST = 'Fixture: Vite React · / · Laptop';

// A page added at an address the app sends elsewhere (fixtures/vite-react/redirect-home.html moves its own address to
// `/` as it loads, as a redirect route in a single-page app does) ends at an address the board's first screen already
// shows at that size. The board keeps both; Claude's reply and the person are told.

const callWith =
  (claude: Awaited<ReturnType<typeof connectClaude>>) => async (name: string, args: Record<string, unknown>) => {
    const r = await claude.callTool({ name, arguments: args });
    return JSON.parse((r.content as { text: string }[])[0].text);
  };

test('add_screen says where a redirected screen ended and who already shows it, and so does the board', async ({
  page,
}) => {
  await open(page);
  const claude = await connectClaude();
  const call = callWith(claude);

  const reply = await call('add_screen', { page: '/redirect-home.html' });
  expect(reply).toMatchObject({ ok: true, page: '/redirect-home.html', endedAt: '/', alsoShownBy: [FIRST] });
  expect(reply.note).toContain('sent /redirect-home.html to /');
  expect(reply.note).toContain('remove_screen takes one of them by its name');

  await expect(page.locator('.app-down')).toContainText('was added at /redirect-home.html, which the app sends to /');
  await expect(page.locator('.app-down')).toContainText(`where ${FIRST} already shows it at this size`);
  // Nothing is taken off the board: the second screen is there, at the address it ended at.
  await expect(page.locator('.device')).toHaveCount(2);
  const screens = await call('list_screens', {});
  expect(screens.map((s: { page: string }) => s.page)).toEqual(['/', '/']);

  // By its name, one of the two goes and the other stays.
  const [kept, twin] = screens.map((s: { name: string }) => s.name);
  expect(kept).toBe(FIRST);
  expect(await call('remove_screen', { name: twin })).toEqual({ ok: true });
  await expect(page.locator('.device')).toHaveCount(1);
  expect((await call('list_screens', {})).map((s: { name: string }) => s.name)).toEqual([kept]);
  await claude.close();
});

test('add_screens tells the redirected one apart in its report, and says nothing of the others', async ({ page }) => {
  await open(page);
  const claude = await connectClaude();
  const call = callWith(claude);

  const { added } = await call('add_screens', { pages: [{ page: '/redirect-home.html' }, { page: '/tall.html' }] });
  expect(added).toHaveLength(2);
  expect(added[0]).toMatchObject({ page: '/redirect-home.html', endedAt: '/', alsoShownBy: [FIRST] });
  expect(added[1]).toEqual({ page: '/tall.html', device: 'Laptop' });
  await claude.close();
});

test('a redirect that comes seconds after the add is told to the person too, and nothing is removed', async ({
  page,
}) => {
  await open(page);
  const claude = await connectClaude();
  const call = callWith(claude);

  // The add is answered before the page moves.
  const reply = await call('add_screen', { page: '/redirect-late.html' });
  expect(reply).not.toHaveProperty('endedAt');
  await expect(page.locator('.app-down')).toHaveCount(0);

  await expect(page.locator('.app-down')).toContainText('was added at /redirect-late.html, which the app sends to /', {
    timeout: 15_000,
  });
  await expect(page.locator('.app-down')).toContainText(`where ${FIRST} already shows it at this size`);
  await expect(page.locator('.device')).toHaveCount(2);
  if (process.env.CANVAS_SHOTS) await page.screenshot({ path: `${process.env.CANVAS_SHOTS}/late-redirect-notice.png` });
  await claude.close();
});
