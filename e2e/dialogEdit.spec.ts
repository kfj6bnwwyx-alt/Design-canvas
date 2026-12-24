import fs from 'node:fs';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { inspectorStarted, open, renameScreen, screen } from './helpers.ts';

// An edit inside a dialog that the app's own update closes: a hot update that draws it again, or a page reload the
// canvas tab was reloaded after. Either way the edit waits for the dialog to be opened again, and doesn't fail.

const app = path.resolve('fixtures/vite-react/src/App.tsx');
const original = fs.readFileSync(app, 'utf8');
/** A dialog opened by state. `extra` adds a hook, which makes Fast Refresh start its state over. */
const withDialog = (extra = '') =>
  `${original.replace('<div className="actions">', '<Help />\n      <div className="actions">')}
function Help() {${extra}
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="help" onClick={() => setOpen(true)}>
        Help
      </button>
      {isOpen && (
        <div role="dialog">
          <p className="help-text">Orders are shipped daily.</p>
        </div>
      )}
    </>
  );
}
`;
test.setTimeout(60_000);

test.beforeEach(async ({ request }) => {
  fs.writeFileSync(app, withDialog());
  await request.delete('/__canvas/api/board/saved');
});

test.afterEach(async ({ request }) => {
  fs.writeFileSync(app, original);
  const held = await request.get('/__canvas/api/edits').then((r) => r.json());
  for (const e of held) await request.post('/__canvas/api/edits/withdraw', { data: { id: e.id } });
});

async function claudeApplies(page: Page) {
  const [held] = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  await page.request.post('/__canvas/api/edits/status', { data: { id: held.id, status: 'applied' } });
}

const openDialog = (page: Page) =>
  screen(page, 0)
    .locator('.help')
    .evaluate((el) => (el as HTMLElement).click());

/** The dialog's text made bigger and sent. */
async function sendDialogEdit(page: Page) {
  await open(page);
  await inspectorStarted(page, 0);
  // A board saved in the project, so the reloaded tab has the same screen.
  await renameScreen(page, 'Orders');
  await expect.poll(() => page.request.get('/__canvas/api/board/saved').then((r) => r.text())).toContain('"Orders"');
  await openDialog(page);
  await screen(page, 0).locator('.help-text').click();
  await expect(page.locator('.sel-name')).toHaveText('p.help-text');
  const size = page.locator('.field[title="font-size"] input');
  await size.click();
  await size.press('Shift+ArrowUp');
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
}

/** What the person sees: it waits, saying why, and is checked once the dialog is opened again. */
async function waitsForTheDialog(page: Page) {
  await expect(page.locator('.edit-unchecked')).toContainText('Open it again and the edit is checked', {
    timeout: 30_000,
  });
  await expect(page.locator('.edit-state')).toHaveText('Applied, checking…');
}

test('a hot update that closes the dialog leaves its edit waiting, not failed', async ({ page }) => {
  await sendDialogEdit(page);
  fs.writeFileSync(app, withDialog('\n  const [seen] = useState(0);'));
  await expect(screen(page, 0).locator('[role="dialog"]')).toHaveCount(0);
  await claudeApplies(page);
  await waitsForTheDialog(page);
});

test('a reload that closes the dialog is remembered after the canvas tab reloads', async ({ page }) => {
  await sendDialogEdit(page);
  // An export that isn't a component: Vite reloads the page.
  fs.writeFileSync(app, `${withDialog()}\nexport const VERSION = 2;\n`);
  await expect(screen(page, 0).locator('[role="dialog"]')).toHaveCount(0);
  await page.reload();
  await inspectorStarted(page, 0);
  await claudeApplies(page);
  await waitsForTheDialog(page);
});

/** What the activity log says of the last event: who, what and the words kept with it. */
const lastActivity = async (page: Page) => {
  const events = await page.request.get('/__canvas/api/activity').then((r) => r.json());
  return events.at(-1);
};

for (const [button, state, words, event] of [
  ['It was removed on purpose', /^Verified: Removed on purpose/, 'Removed on purpose', 'verified'],
  ['Something went wrong', /^Failed: Something went wrong/, 'Something went wrong', 'failed'],
] as const) {
  test(`an edit whose element is gone asks, and "${button}" decides it`, async ({ page }) => {
    await sendDialogEdit(page);
    fs.writeFileSync(app, withDialog('\n  const [seen] = useState(0);'));
    await expect(screen(page, 0).locator('[role="dialog"]')).toHaveCount(0);
    await claudeApplies(page);
    await waitsForTheDialog(page);
    const ask = page.getByRole('group', { name: 'Was the element removed on purpose?' });
    await expect(ask).toBeVisible();
    await ask.getByRole('button', { name: button }).click();
    await expect(page.locator('.edit-state')).toHaveText(state);
    await expect(ask).toHaveCount(0);
    const [edit] = await page.request.get('/__canvas/api/edits').then((r) => r.json());
    expect(edit).toMatchObject({ status: event, reason: expect.stringContaining(words) });
    expect(await lastActivity(page)).toMatchObject({ event, who: { kind: 'person' }, detail: edit.reason });
  });
}
