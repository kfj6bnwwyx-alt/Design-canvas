import { randomUUID } from 'node:crypto';
import { type APIRequestContext, expect, type Locator, type Page, test } from './test.ts';

/** The page inside screen `i` (0-based). */
export const screen = (page: Page, i: number) => page.locator('.device iframe').nth(i).contentFrame();

/**
 * Wait until screen `i`'s inspector is running in its page: its overlay is put in once it has started, and until
 * then the page isn't listening for what the canvas does with a double-click or a click. A page shows before that.
 */
export const inspectorStarted = (page: Page, i: number) =>
  expect(screen(page, i).locator('canvas-inspector-overlay')).toBeAttached();

/**
 * Wait until screen `i` has stopped moving or changing size on the board: its box is the same over ten frames in a
 * row. A draft added just now is sized to its page and the view is fitted to it as they come in, and a click aimed at
 * where its text was lands on the page's body if the screen has moved on.
 */
export const screenSettled = (page: Page, i: number) =>
  page
    .locator('.device')
    .nth(i)
    .evaluate(
      (el) =>
        new Promise<void>((resolve, reject) => {
          const key = () => JSON.stringify(el.getBoundingClientRect());
          const until = Date.now() + 10_000;
          let last = key();
          let still = 0;
          const look = () => {
            const now = key();
            still = now === last ? still + 1 : 0;
            last = now;
            if (still >= 10) resolve();
            else if (Date.now() > until) reject(new Error('the screen kept moving'));
            else requestAnimationFrame(look);
          };
          requestAnimationFrame(look);
        }),
    );

/**
 * Wait until a draft just added as screen `i` is ready to be worked in: its inspector has started, the box that asks
 * what it should be has opened, and the screen has settled. That box takes the keyboard when it opens, so text typed
 * into the draft before it does is typed into the box, or has it taken away partway.
 */
export async function draftReady(page: Page, i: number) {
  await inspectorStarted(page, i);
  await expect(page.locator('.ask-bar textarea')).toBeFocused();
  await screenSettled(page, i);
}

/** The button for the model, effort and agent, in the panel or the box on the board. */
export const runButton = (scope: Page | Locator) => scope.getByRole('button', { name: /^(Model and effort|Agent): / });

/** Choose a model, and with an effort that row's effort too, in the menu of the button in `scope`. */
export async function chooseRun(scope: Page | Locator, { model, effort }: { model: string; effort?: string }) {
  await runButton(scope).click();
  if (effort) {
    // A row's effort also picks the row's model, so it takes both.
    await scope.getByRole('menuitem', { name: new RegExp(`^Effort for ${model}: `) }).click();
    await scope.getByRole('menuitemradio', { name: effort, exact: true }).click();
  } else await scope.getByRole('menuitemradio', { name: model, exact: true }).click();
}

/** Switch agents from the rail of the panel's menu, and close it. */
export async function chooseAgent(page: Page, name: string) {
  await runButton(page).click();
  const mark = page.getByRole('menuitemradio', { name, exact: true });
  await mark.click();
  await expect(mark).toBeChecked();
  await page.keyboard.press('Escape');
}

/** Show Claude's panel, if it isn't showing: in the window these flows run in it starts closed. */
export async function openClaude(page: Page) {
  const side = page.locator('.claude-side');
  const button = page.locator('.panel-open.is-claude');
  await expect(side.or(button).filter({ visible: true }).first()).toBeVisible();
  if (!(await side.isVisible())) await button.click();
  await expect(side).toBeVisible();
}

export async function open(page: Page) {
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
}

/**
 * The project holds this many edits. The board saves them a moment after each change (src/shell/useSavedEdits.ts), and
 * a screenshot wears what the project holds: one asked for before that is of the page without the change.
 */
export const editsKept = (page: Page, count: number) =>
  expect
    .poll(async () => {
      const kept = await page.request.get('/__canvas/api/edits/tracked').then((r) => r.json());
      return ((kept as { edits?: unknown[] } | null)?.edits ?? []).length;
    })
    .toBe(count);

/**
 * Select the card header in screen `i` and bump its font size by 10px. The screen is left to settle first: adding
 * another zooms the board out over half a second, and Playwright waits for an element to be still in its own page
 * only, so a click a few milliseconds late lands on whatever has moved under it.
 */
export async function bumpHeaderFont(page: Page, i = 0) {
  await screenSettled(page, i);
  await screen(page, i).locator('.card-header').click();
  await expect(page.locator('.sel-name')).toHaveText('div.card-header');
  const size = page.locator('.field[title="font-size"] input');
  await size.click();
  await size.press('Shift+ArrowUp');
}

/** Give the first screen a name by its label: a change to one field of an item, which two tabs can both make. */
export async function renameScreen(page: Page, name: string) {
  await page.locator('.device-label').first().dblclick();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type(name);
  await page.keyboard.press('Enter');
  await expect(page.locator('.device-label .device-name').first()).toHaveText(name);
}

/** A thing's middle on screen. */
export async function middle(page: Page, selector: string) {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} isn't on screen`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

export async function dragTo(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
}

/** The world transform: changes whenever the canvas pans or zooms. */
export const view = (page: Page) => page.locator('.world').evaluate((el) => (el as HTMLElement).style.transform);

