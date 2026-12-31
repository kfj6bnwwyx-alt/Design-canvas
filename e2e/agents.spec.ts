import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  chooseAgent,
  clearBoardBeforeEach,
  clearComments,
  open,
  openClaude,
  runButton,
  screen,
  showComments,
} from './helpers.ts';
import { type APIRequestContext, expect, test } from './test.ts';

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
  const side = (name: string) => page.getByRole('complementary', { name });
  await openClaude(page);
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
  await expect(side('Codex')).toBeVisible();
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
  await expect(side('Devin')).toBeVisible();
  await expect(page.getByText('it can read a file like .env')).toBeVisible();

  await chooseAgent(page, 'Claude');
  await expect(side('Claude')).toBeVisible();
  // It doesn't say what tokens it took in a way the canvas reads, so only the time shows.
  await expect(page.locator('.claude-cost')).toHaveText(/^Took (under 1 s|\d+ s)$/);
  await page.getByRole('button', { name: 'New conversation' }).click();
  await expect(page.getByText('no network')).toHaveCount(0);
});

test('a card says where a command runs and why, and a second ask is refused unseen', async ({ page }) => {
  await open(page);
  await openClaude(page);
  await chooseAgent(page, 'Codex');
  await page.getByLabel('Message Codex').fill('update the prices');
  await page.getByLabel('Message Codex').press('Enter');

  const card = page.locator('.claude-approval');
  await expect(card.locator('code').first()).toHaveText('node prices.mjs');
  await expect(card.locator('.claude-approval-note')).toHaveText([
    "It runs in a folder that isn't there: packages/shop",
    "A command can change your project's files, and your app and its scripts run them.",
    "It can't install packages or change config files, even if you allow it.",
    'A yes covers this command only.',
  ]);
  await expect(card.locator('.claude-approval-says')).toHaveText(
    'Codex says: The prices are out of date. The canvas has checked this command.',
  );
  await expect(card.getByRole('button', { name: 'Allow for this run' })).toHaveCount(0);
  if (process.env.CANVAS_SHOTS) await card.screenshot({ path: `${process.env.CANVAS_SHOTS}/codex-card.png` });
  await card.getByRole('button', { name: 'Allow', exact: true }).click();
  // The second is the one to run it without a sandbox: Codex hears no, and nobody is shown the same card twice.
  await expect(page.locator('.claude-text').last()).toHaveText('First accept, again decline.');
  await expect(card).toHaveCount(0);
});

test('a command that needs the network is never a yes from Codex, but one to run oneself', async ({ page }) => {
  await open(page);
  await openClaude(page);
  await chooseAgent(page, 'Codex');
  await page.getByLabel('Message Codex').fill('fetch the prices');
  await page.getByLabel('Message Codex').press('Enter');

  const refused = page.locator('.claude-refused');
  await expect(refused).toContainText("This can't run from here.");
  await expect(refused.getByRole('button')).toHaveCount(0);
  await expect(refused.locator('> code')).toHaveText('node prices.mjs');
  await expect(page.locator('.claude-text').last()).toHaveText('First decline, again decline.');
  await expect(page.locator('.claude-approval')).toHaveCount(0);
});

test('the activity log names the agent a thread was handed to', async ({ page }) => {
  await open(page);
  await clearComments(page);
  await openClaude(page);
  await chooseAgent(page, 'Codex');
  await showComments(page);
  await page.keyboard.press('c');
  await screen(page, 0).locator('.card-header').click();
  await page.getByRole('textbox', { name: 'Comment' }).fill('Header feels cramped');
  await page.keyboard.press('ControlOrMeta+Enter');
  await page
    .getByRole('region', { name: 'Comments' })
    .getByRole('button', { name: /Header feels cramped/ })
    .click();
  await page.getByRole('region', { name: 'Thread' }).getByRole('button', { name: /^Ask/ }).click();

  await page.getByRole('tab', { name: 'Controls' }).click();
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
    await openClaude(page);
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

test('a draft another agent moves over a source file asks first, however it says so, and a no leaves them alone', async ({
  page,
  request,
}) => {
  const project = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-moves-')));
  const draft = '.canvas/drafts/x.html';
  await fs.mkdir(path.join(project, '.canvas/drafts'), { recursive: true });
  await fs.writeFile(path.join(project, draft), 'the draft');
  await fs.writeFile(path.join(project, 'vite.config.ts'), 'the config');
  const read = (file: string) => fs.readFile(path.join(project, file), 'utf8');
  const port = 4723;
  const base = `http://localhost:${port}/__canvas/`;
  const args = ['--no-app', '--port', `${port}`, '--app-port', `${port + 1}`, '--draft-port', `${port + 2}`];
  const canvas = spawn('node', [path.resolve('bin/canvas.js'), ...args, '--project', project, '--agent', 'codex'], {
    stdio: 'ignore',
  });
  const answers = () =>
    request.get(`${base}api/config`).then(
      (r) => r.ok(),
      () => false,
    );
  try {
    await expect.poll(answers).toBe(true);
    await page.goto(base);
    await openClaude(page);
    for (const [agent, heard] of [
      ['Codex', 'The move was declined.'],
      ['Devin', 'The move got no.'],
    ]) {
      if (agent !== 'Codex') await chooseAgent(page, agent);
      const box = page.getByLabel(`Message ${agent}`);
      await box.fill(`move ${draft} to vite.config.ts`);
      await box.press('Enter');
      const card = page.getByRole('alert').filter({ hasText: `${agent} wants to use` });
      await expect(card).toContainText(`Move: ${draft} → vite.config.ts`);
      await expect(card.getByRole('button', { name: 'Allow for this run' })).toHaveCount(0);
      await card.getByRole('button', { name: "Don't allow" }).click();
      await expect(page.getByRole('log')).toContainText(/Didn't move drafts\/x\.html → \S+\/vite\.config\.ts/);
      await expect(page.locator('.claude-text').last()).toContainText(heard);
      // Said some way the canvas doesn't know, it isn't taken for an edit of the draft.
      await box.fill(`edit ${draft} oddly, to vite.config.ts`);
      await box.press('Enter');
      await expect(card).toContainText('The agent sent something the canvas doesn’t recognise');
      await expect(card).toContainText('vite.config.ts');
      await card.getByRole('button', { name: "Don't allow" }).click();
      await expect(page.locator('.claude-text').filter({ hasText: heard })).toHaveCount(2);
      expect(await read(draft)).toBe('the draft');
      expect(await read('vite.config.ts')).toBe('the config');
    }
  } finally {
    canvas.kill('SIGKILL');
    await fs.rm(project, { recursive: true, force: true });
  }
});
