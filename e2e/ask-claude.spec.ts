import fs from 'node:fs/promises';
import { addFromMenu, clearBoardBeforeEach, clearComments, open as openBoard, openClaude, screen } from './helpers.ts';
import { expect, type Page, test } from './test.ts';

// `claude` is fixtures/fake-claude.mjs here (see playwright.config.ts): real tools and permissions, no model.
clearBoardBeforeEach();

const DRAFTS = 'fixtures/vite-react/.canvas/drafts';

test.beforeEach(async ({ request }) => {
  await request.post('/__canvas/api/claude/clear', { data: {} });
});
test.afterEach(() => fs.rm(DRAFTS, { recursive: true, force: true }));

/**
 * A screen no one has sized starts at its device's height and drops to its page's about a quarter of a second after it
 * loads, which moves the box under it. A click made as that lands falls where the button was, so the flows here start
 * once it has.
 */
async function open(page: Page) {
  await openBoard(page);
  const height = () =>
    page
      .locator('.device')
      .first()
      .evaluate((el) => Number.parseFloat((el as HTMLElement).style.height));
  await expect.poll(height).toBeLessThan(800);
}

const askBar = (page: Page) => page.locator('.ask-bar');
const labelOf = (page: Page, name: string) => page.locator('.device-label', { hasText: name });
const askIcon = (page: Page) => page.getByRole('button', { name: 'Ask Claude about this' });

/** Point at the selected screen and open the box from its icon. */
async function openAsk(page: Page, frame = 0) {
  await page.locator('.device iframe').nth(frame).hover();
  await askIcon(page).click();
  await expect(askBar(page)).toBeVisible();
}

/** The same box, set to draw options rather than change the screen. */
async function exploreOptions(page: Page, prompt: string) {
  await askBar(page).getByLabel('Ask Claude').fill(prompt);
  await askBar(page).getByRole('button', { name: 'Explore options' }).click();
  await askBar(page).getByRole('button', { name: 'Draw 3 options' }).click();
}

async function addDraft(page: Page) {
  await open(page);
  await addFromMenu(page, 'Draft');
  await expect(screen(page, 1).locator('h1')).toHaveText('New draft');
}

test('the box stays closed until its icon is pressed, and the icon only shows on what is selected', async ({
  page,
}) => {
  await open(page);
  const header = screen(page, 0).locator('.card-header');
  await expect(askBar(page)).toHaveCount(0);
  await expect(askIcon(page)).toHaveCount(0);

  // Selected, with the pointer on it: the icon is there, and the box still isn't.
  await header.click();
  await expect(askIcon(page)).toBeVisible();
  await expect(askBar(page)).toHaveCount(0);

  // On something else, it goes.
  await screen(page, 0).locator('h1').hover();
  await expect(askIcon(page)).toBeHidden();

  // Back on it, it can be reached and pressed, though the pointer leaves the page to get there.
  await header.hover();
  await askIcon(page).click();
  await expect(askBar(page).getByLabel('Ask Claude')).toBeFocused();

  // Escape closes it, keeping what was typed; so does selecting something else.
  await page.keyboard.type('Half a thought');
  await page.keyboard.press('Escape');
  await expect(askBar(page)).toHaveCount(0);
  await header.hover();
  await askIcon(page).click();
  await expect(askBar(page).getByLabel('Ask Claude')).toHaveValue('Half a thought');
  await screen(page, 0).locator('h1').click();
  await expect(askBar(page)).toHaveCount(0);
});

test('asking just updates what is selected; options are something to opt into', async ({ page }) => {
  await open(page);
  await screen(page, 0).locator('.card-header').click();
  await askIcon(page).click();
  await expect(askBar(page).getByLabel('How many options')).toHaveCount(0);
  await expect(askBar(page).getByRole('button', { name: 'Explore options' })).toHaveAttribute('aria-pressed', 'false');
  await askBar(page).getByLabel('Ask Claude').fill('Make this bolder');
  await askBar(page).getByRole('button', { name: 'Ask Claude' }).click();

  await expect(page.locator('.claude-text')).toContainText('Make this bolder');
  await expect(page.locator('.device')).toHaveCount(1);
  await expect(askBar(page)).toHaveCount(0);
});

