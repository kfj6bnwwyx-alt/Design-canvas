import { type APIRequestContext, expect, test } from '@playwright/test';
import { clearBoardBeforeEach, open } from './helpers.ts';

clearBoardBeforeEach();

/** Back to Claude with nothing said: the specs share a canvas and the choice is saved, so this holds even if a flow fails. */
async function backToClaude({ request, baseURL }: { request: APIRequestContext; baseURL?: string }) {
  const post = (route: string, data: unknown) =>
    request.post(`/__canvas/api/claude/${route}`, { data, headers: { origin: baseURL ?? '' } });
  await post('clear', {});
  await expect.poll(async () => (await post('agent', { id: 'claude' })).status()).toBe(200);
  await post('clear', {});
}

test.beforeEach(backToClaude);
test.afterEach(backToClaude);

// `codex` and `devin` are stand-ins here (see playwright.config.ts): their protocols, and no model.
test('choosing another agent: it answers, asks in the panel first, and Claude comes back', async ({ page }) => {
  await open(page);
  const tab = (name: string) => page.getByRole('tab', { name });
  await tab('Claude').click();
  const picker = page.getByLabel('Agent');
  await expect(picker).toHaveValue('claude');

  await picker.selectOption('codex');
  await expect(tab('Codex')).toBeVisible();
  await expect(page.getByText('no network')).toBeVisible();

  const box = page.getByLabel('Message Codex');
  await box.fill('run the tests');
  await box.press('Enter');
  const card = page.getByRole('alert');
  await expect(card).toContainText('Codex wants to use');
  await expect(card).toContainText('npm test');
  await expect(picker).toBeDisabled();
  await card.getByRole('button', { name: 'Allow', exact: true }).click();
  await expect(page.locator('.claude-text').last()).toContainText('The command was completed.');

  await picker.selectOption('devin');
  await expect(tab('Devin')).toBeVisible();
  await expect(page.getByText('it can read a file like .env')).toBeVisible();

  await picker.selectOption('claude');
  await expect(tab('Claude')).toBeVisible();
  await page.getByRole('button', { name: 'New conversation' }).click();
  await expect(page.getByText('no network')).toHaveCount(0);
});
