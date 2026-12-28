import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { type APIRequestContext, expect, test } from '@playwright/test';
import { chooseAgent, clearBoardBeforeEach, clearComments, open, runButton, screen } from './helpers.ts';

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
  const button = runButton(page);
  const mark = (name: string) => page.getByRole('menuitemradio', { name, exact: true });
  await button.click();
  await expect(mark('Claude')).toBeChecked();
  // The menu stays as the agent changes, with that agent's rows in it.
  await mark('Codex').click();
  await expect(mark('Codex')).toBeChecked();
  await expect(page.getByRole('menu')).toContainText('Codex uses the model set in its own settings');
  await page.keyboard.press('Escape');
  await expect(button).toHaveText('Codex');
  await expect(tab('Codex')).toBeVisible();
  await expect(page.getByText('no network')).toBeVisible();

  const box = page.getByLabel('Message Codex');
  await box.fill('run the tests');
  await box.press('Enter');
  const card = page.getByRole('alert');
  await expect(card).toContainText('Codex wants to use');
  await expect(card).toContainText('npm test');
  await button.click();
  for (const name of ['Claude', 'Codex', 'Devin']) await expect(mark(name)).toBeDisabled();
  await expect(mark('Devin')).toHaveAttribute('title', /can't change while something is running/);
  await page.keyboard.press('Escape');
  await card.getByRole('button', { name: 'Allow', exact: true }).click();
  await expect(page.locator('.claude-text').last()).toContainText('The command was completed.');

  await chooseAgent(page, 'Devin');
  await expect(tab('Devin')).toBeVisible();
  await expect(page.getByText('it can read a file like .env')).toBeVisible();

  await chooseAgent(page, 'Claude');
  await expect(tab('Claude')).toBeVisible();
  // It doesn't say what tokens it took in a way the canvas reads, so only the time shows.
  await expect(page.locator('.claude-cost')).toHaveText(/^Took (under 1 s|\d+ s)$/);
  await page.getByRole('button', { name: 'New conversation' }).click();
  await expect(page.getByText('no network')).toHaveCount(0);
});

test('the activity log names the agent a thread was handed to', async ({ page }) => {
  await open(page);
  await clearComments(page);
  await page.getByRole('tab', { name: 'Claude' }).click();
  await chooseAgent(page, 'Codex');
  await page.getByRole('tab', { name: 'Comments' }).click();
  await page.keyboard.press('c');
  await screen(page, 0).locator('.card-header').click();
  await page.getByRole('textbox', { name: 'Comment' }).fill('Header feels cramped');
  await page.keyboard.press('ControlOrMeta+Enter');
  await page
    .getByRole('region', { name: 'Comments' })
    .getByRole('button', { name: /Header feels cramped/ })
    .click();
  await page.getByRole('region', { name: 'Thread' }).getByRole('button', { name: /^Ask/ }).click();

  await page.getByRole('tab', { name: 'Design' }).click();
  await page.getByRole('button', { name: /^Activity/ }).click();
  // Newest first: the log says who was asked, not always Claude. The stand-in ends without answering, so the canvas
  // takes the request back, and says that of Codex too.
  const newest = page.locator('.activity-list li');
  await expect(newest.nth(0)).toContainText('The canvas stopped asking Codex about a thread');
  await expect(newest.nth(1)).toContainText('asked Codex about a thread');
  await clearComments(page);
});

test('an agent that can’t run leaves the button, to switch back with', async ({ page, request }) => {
  const project = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-signedout-')));
  const port = 4720;
  const base = `http://localhost:${port}/__canvas/`;
  const args = ['--no-app', '--port', `${port}`, '--app-port', `${port + 1}`, '--draft-port', `${port + 2}`];
  const canvas = spawn('node', [path.resolve('bin/canvas.js'), ...args, '--project', project, '--agent', 'codex'], {
    env: { ...process.env, FAKE_CODEX_SIGNED_OUT: '1' },
    stdio: 'ignore',
  });
  try {
    await expect
      .poll(() =>
        request.get(`${base}api/config`).then(
          (r) => r.ok(),
          () => false,
        ),
      )
      .toBe(true);
    await page.goto(base);
    await page.getByRole('tab', { name: 'Codex' }).click();
    await expect(page.getByText("Codex isn't signed in")).toBeVisible();
    await expect(page.getByLabel('Message Codex')).toHaveCount(0);

    await runButton(page).click();
    await page.getByRole('menuitemradio', { name: 'Claude' }).click();
    await expect(page.getByLabel('Message Claude')).toBeVisible();
    // The menu is still open, with Claude's rows in it now.
    await expect(page.getByRole('menuitemradio', { name: 'Opus', exact: true })).toBeVisible();
  } finally {
    canvas.kill('SIGKILL');
    await fs.rm(project, { recursive: true, force: true });
  }
});