test('a new draft asks what it should be, and Build makes it', async ({ page }) => {
  await addDraft(page);
  // The cursor is already in the box under the draft.
  await expect(askBar(page).getByLabel('Ask Claude')).toBeFocused();
  await page.keyboard.type('A pricing page');
  await askBar(page).getByRole('button', { name: 'Build' }).click();

  await expect(screen(page, 1).locator('.made')).toHaveText('Built by Claude');
  await expect(page.locator('.claude-asked')).toContainText('A pricing page');
  await expect(page.locator('.claude-text')).toHaveText('I built your draft.');
  // It's still the one screen, not a second one beside it.
  await expect(page.locator('.device')).toHaveCount(2);
});

test("a draft's own text can be the brief: Build works with nothing typed", async ({ page }) => {
  await addDraft(page);
  await askBar(page).getByRole('button', { name: 'Build' }).click();
  await expect(screen(page, 1).locator('.made')).toHaveText('Built by Claude');
  await expect(page.locator('.claude-asked')).toContainText('Its text says what it should be');
});

test('exploring a draft draws options; picking one keeps it and removes the rest, and undo brings them back', async ({
  page,
}) => {
  await addDraft(page);
  await exploreOptions(page, 'A pricing page');

  const compact = labelOf(page, 'Compact');
  await expect(compact.locator('.device-option')).toHaveText('Option');
  await expect(labelOf(page, 'Roomy').locator('.device-pick')).toHaveText('Pick this');
  await expect(labelOf(page, 'New draft').locator('.device-pick')).toHaveText('Keep this');
  await expect(page.locator('.device')).toHaveCount(4);

  await compact.getByRole('button', { name: 'Pick this' }).click();

  // The draft has become the winner, in its own place.
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(screen(page, 1).locator('.made')).toHaveText('Compact');
  await expect(page.locator('.device-pick')).toHaveCount(0);
  expect(await fs.readFile(`${DRAFTS}/new-draft.html`, 'utf8')).toContain('Compact');

  await page.getByRole('button', { name: 'Undo', exact: false }).first().click();
  await expect(page.locator('.device')).toHaveCount(4);
  await expect(screen(page, 1).locator('h1')).toHaveText('New draft');
});

test('keeping the screen as it was removes the options', async ({ page }) => {
  await addDraft(page);
  await exploreOptions(page, 'A pricing page');
  await expect(page.locator('.device')).toHaveCount(4);

  await labelOf(page, 'New draft').getByRole('button', { name: 'Keep this' }).click();
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(screen(page, 1).locator('h1')).toHaveText('New draft');
});

test('options for one element swap it into the page as last seen, with no whole page sent', async ({ page }) => {
  await open(page);
  // The page's saved copy is what each option is made from; the board takes one a few seconds after the page loads.
  await expect
    .poll(async () => (await fs.readdir('fixtures/vite-react/.canvas/snapshots').catch(() => [])).length, {
      timeout: 30_000,
    })
    .toBeGreaterThan(0);
  await screen(page, 0).locator('.card-header').click();
  await askIcon(page).click();
  await exploreOptions(page, 'Other headers');

  await expect(page.locator('.device')).toHaveCount(3);
  await expect(labelOf(page, 'Bold').locator('.device-option')).toHaveText('Option');
  await expect(screen(page, 1).locator('.swapped')).toHaveText('Bold header');
  await expect(screen(page, 2).locator('.swapped')).toHaveText('Quiet header');
  await expect(page.locator('.claude-text').last()).toHaveText('Bold is heavier, Quiet is lighter.');

  // The rest of the page is the app's, as it was seen; nothing of the page was sent, and no script is in the draft.
  const file = await fs.readFile(`${DRAFTS}/home-bold.html`, 'utf8');
  expect(file).toContain('Bold header');
  expect(file).toContain('.swapped { font-weight: 800; }');
  expect(file).not.toContain('<script');
});

