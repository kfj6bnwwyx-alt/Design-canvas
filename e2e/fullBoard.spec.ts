import { expect, test } from '@playwright/test';
import { clearBoardBeforeEach, connectClaude, open } from './helpers.ts';

clearBoardBeforeEach();

// At the limit of 50 screens, a page already on the board is answered as it is below the limit (already there), and only
// a screen that would be new is refused, with how many the board holds and how to make room.

test('at 50 screens, a page already there is "existed" and a new one is refused', async ({ page }) => {
  await open(page);
  const claude = await connectClaude();
  const reply = async (name: string, args: Record<string, unknown>) => {
    const r = await claude.callTool({ name, arguments: args });
    const text = (r.content as { text: string }[])[0].text;
    return { error: r.isError === true, text, json: r.isError ? null : JSON.parse(text) };
  };
  const pages = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => ({ page: `/s${from + i}` }));

  for (const [from, to] of [
    [0, 20],
    [20, 40],
    [40, 49],
  ]) {
    await reply('add_screens', { pages: pages(from, to), allow_missing: true });
  }
  await expect(page.locator('.device')).toHaveCount(50);

  const again = await reply('add_screen', { page: '/s3', allow_missing: true });
  expect(again.error).toBe(false);
  expect(again.json).toMatchObject({ ok: true, page: '/s3', existed: true });

  const mixed = await reply('add_screens', {
    pages: [{ page: '/s4' }, { page: '/brand-new' }],
    allow_missing: true,
  });
  expect(mixed.json.added).toEqual([]);
  expect(mixed.json.skipped).toMatchObject([{ page: '/s4', device: 'Laptop' }]);
  expect(mixed.json.refused).toHaveLength(1);
  expect(mixed.json.refused[0].page).toBe('/brand-new');
  expect(mixed.json.refused[0].why).toContain('50 screens');
  expect(mixed.json.refused[0].why).toContain('remove_screen');

  const refused = await reply('add_screen', { page: '/brand-new', allow_missing: true });
  expect(refused.error).toBe(true);
  expect(refused.text).toContain('remove_screen');
  await expect(page.locator('.device')).toHaveCount(50);
  await claude.close();
});