/** Saves of the board's file from now on. */
export function fileSaves(page: Page) {
  const bodies: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/__canvas/api/board/saved')) bodies.push(r.postData() ?? '');
  });
  return bodies;
}

const MCP = 'http://localhost:4410/__canvas/mcp';
/** The sessions flows connected as: what each says it's doing is its own, and lasts a minute on the shared canvas. */
const sessions: string[] = [];
const asSession = (id: string) => ({ 'mcp-session-id': id });

/** `from`: `?from=run` to ask as the run the board has going, as another agent's does. */
export async function connectClaude(from = '') {
  const session = randomUUID();
  sessions.push(session);
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${MCP}${from}`), { requestInit: { headers: asSession(session) } }),
  );
  return client;
}

/** Delete every comment thread on the shared server. */
export async function clearComments(page: Page) {
  const { threads } = await page.request.get('/__canvas/api/comments').then((r) => r.json());
  for (const t of threads) await page.request.post('/__canvas/api/comments/delete', { data: { id: t.id } });
}

/** Take away what earlier flows' sessions said they were doing, as each of them would itself. */
async function clearStatuses(request: APIRequestContext) {
  for (const id of sessions.splice(0)) {
    await request.post(MCP, {
      headers: { ...asSession(id), accept: 'application/json, text/event-stream' },
      data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'set_status', arguments: { text: '' } } },
    });
  }
}

/**
 * End the last flow's runs. Each flow has a browser of its own, and one that first opens the canvas while an agent works
 * is given no key to act with until that is over, its process gone too. `at` is the origin of a canvas other than the
 * flows' usual one: sending an edit starts a run there, so a flow that takes its edits back ends that first.
 */
async function endRuns(request: APIRequestContext, at = '') {
  await request.post(`${at}/__canvas/api/claude/stop`, { data: {} });
  const keysGiven = async () => (await request.post(`${at}/__canvas/api/page-key`, { data: {} })).ok();
  // One that doesn't go when it's asked to is killed after five seconds.
  await expect.poll(keysGiven, { timeout: 10_000 }).toBe(true);
}

/** Take back every edit sent at a canvas, once the run that sending one started is over (`endRuns`). */
export async function takeBackEdits(request: APIRequestContext, at = '') {
  const held = await request.get(`${at}/__canvas/api/edits`).then((r) => r.json());
  if (!held.length) return;
  await endRuns(request, at);
  const res = await request.post(`${at}/__canvas/api/edits/withdraw`, { data: {} });
  expect(res.ok(), await res.text()).toBe(true);
}

// The board is saved in the project, not per browser, so each test starts by clearing it.
export function clearBoardBeforeEach() {
  test.beforeEach(async ({ request }) => {
    await endRuns(request);
    await request.delete('/__canvas/api/board/saved');
    await clearStatuses(request);
  });
}

/** Add something from the toolbar's Add menu: several pages (which opens their list), a draft, a note or a doc. */
export async function addFromMenu(page: Page, what: 'Several pages' | 'Draft' | 'Note' | 'Heading' | 'Doc') {
  await page.getByRole('button', { name: 'Add more' }).click();
  await page.getByRole('menuitem', { name: new RegExp(`^${what}`) }).click();
}

/** Has the page's clock run a thousand times too fast, so what it may spend on work it measures is soon spent. */
export const spendClock = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const now = performance.now.bind(performance);
    performance.now = () => now() * 1000;
  });

/** The right panel's list of the board, or its Layers tab where that was used last, as `O` shows it. */
export async function openOutline(page: Page) {
  await page.keyboard.press('o');
  await expect(
    page
      .locator('.panel [role="tab"][data-tab="board"], .panel [role="tab"][data-tab="layers"]')
      .and(page.locator('[aria-selected="true"]')),
  ).toBeVisible();
}

/** The threads in the right panel: its Comments tab, or the button at the board's top corner while it is closed. */
export async function showComments(page: Page) {
  const panel = page.locator('.app > .panel');
  await panel.waitFor({ state: 'attached' });
  const tab = panel.locator('[role="tab"][data-tab="comments"]');
  if (!(await panel.isVisible())) await page.locator('.panel-comments').click();
  else if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click();
  await expect(tab).toBeVisible();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

/** A colour field's swatch button, which opens its picker. */
export const wellOf = (field: Locator): Locator => field.locator('.color-swatch');

/**
 * Opens a colour field's picker as a person who has scrolled to it does. A picker closes as what it hangs from
 * scrolls, and a scroll made for a click is only heard in the next frame, so one is let pass first.
 */
export async function openPicker(field: Locator): Promise<void> {
  await wellOf(field).scrollIntoViewIfNeeded();
  await field.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await wellOf(field).click();
}

/** Picks a colour as a person who types one does: opens the field's picker, types it, and closes it again. */
export async function pickColor(field: Locator, css: string): Promise<void> {
  await openPicker(field);
  const box = field.getByRole('textbox', { name: 'Colour value' });
  await box.fill(css);
  await box.press('Enter');
  await box.press('Escape');
  await expect(field.getByRole('dialog')).toHaveCount(0);
}