test('picking an option for a page of the app builds it, and leaves one screen on that page', async ({ page }) => {
  await open(page);
  await page.locator('.device-label').first().click();
  await openAsk(page);
  await exploreOptions(page, 'Other layouts');
  await expect(page.locator('.device')).toHaveCount(3);

  await labelOf(page, 'Compact').getByRole('button', { name: 'Pick this' }).click();

  // Claude was asked to build it and swap the draft for the page, which the board already shows.
  await expect(page.locator('.claude-asked').last()).toContainText('Build the option I picked: Compact');
  await expect(page.locator('.claude-text').last()).toHaveText('I built your pick.');
  await expect(page.locator('.device')).toHaveCount(1);
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
  await expect(page.locator('.device-pick')).toHaveCount(0);
  await expect(fs.access(`${DRAFTS}/option-compact.html`)).rejects.toThrow();
});

test('an option that can no longer be picked says why', async ({ page }) => {
  await addDraft(page);
  await exploreOptions(page, 'A pricing page');
  await expect(page.locator('.device')).toHaveCount(4);
  for (const file of await fs.readdir(DRAFTS)) if (file !== 'new-draft.html') await fs.rm(`${DRAFTS}/${file}`);

  await labelOf(page, 'Compact').getByRole('button', { name: 'Pick this' }).click();
  await expect(page.locator('.claude-error')).toContainText("can't be picked");
  await expect(page.locator('.device')).toHaveCount(4);
});

test('an element can be asked about directly, with what it is sent along', async ({ page }) => {
  await open(page);
  await screen(page, 0).locator('.card-header').click();
  await askIcon(page).click();
  await askBar(page).getByLabel('Ask Claude').fill('Make this bolder');
  await askBar(page).getByLabel('Ask Claude').press('Enter');

  await expect(page.locator('.claude-about').first()).toContainText('card-header');
  await expect(page.locator('.claude-text')).toContainText('Make this bolder');
});

test('changing source waits for a yes in the panel', async ({ page }) => {
  await open(page);
  await page.locator('.device-label').first().click();
  await openAsk(page);
  await askBar(page).getByLabel('Ask Claude').fill('change the source');
  await askBar(page).getByRole('button', { name: 'Ask Claude' }).click();

  const card = page.locator('.claude-approval');
  await expect(card).toContainText('Edit');
  await expect(card).toContainText('src/app.css');
  await expect(card.locator('.claude-about')).toHaveText('For: change the source');
  await expect(page.locator('.claude-text')).toHaveCount(0);

  await card.getByRole('button', { name: 'Allow', exact: true }).click();
  await expect(page.locator('.claude-text')).toHaveText('Allowed, so I changed it.');
  await expect(card).toHaveCount(0);
});

test('a yes for this run covers the same kind of change in the same folder, and no more', async ({ page }) => {
  await open(page);
  await page.locator('.device-label').first().click();
  await openAsk(page);
  await askBar(page).getByLabel('Ask Claude').fill('change several files');
  await askBar(page).getByRole('button', { name: 'Ask Claude' }).click();

  const card = page.locator('.claude-approval');
  await expect(card).toContainText('src/one.css');
  await expect(card).toContainText('Edit on files in src');
  await card.getByRole('button', { name: 'Allow for this run' }).click();

  // The second file is in the same folder, so it goes through; the third is a manifest, which always asks.
  await expect(card).toContainText('package.json');
  await expect(card.getByRole('button', { name: 'Allow for this run' })).toHaveCount(0);
  await card.getByRole('button', { name: "Don't allow" }).click();
  await expect(page.locator('.claude-text')).toHaveText('src/one.css allow, src/two.css allow, package.json deny');

  // A new run starts with nothing allowed.
  await page.getByLabel('Message Claude').fill('change several files');
  await page.getByLabel('Message Claude').press('Enter');
  await expect(card).toContainText('src/one.css');
  await expect(card.getByRole('button', { name: 'Allow for this run' })).toBeVisible();
  await page.getByRole('button', { name: 'Stop' }).click();
});

