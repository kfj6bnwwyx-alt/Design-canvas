import fs from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { bumpHeaderFont, clearBoardBeforeEach, open } from './helpers.ts';

clearBoardBeforeEach();

// Edits sent by an earlier run stay in the canvas's queue and in the list, which these flows count.
test.beforeEach(async ({ request }) => {
  const held: { id: string }[] = await request.get('/__canvas/api/edits').then((r) => r.json());
  if (held.length) await request.post('/__canvas/api/edits/withdraw', { data: { ids: held.map((e) => e.id) } });
});

/** The most events the list shows (`SHOWN` in src/shell/useActivity.ts). */
const SHOWN = 100;
const LOG = 'fixtures/vite-react/.canvas/activity.jsonl';
const toggle = (page: Page) => page.getByRole('button', { name: /^Activity/ });
const rows = (page: Page) => page.locator('.activity-list li');
const logBytes = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8') : '');

/** An event the panel hears of: an edit made and sent, with the section collapsed or open as it was. */
async function sendAnEdit(page: Page) {
  await bumpHeaderFont(page, 0);
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
}

test('collapsed, Activity is one row that counts what arrived since it was last open', async ({ page }) => {
  await open(page);
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.activity-new')).toHaveCount(0);

  await sendAnEdit(page);
  await expect(toggle(page)).toHaveAccessibleName('Activity, 1 new');
  await expect(page.locator('.activity-new')).toHaveText('1');
  // Nothing of the list takes room: the section is its head and no more.
  const box = await page.locator('.activity').boundingBox();
  expect(box?.height).toBeLessThan(40);
  await expect(rows(page).first()).toBeHidden();

  await toggle(page).click();
  await expect(toggle(page)).toHaveAccessibleName('Activity');
  await expect(page.locator('.activity-new')).toHaveCount(0);
  await expect(rows(page).first()).toContainText('sent: font-size 14px → 24px');

  // Collapsed again, and the next event is new.
  await toggle(page).click();
  await expect(rows(page).first()).toBeHidden();
  await page.getByRole('button', { name: 'Discard edit' }).click();
  await expect(toggle(page)).toHaveAccessibleName('Activity, 1 new');

  // Opening zeroes it, and whether it is open is remembered.
  await toggle(page).click();
  await expect(page.locator('.activity-new')).toHaveCount(0);
  await page.reload();
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('.activity-new')).toHaveCount(0);
});

test('Clear hides what is listed and Show earlier brings it back, and the log on disk is untouched', async ({
  page,
}) => {
  await open(page);
  await sendAnEdit(page);
  await toggle(page).click();
  await expect(rows(page).first()).toContainText('sent');
  const before = logBytes();
  const listed = await rows(page).count();
  expect(before).not.toBe('');
  const served = () => page.request.get('/__canvas/api/activity').then((r) => r.json());
  const eventsBefore = (await served()).length;

  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByText('Nothing since you cleared it.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Clear', exact: true })).toHaveCount(0);
  expect(logBytes()).toBe(before);
  expect((await served()).length).toBe(eventsBefore);

  // A later event is listed alone; it is cleared from view with the rest on another Clear.
  await page.getByRole('button', { name: 'Discard edit' }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('withdrawn');

  // The clearing is the browser's, kept for the project.
  await page.reload();
  await expect(rows(page)).toHaveCount(1);

  await page.getByRole('button', { name: 'Show earlier' }).click();
  // Earlier runs leave their events in the log, so the list may have been full already.
  await expect(rows(page)).toHaveCount(Math.min(listed + 1, SHOWN));
  await expect(page.getByRole('button', { name: 'Show earlier' })).toHaveCount(0);
});

test('clearing zeroes the count', async ({ page }) => {
  await open(page);
  await sendAnEdit(page);
  await expect(page.locator('.activity-new')).toHaveText('1');
  await toggle(page).click();
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await toggle(page).click();
  await expect(page.locator('.activity-new')).toHaveCount(0);
  await page.getByRole('button', { name: 'Discard edit' }).click();
  await expect(page.locator('.activity-new')).toHaveText('1');
});