test('a yes for this run covers every later command, never the network, and a new run asks again', async ({ page }) => {
  const state = await (await page.request.get('/__canvas/api/claude')).json();
  test.skip(/no sandbox/i.test(state.notice ?? ''), 'commands are only kept for a run where they are sandboxed');
  await open(page);
  await page.locator('.device-label').first().click();
  await openAsk(page);
  await askBar(page).getByLabel('Ask Claude').fill('run commands');
  await askBar(page).getByRole('button', { name: 'Ask Claude' }).click();

  const card = page.locator('.claude-approval');
  await expect(card).toContainText('ls');
  await expect(card.locator('.claude-approval-scope')).toContainText('any command');
  await expect(card.locator('.claude-approval-scope')).toContainText('change files in your project');
  await card.getByRole('button', { name: 'Allow for this run' }).click();

  // The second command goes through unasked; the network request asks, with no yes for the run on offer.
  await expect(card).toContainText('wants every command of this run to connect to a host');
  await expect(card.getByRole('button', { name: 'Allow for this run' })).toHaveCount(0);
  await card.getByRole('button', { name: "Don't allow" }).click();
  await expect(page.locator('.claude-text')).toHaveText('Bash allow, Bash allow, SandboxNetworkAccess deny');

  // A new run starts with nothing allowed.
  await page.getByLabel('Message Claude').fill('run commands');
  await page.getByLabel('Message Claude').press('Enter');
  await expect(card).toContainText('ls');
  await expect(card.getByRole('button', { name: 'Allow for this run' })).toBeVisible();
  await page.getByRole('button', { name: 'Stop' }).click();
});

test('a command that names what runs outside the sandbox asks by itself, whatever was allowed for the run', async ({
  page,
}) => {
  const state = await (await page.request.get('/__canvas/api/claude')).json();
  test.skip(/no sandbox/i.test(state.notice ?? ''), 'commands are only kept for a run where they are sandboxed');
  await open(page);
  await page.locator('.device-label').first().click();
  await openAsk(page);
  await askBar(page).getByLabel('Ask Claude').fill('run a script change');
  await askBar(page).getByRole('button', { name: 'Ask Claude' }).click();

  const card = page.locator('.claude-approval');
  await expect(card.locator('code')).toHaveText('ls src');
  await expect(card.locator('.claude-approval-note')).toHaveText([
    "A command can change your project's files, and your app and its scripts run them.",
    "It can't install packages or change config files, even if you allow it.",
  ]);
  await expect(card.locator('.claude-approval-says')).toHaveText('Claude says: Lists the source files');
  await expect(card.locator('.claude-approval-scope')).toContainText('without asking again until this run ends');
  await card.getByRole('button', { name: 'Allow for this run' }).click();

  await expect(card.locator('code')).toContainText('package.json');
  await expect(card.locator('.claude-approval-note').last()).toHaveText('A yes covers this command only.');
  await expect(card.getByRole('button', { name: 'Allow for this run' })).toHaveCount(0);
  await card.getByRole('button', { name: "Don't allow" }).click();
  await expect(page.locator('.claude-text')).toHaveText('allow, deny, allow');
});

test('an install is refused with nobody asked, and shown once to copy into a terminal', async ({ page, context }) => {
  const state = await (await page.request.get('/__canvas/api/claude')).json();
  test.skip(/no sandbox/i.test(state.notice ?? ''), 'an install is only refused where commands are sandboxed');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await page.locator('.device-label').first().click();
  await openAsk(page);
  await askBar(page).getByLabel('Ask Claude').fill('add a chart');
  await askBar(page).getByRole('button', { name: 'Ask Claude' }).click();

  const refused = page.locator('.claude-refused');
  await expect(refused.locator('code')).toHaveText('npm install recharts');
  await expect(refused).toContainText('Packages are installed by you, not from here.');
  await expect(refused).toContainText("Check the package's name before you run it.");
  await expect(refused).toContainText('Claude says: Installs a charting library');
  await expect(page.locator('.claude-text')).toHaveText(
    "deny, deny. Packages can't be installed or changed from the canvas.",
  );
  await expect(refused).toHaveCount(1);
  await expect(page.locator('.claude-approval')).toHaveCount(0);
  await refused.getByRole('button', { name: 'Copy' }).click();
  await expect(refused.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('npm install recharts');
  if (process.env.CANVAS_SHOTS)
    await page.locator('.claude-panel').screenshot({ path: `${process.env.CANVAS_SHOTS}/refused-install.png` });
});

// The person's own Claude settings, in the home the canvas under test is given (playwright.config.ts).
const HOME = process.env.CANVAS_CLAUDE_HOME ?? '';
const denies = async (deny: unknown) => {
  await fs.mkdir(`${HOME}/.claude`, { recursive: true });
  await fs.writeFile(`${HOME}/.claude/settings.json`, JSON.stringify({ permissions: { deny } }));
};
test.afterEach(() => fs.rm(HOME, { recursive: true, force: true }));

test('the person’s own deny rules refuse what they name, before anything else allows it, and the panel says how many', async ({
  page,
}) => {
  await denies(['Bash(grep *)', 'Edit(.canvas/drafts/**)']);
  await open(page);
  await page.locator('.device-label').first().click();
  await openAsk(page);
  await askBar(page).getByLabel('Ask Claude').fill('run commands');
  await askBar(page).getByRole('button', { name: 'Ask Claude' }).click();

  const card = page.locator('.claude-approval');
  await expect(card).toContainText('ls');
  await expect(page.locator('.claude-note', { hasText: '2 of your own Claude Code deny rules apply' })).toBeVisible();
  const forRun = card.getByRole('button', { name: 'Allow for this run' });
  if (await forRun.count()) await forRun.click();
  else await card.getByRole('button', { name: 'Allow', exact: true }).click();
  // The second command is never asked about, nor let through by a yes for every command.
  await expect(card).toContainText('wants every command of this run to connect to a host');
  await card.getByRole('button', { name: "Don't allow" }).click();
  await expect(page.locator('.claude-text')).toHaveText('Bash allow, Bash deny, SandboxNetworkAccess deny');

  // A change of a draft needs no yes, but a rule against it holds, and Claude is told why.
  await page.getByLabel('Message Claude').fill('change a draft file');
  await page.getByLabel('Message Claude').press('Enter');
  await expect(page.locator('.claude-text').last()).toContainText(
    "deny: One of the person's own Claude Code deny rules",
  );

  // With the rules gone, the next run has none.
  await fs.rm(HOME, { recursive: true, force: true });
  await page.getByLabel('Message Claude').fill('change a draft file');
  await page.getByLabel('Message Claude').press('Enter');
  await expect(page.locator('.claude-text').last()).toHaveText('allow');
  await expect(page.locator('.claude-note', { hasText: 'deny rule' })).toHaveCount(0);
});

test('options show no Pick this while they are being drawn, and do once the run ends', async ({ page }) => {
  await addDraft(page);
  await exploreOptions(page, 'A pricing page, hold the options');
  await expect(page.locator('.device')).toHaveCount(4);
  await expect(labelOf(page, 'Compact').locator('.device-option')).toHaveText('Option');
  await expect(page.locator('.device-pick')).toHaveCount(0);

  // Stopping lets go of them: now they can be picked.
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(labelOf(page, 'Roomy').locator('.device-pick')).toHaveText('Pick this');
  await labelOf(page, 'Roomy').getByRole('button', { name: 'Pick this' }).click();
  await expect(page.locator('.device')).toHaveCount(2);
  // The screens come off the board at once, but the winning page is written into the draft's file after that
  // (useOptions.ts: replaceDraft, which writes through a temporary file in the drafts folder and renames it). The
  // clean-up removes that folder, so the flow ends when the screen shows the page read back from the finished write.
  await expect(screen(page, 1).locator('.made')).toHaveText('Roomy');
});

test('saying no is passed on, and a run can be stopped', async ({ page }) => {
  await open(page);
  await page.locator('.device-label').first().click();
  await openAsk(page);
  await askBar(page).getByLabel('Ask Claude').fill('change the source');
  await askBar(page).getByLabel('Ask Claude').press('Enter');
  await page.getByRole('button', { name: "Don't allow" }).click();
  await expect(page.locator('.claude-text')).toHaveText('Not allowed, so I left it.');

  await page.getByLabel('Message Claude').fill('wait forever');
  await page.getByLabel('Message Claude').press('Enter');
  await expect(page.locator('.claude-text').last()).toHaveText('Waiting.');
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.locator('.claude-note')).toHaveText('Stopped');
  await expect(page.getByRole('button', { name: 'Send' })).toBeVisible();
});

test('the conversation is still there after a reload', async ({ page }) => {
  await open(page);
  await openClaude(page);
  await page.getByLabel('Message Claude').fill('hello there');
  await page.getByLabel('Message Claude').press('Enter');
  await expect(page.locator('.claude-text')).toContainText('hello there');

  await page.reload();
  await openClaude(page);
  await expect(page.locator('.claude-text')).toContainText('hello there');
});

test('@Claude in a comment is a prompt to work on, with the comment and what it is pinned to', async ({ page }) => {
  await clearComments(page);
  await open(page);
  const anchor = {
    kind: 'element',
    page: '/',
    selector: '.card-header',
    text: 'Recent orders',
    html: '<div class="card-header">Recent orders</div>',
    offset: { x: 0.5, y: 0.5 },
  };
  const created = await page.request.post('/__canvas/api/comments', {
    data: { anchor, body: 'This header feels cramped' },
  });
  const { thread } = (await created.json()) as { thread: { id: string } };
  await page.request.post('/__canvas/api/comments/reply', { data: { id: thread.id, body: '@claude tighten this' } });

  await openClaude(page);
  await expect(page.locator('.claude-asked')).toContainText('@claude tighten this');
  await expect(page.locator('.claude-about')).toContainText('.card-header');
  // The fake says back what it was told after the comment: marked as material, whoever wrote it.
  const reply = page.locator('.claude-text');
  await expect(reply).toContainText('<page-content>@claude tighten this</page-content>');
  await expect(reply).toContainText('This header feels cramped');
  await expect(reply).toContainText('reply_to_comment');
  await clearComments(page);
});

test('what Claude is working on shimmers until it is done', async ({ page }) => {
  await open(page);
  // A screen as a whole.
  await page.locator('.device-label').first().click();
  await openAsk(page);
  await askBar(page).getByLabel('Ask Claude').fill('wait forever');
  await askBar(page).getByLabel('Ask Claude').press('Enter');
  await expect(page.locator('.device-working')).toHaveCount(1);
  await expect(page.locator('.device').first().locator('.device-working')).toBeAttached();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.locator('.device-working')).toHaveCount(0);

  // One element: the mark is in its page, and the screen around it stays clear.
  const overlay = screen(page, 0).locator('canvas-inspector-overlay');
  await expect(overlay).not.toHaveAttribute('data-working');
  await screen(page, 0).locator('.card-header').click();
  await askIcon(page).click();
  await askBar(page).getByLabel('Ask Claude').fill('wait forever');
  await askBar(page).getByLabel('Ask Claude').press('Enter');
  await expect(overlay).toHaveAttribute('data-working');
  await expect(page.locator('.device-working')).toHaveCount(0);
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(overlay).not.toHaveAttribute('data-working');
});
