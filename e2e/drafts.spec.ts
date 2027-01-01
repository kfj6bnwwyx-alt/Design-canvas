import fs from 'node:fs/promises';
import {
  addFromMenu,
  clearBoardBeforeEach,
  clearComments,
  connectClaude,
  inspectorStarted,
  open,
  screen,
  screenSettled,
} from './helpers.ts';
import { expect, type Page, test } from './test.ts';

clearBoardBeforeEach();

const DRAFTS = 'fixtures/vite-react/.canvas/drafts';
test.afterEach(() => fs.rm(DRAFTS, { recursive: true, force: true }));

const pageWith = (heading: string) => `<!doctype html><html><head><title>${heading}</title></head>
<body><h1 class="draft-heading">${heading}</h1></body></html>`;

test('Claude draws a screen that is not in the app, and redraws it', async ({ page }) => {
  await open(page);
  const claude = await connectClaude();
  await claude.callTool({ name: 'draft_screen', arguments: { name: 'Pricing', html: pageWith('Plans') } });

  const label = page.locator('.device-label', { hasText: 'Pricing' });
  await expect(label.locator('.device-draft')).toHaveText('Draft');
  await expect(screen(page, 1).locator('.draft-heading')).toHaveText('Plans');
  expect(await fs.readFile(`${DRAFTS}/pricing.html`, 'utf8')).toContain('Plans');

  // It's a screen like any other: its elements can be selected, and Claude sees where it's kept.
  await screen(page, 1).locator('.draft-heading').click();
  await expect(page.locator('.sel-name')).toHaveText('h1.draft-heading');
  await expect
    .poll(async () => JSON.stringify((await claude.callTool({ name: 'list_screens', arguments: {} })).content))
    .toContain('.canvas/drafts/pricing.html');

  // The same name replaces it, on the same screen.
  await claude.callTool({ name: 'draft_screen', arguments: { name: 'Pricing', html: pageWith('New plans') } });
  await expect(screen(page, 1).locator('.draft-heading')).toHaveText('New plans');
  await expect(page.locator('.device')).toHaveCount(2);
  await claude.close();
});

test("a draft's file written by something else shows on its screens, with no reload of the board", async ({ page }) => {
  await open(page);
  const claude = await connectClaude();
  await claude.callTool({ name: 'draft_screen', arguments: { name: 'Script', html: pageWith('Before') } });
  await expect(screen(page, 1).locator('.draft-heading')).toHaveText('Before');
  await page.evaluate(() => {
    (window as unknown as { boardStayed: boolean }).boardStayed = true;
  });

  // A script writes the file straight to disk, twice, as a run that couldn't send the page through the tool might.
  await fs.writeFile(`${DRAFTS}/script.html`, pageWith('Halfway'));
  await fs.writeFile(`${DRAFTS}/script.html`, pageWith('After'));

  await expect(screen(page, 1).locator('.draft-heading')).toHaveText('After');
  expect(await page.evaluate(() => (window as unknown as { boardStayed?: boolean }).boardStayed)).toBe(true);
  await expect(page.locator('.device')).toHaveCount(2);
  await claude.close();
});

test('a built page takes over from its draft, with its place and comments', async ({ page }) => {
  await clearComments(page);
  await open(page);
  const claude = await connectClaude();
  await claude.callTool({ name: 'draft_screen', arguments: { name: 'Orders', html: pageWith('Orders') } });
  const draftPage = '/__canvas-draft/orders';
  await expect(screen(page, 1).locator('.draft-heading')).toBeVisible();
  await page.request.post('/__canvas/api/comments', {
    data: { anchor: { kind: 'screen', page: draftPage, offset: { x: 0.5, y: 0.5 } }, body: 'Roomier, please' },
  });

  const done = await claude.callTool({ name: 'promote_draft', arguments: { draft: draftPage, page: '/orders' } });
  expect(done.isError).toBeFalsy();
  await expect(page.locator('.device-draft')).toHaveCount(0);
  await expect(page.locator('.device-label', { hasText: 'Orders' })).toBeVisible();
  await expect(screen(page, 1).locator('.card-header')).toBeVisible();
  await expect(fs.access(`${DRAFTS}/orders.html`)).rejects.toThrow();
  // Moved aside, never deleted.
  expect(await fs.readFile(`${DRAFTS}/.removed/orders.html`, 'utf8')).toBe(pageWith('Orders'));

  const { threads } = await page.request.get('/__canvas/api/comments').then((r) => r.json());
  expect(threads[0].anchor.page).toBe('/orders');
  await clearComments(page);
  await claude.close();
});

test('with two tabs open one swaps a promoted draft, once, and the other follows', async ({ page }) => {
  await open(page);
  const other = await page.context().newPage();
  await open(other);
  const claude = await connectClaude();
  await claude.callTool({ name: 'draft_screen', arguments: { name: 'Orders', html: pageWith('Orders') } });
  for (const tab of [page, other]) await expect(tab.locator('.device-draft')).toHaveCount(1);
  const answers: string[] = [];
  for (const tab of [page, other])
    tab.on('request', (r) => void (r.url().endsWith('/api/proposal-outcome') && answers.push(r.postData() ?? '')));

  const args = { draft: '/__canvas-draft/orders', page: '/orders' };
  expect((await claude.callTool({ name: 'promote_draft', arguments: args })).isError).toBeFalsy();
  for (const tab of [page, other]) {
    await expect(tab.locator('.device-draft')).toHaveCount(0);
    await expect(tab.locator('.device')).toHaveCount(2);
    await expect(screen(tab, 1).locator('.card-header')).toBeVisible();
  }
  expect(answers).toHaveLength(1);
  // The file is aside, so there is nothing left to promote.
  expect((await claude.callTool({ name: 'promote_draft', arguments: args })).isError).toBe(true);
  await claude.close();
});

test('changing text in a draft saves the file as it was, with only that text changed', async ({ page }) => {
  const doctype = '<!doctype html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN" "http://www.w3.org/TR/xhtml1/strict.dtd">';
  const content = (text: string) => `<!-- first -->
${doctype}
<!-- second -->
<html><head><title>Plans</title></head><body><p class="lead">${text} <b class="who" style="color: red">you</b></p></body></html>
<!-- last -->
`;
  await open(page);
  const claude = await connectClaude();
  await claude.callTool({ name: 'draft_screen', arguments: { name: 'Pricing', html: content('Hello there,') } });
  await claude.close();
  const draft = screen(page, 1);
  await expect(draft.locator('b')).toHaveText('you');
  const file = `${DRAFTS}/pricing.html`;
  const original = await fs.readFile(file, 'utf8');

  // A preview on the child, which lives in the page only.
  await expect(async () => {
    await draft.locator('b').click();
    await expect(page.locator('.sel-name')).toHaveText('b.who', { timeout: 500 });
  }).toPass();
  const size = page.locator('.field[title="font-size"] input');
  await size.click();
  await size.press('Shift+ArrowUp');
  await expect.poll(() => draft.locator('b').evaluate((el) => el.style.fontSize)).not.toBe('');

  // Then a change on its parent, which holds the child as the page shows it.
  await draft.locator('p').dblclick({ position: { x: 4, y: 8 } });
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('Oh! ');
  await page.keyboard.press('Enter');
  await expect(draft.locator('p')).toContainText('Oh! ');

  await expect.poll(() => fs.readFile(file, 'utf8')).toContain('Oh! ');
  const saved = await fs.readFile(file, 'utf8');
  expect(saved).not.toContain('font-size');
  expect(saved).toContain('<b class="who" style="color: red">you</b>');
  expect(saved.startsWith(`<!-- first -->\n${doctype}\n<!-- second -->\n<html>`)).toBe(true);
  expect(saved.trim().endsWith('</html>\n<!-- last -->')).toBe(true);

  // Undo gives back the very file, however it was written.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => fs.readFile(file, 'utf8')).toBe(original);
});

const HELD = (body: string) => `<!doctype html><html><head><title>Held</title></head><body>${body}</body></html>`;

/** Listen for the server's word that a draft's file changed, apart from the board's own listener. */
async function listenForDraftChange(page: Page) {
  await page.evaluate(async () => {
    const key = localStorage.getItem(`canvas:page-key:${location.port}`) ?? '';
    const { body } = await fetch('/__canvas/api/events', { headers: { 'x-canvas-page-key': key } });
    const reader = body?.pipeThrough(new TextDecoderStream()).getReader();
    const heard = async () => {
      for (let all = ''; ; ) {
        const next = await reader?.read();
        if (!next || next.done) return false;
        all += next.value;
        if (all.includes('event: drafts-changed\n')) return true;
      }
    };
    (window as unknown as { changed: Promise<boolean> }).changed = heard();
  });
}
const drafted = (page: Page) => page.evaluate(() => (window as unknown as { changed: Promise<boolean> }).changed);

async function startTyping(page: Page, text: string) {
  const claude = await connectClaude();
  await claude.callTool({
    name: 'draft_screen',
    arguments: { name: 'Held', html: HELD('<p>Hello there</p>') },
  });
  await claude.close();
  const draft = screen(page, 1);
  await expect(draft.locator('p')).toHaveText('Hello there');
  await inspectorStarted(page, 1);
  await screenSettled(page, 1);
  // The page takes a double-click for typing once the board has told it the mode, which a pick shows it has.
  await expect(async () => {
    await draft.locator('p').click();
    await expect(page.locator('.sel-name')).toHaveText('p', { timeout: 500 });
  }).toPass();
  await draft.locator('p').dblclick();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.type(text);
  await expect(draft.locator('p')).toContainText(text);
  return draft;
}

test('a draft changed on disk while text is typed in it waits, then takes the typing into the new file', async ({
  page,
}) => {
  await open(page);
  const draft = await startTyping(page, 'Oh! ');
  const file = `${DRAFTS}/held.html`;
  await listenForDraftChange(page);
  await fs.writeFile(file, HELD('<h2>Added</h2><p>Hello there</p>'));
  await drafted(page);
  // The page isn't loaded under what's being typed.
  await expect(draft.locator('p')).toHaveAttribute('contenteditable', 'plaintext-only');
  await expect(draft.locator('p')).toContainText('Oh! ');
  await page.keyboard.press('Enter');

  // What was typed is in the file as it is now, and the screen shows that file.
  await expect.poll(() => fs.readFile(file, 'utf8')).toContain('Oh! Hello there');
  expect(await fs.readFile(file, 'utf8')).toContain('<h2>Added</h2>');
  await expect(draft.locator('h2')).toHaveText('Added');
  await expect(draft.locator('p')).toContainText('Oh! Hello there');

  // One step of undo gives back the file as it was written by the other.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => fs.readFile(file, 'utf8')).toBe(HELD('<h2>Added</h2><p>Hello there</p>'));
});

test('Esc on text typed in a draft that changed on disk drops the typing, and the new file loads', async ({ page }) => {
  await open(page);
  const draft = await startTyping(page, 'Oh! ');
  const file = `${DRAFTS}/held.html`;
  await listenForDraftChange(page);
  await fs.writeFile(file, HELD('<h2>Added</h2><p>Hello there</p>'));
  await drafted(page);
  await expect(draft.locator('p')).toContainText('Oh! ');
  await page.keyboard.press('Escape');
  await expect(draft.locator('h2')).toHaveText('Added');
  await expect(draft.locator('p')).toHaveText('Hello there');
  expect(await fs.readFile(file, 'utf8')).not.toContain('Oh!');
});

test("typing that the changed file has no place for isn't dropped: the new page loads and the text is given back", async ({
  page,
}) => {
  await open(page);
  const draft = await startTyping(page, 'Oh! ');
  const file = `${DRAFTS}/held.html`;
  await listenForDraftChange(page);
  await fs.writeFile(file, HELD('<p>Something else entirely</p>'));
  await drafted(page);
  await page.keyboard.press('Enter');

  await expect(draft.locator('p')).toHaveText('Something else entirely');
  const notice = page.locator('.app-down[role="alert"]');
  await expect(notice).toContainText('Oh! Hello there');
  expect(await fs.readFile(file, 'utf8')).toBe(HELD('<p>Something else entirely</p>'));
  // It stays until it's let go, long enough to copy from.
  await notice.getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice).toHaveCount(0);
});

test('a draft with <plaintext> shows its text, and nothing after the tag comes alive', async ({ page }) => {
  await open(page);
  const claude = await connectClaude();
  const html = `<!doctype html><title>Raw</title><h1>Before</h1><plaintext><b>not bold</b>
<script>document.title = 'ran'</script>`;
  await claude.callTool({ name: 'draft_screen', arguments: { name: 'Raw', html } });
  await claude.close();
  const draft = screen(page, 1);
  await expect(draft.locator('h1')).toHaveText('Before');
  await expect(draft.locator('pre')).toContainText('<b>not bold</b>');
  await expect(draft.locator('pre')).toContainText("document.title = 'ran'");
  await expect(draft.locator('body')).not.toContainText('couldn’t be shown');
  expect(await draft.locator('b').count()).toBe(0);
  expect(await draft.locator('plaintext').count()).toBe(0);
});

test("a new draft isn't sent messages before its page is there to hear them", async ({ page }) => {
  const warnings: string[] = [];
  page.on('console', (m) => {
    if (m.text().includes("Failed to execute 'postMessage'")) warnings.push(m.text());
  });
  await open(page);
  for (let i = 0; i < 3; i++) await addFromMenu(page, 'Draft');
  await expect(page.locator('.device')).toHaveCount(4);
  await expect(screen(page, 3).locator('h1')).toHaveText(/^New draft/);
  expect(warnings).toEqual([]);
});

test('with no app at all, a canvas still works: draft a screen from the toolbar', async ({ page }) => {
  await fs.rm('fixtures/no-app/.canvas', { recursive: true, force: true });
  await page.request.delete('http://localhost:4413/__canvas/api/board/saved', {
    headers: { origin: 'http://localhost:4413' },
  });
  await page.goto('http://localhost:4413/__canvas/');
  await expect(screen(page, 0).locator('h1')).toHaveText('This canvas has no app');
  await expect(page.locator('.app-down')).toHaveCount(0);

  await addFromMenu(page, 'Draft');
  const label = page.locator('.device-label', { hasText: 'New draft' });
  await expect(label.locator('.device-draft')).toHaveText('Draft');
  await expect(screen(page, 1).locator('h1')).toHaveText('New draft');
  await expect(page.getByText('A draft, not in your app yet.')).toBeVisible();
  await fs.rm('fixtures/no-app/.canvas', { recursive: true, force: true });
});

test("a draft's own scripts don't run and it can't send itself elsewhere, and it still works with the canvas", async ({
  page,
}) => {
  await open(page);
  const claude = await connectClaude();
  await claude.callTool({
    name: 'draft_screen',
    arguments: {
      name: 'Other',
      // Valid as a script, since the tag this comment names isn't added to a page that already has it.
      html: '// data-canvas-inspector\ndocument.title = "loaded";',
    },
  });
  const html = `<!doctype html><html><head>
    <meta http-equiv="refresh" content="0;url=https://example.com/?stolen=1">
    <script src="/__canvas-draft/other"></script>
  </head><body><h1 class="draft-heading">Sealed</h1><p class="refused">waiting</p>
  <script>document.querySelector('.refused').textContent = 'ran'; location.href = 'https://example.com/?stolen=2';</script>
  </body></html>`;
  await claude.callTool({ name: 'draft_screen', arguments: { name: 'Sealed', html } });

  const sealed = screen(page, 2);
  await expect(sealed.locator('.draft-heading')).toHaveText('Sealed');
  // Long enough for a refresh to have happened, with the inline script refused.
  await page.waitForTimeout(500);
  await expect(sealed.locator('.refused')).toHaveText('waiting');
  const frame = page.frames().find((f) => f.url().includes('/__canvas-draft/sealed'));
  expect(frame?.url()).toContain('/__canvas-draft/sealed');
  expect(await frame?.title()).not.toBe('loaded');
  // The inspector still loaded: its element can be selected.
  await sealed.locator('.draft-heading').click();
  await expect(page.locator('.sel-name')).toHaveText('h1.draft-heading');
  await claude.close();
});

test("a draft's script can't reach the running app, or send anything out", async ({ page }) => {
  await open(page);
  const claude = await connectClaude();
  await claude.callTool({ name: 'draft_screen', arguments: { name: 'Sealed', html: pageWith('Sealed') } });
  await expect(screen(page, 1).locator('.draft-heading')).toHaveText('Sealed');
  const frame = page.frames().find((f) => f.url().includes('/__canvas-draft/sealed'));
  if (!frame) throw new Error('no frame for the draft');
  const tried = await frame.evaluate(async () => {
    const outcome = (p: Promise<Response>) =>
      p.then(
        (r) => r.status,
        () => 'blocked',
      );
    return {
      origin: location.origin,
      app: await outcome(fetch('http://localhost:4420/')),
      viaRedirect: await outcome(fetch('/')),
      elsewhere: await outcome(fetch('https://example.com/')),
      canvas: await outcome(fetch('http://localhost:4410/__canvas/api/comments')),
    };
  });
  expect(tried).toEqual({
    origin: 'http://localhost:4430',
    app: 'blocked',
    viaRedirect: 'blocked',
    elsewhere: 'blocked',
    canvas: 'blocked',
  });
  await claude.close();
});

// The canvas in front of fixtures/tailwind-html: plain files from a server that allows no other origin anything.
test("a draft wears the font of an app that allows no other origin, though the browser kept the app's own copy", async ({
  page,
}) => {
  const drafts = 'fixtures/tailwind-html/.canvas/drafts';
  const fontPage = await fs.readFile('fixtures/tailwind-html/font.html', 'utf8');
  await fs.mkdir(drafts, { recursive: true });
  await fs.writeFile(`${drafts}/in-the-font.html`, fontPage);
  const fontStatus = () =>
    page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].map((font) => font.status);
    });
  try {
    // The app's own page first, so the browser has the font as that page was given it.
    await page.goto('http://localhost:4421/font.html');
    expect(await fontStatus()).toEqual(['loaded']);

    await page.goto('http://localhost:4431/__canvas-draft/in-the-font');
    await expect(page.locator('h1')).toHaveText('AAA');
    expect(await fontStatus()).toEqual(['loaded']);
  } finally {
    await fs.rm(drafts, { recursive: true, force: true });
  }
});

test("drafting a removed screen's name again keeps the old file, and only then", async ({ page }) => {
  await open(page);
  const claude = await connectClaude();
  const draw = (heading: string) =>
    claude.callTool({ name: 'draft_screen', arguments: { name: 'Pricing', html: pageWith(heading) } });
  const removed = `${DRAFTS}/.removed/pricing.html`;
  await draw('First');
  await expect(screen(page, 1).locator('.draft-heading')).toHaveText('First');

  // Redrawing a draft that's on the board replaces it, keeping nothing.
  await draw('Second');
  await expect(screen(page, 1).locator('.draft-heading')).toHaveText('Second');
  await expect(fs.access(removed)).rejects.toThrow();

  await claude.callTool({ name: 'remove_screen', arguments: { page: '/__canvas-draft/pricing' } });
  await expect(page.locator('.device')).toHaveCount(1);
  const reply = JSON.stringify((await draw('Third')).content);
  await expect(screen(page, 1).locator('.draft-heading')).toHaveText('Third');
  expect(await fs.readFile(removed, 'utf8')).toContain('Second');
  expect(await fs.readFile(`${DRAFTS}/pricing.html`, 'utf8')).toContain('Third');
  expect(reply).toContain('.canvas/drafts/.removed/pricing.html');
  await claude.close();
});

test("a draft's 14 days count from when its screen left the board", async ({ page }) => {
  await open(page);
  const claude = await connectClaude();
  await claude.callTool({ name: 'draft_screen', arguments: { name: 'Pricing', html: pageWith('Plans') } });
  await expect(screen(page, 1).locator('.draft-heading')).toHaveText('Plans');
  const file = `${DRAFTS}/pricing.html`;
  const old = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  await fs.utimes(file, old, old);
  const age = async () => Date.now() - (await fs.stat(file)).mtimeMs;

  await claude.callTool({ name: 'remove_screen', arguments: { page: '/__canvas-draft/pricing' } });
  await expect.poll(age).toBeLessThan(60_000);
  await claude.close();
});

test('from_page reads a page no screen has shown, as the app serves it', async ({ page }) => {
  await open(page);
  const claude = await connectClaude();
  const reply = await claude.callTool({
    name: 'draft_screen',
    arguments: {
      name: 'Odd card',
      from_page: '/similar.html',
      selector: 'article#odd',
      element_html: '<article class="card" id="odd"><h2>Now ordinary</h2></article>',
    },
  });
  expect(reply.isError).toBeFalsy();
  expect(JSON.stringify(reply.content)).toContain('as the app serves it');
  await expect(screen(page, 1).locator('#odd h2')).toHaveText('Now ordinary');
  await expect(screen(page, 1).locator('.card h2').first()).toHaveText('Orders');
  // The app's own stylesheet still dresses it.
  const border = (i: number) =>
    screen(page, i)
      .locator('#odd')
      .evaluate((el) => getComputedStyle(el).borderTopStyle);
  expect(await border(1)).toBe('solid');

  // A page the app doesn't serve says why.
  const missing = await claude.callTool({
    name: 'draft_screen',
    arguments: { name: 'Gone', from_page: '/nowhere.php?missing', selector: 'h1', element_html: '<h1>x</h1>' },
  });
  expect(missing.isError).toBe(true);
  await claude.close();
});

test('from_page on a canvas with no app says there is no app', async () => {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const claude = new Client({ name: 'e2e', version: '1.0.0' });
  await claude.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4413/__canvas/mcp')));
  const reply = await claude.callTool({
    name: 'draft_screen',
    arguments: { name: 'P', from_page: '/pricing', selector: 'h1', element_html: '<h1>x</h1>' },
  });
  expect(reply.isError).toBe(true);
  expect(JSON.stringify(reply.content)).toContain('no app (--no-app)');
  await claude.close();
});

test('a draft drawn again with no size named updates the screen it has, whatever size that is', async ({ page }) => {
  await open(page);
  const claude = await connectClaude();
  const draw = async (more: Record<string, unknown>, heading: string) => {
    const args = { name: 'Pricing', html: pageWith(heading), ...more };
    const said = await claude.callTool({ name: 'draft_screen', arguments: args });
    return JSON.parse((said.content as { text: string }[])[0].text);
  };
  const shown = async () => {
    const said = await claude.callTool({ name: 'list_screens', arguments: {} });
    const screens = JSON.parse((said.content as { text: string }[])[0].text) as { page: string; device: string }[];
    return screens.filter((s) => s.page === '/__canvas-draft/pricing');
  };

  expect(await draw({ device: 'Tablet' }, 'Plans')).not.toHaveProperty('updated');
  await expect(screen(page, 1).locator('.draft-heading')).toHaveText('Plans');

  expect(await draw({}, 'New plans')).toMatchObject({ shown: true, updated: true });
  await expect(screen(page, 1).locator('.draft-heading')).toHaveText('New plans');
  await expect(page.locator('.device')).toHaveCount(2);
  await expect.poll(shown).toMatchObject([{ device: 'Tablet' }]);

  // A height with no size goes on that screen too.
  expect(await draw({ height: 640 }, 'Short plans')).toMatchObject({ updated: true });
  await expect.poll(shown).toMatchObject([{ device: 'Tablet', height: 640 }]);

  // A size no screen of it has is still a screen of its own.
  expect(await draw({ device: 'Mobile' }, 'Phone plans')).not.toHaveProperty('updated');
  await expect(page.locator('.device')).toHaveCount(3);
  await claude.close();
});

test('a draft drawn over a page that isn’t at the root has its relative styles and pictures', async ({ page }) => {
  await open(page);
  const claude = await connectClaude();
  // Its media can't play in a draft (`draftCsp`), but is asked for where the page has it.
  const media: string[] = [];
  page.on('request', (request) => {
    if (/\.(mp4|mp3)$/.test(request.url())) media.push(new URL(request.url()).pathname);
  });
  const reply = await claude.callTool({
    name: 'draft_screen',
    arguments: {
      name: 'Post',
      from_page: '/blog/post.html',
      selector: 'p.lead',
      element_html: '<p class="lead">Ours</p>',
    },
  });
  expect(reply.isError).toBeFalsy();
  const draft = screen(page, 1);
  await expect(draft.locator('.lead')).toHaveText('Ours');
  await expect(draft.locator('h1')).toHaveCSS('color', 'rgb(12, 34, 56)');
  const width = (name: string) => () => draft.locator(name).evaluate((img: HTMLImageElement) => img.naturalWidth);
  await expect.poll(width('img.plain')).toBe(12);
  await expect.poll(width('img.set')).toBe(14);
  // The style block's picture: the address the browser made of it, asked for as a picture.
  const tile = () =>
    draft.locator('.tile').evaluate(async (el) => {
      const picture = new Image();
      picture.src = /url\("(.*)"\)/.exec(getComputedStyle(el).backgroundImage)?.[1] ?? '';
      await picture.decode().catch(() => {});
      return picture.naturalWidth;
    });
  await expect.poll(tile).toBe(14);
  const fonts = () => draft.locator(':root').evaluate(() => [...document.fonts].map((f) => `${f.family} ${f.status}`));
  await expect.poll(fonts).toContain('Posted loaded');
  await expect.poll(() => [...new Set(media)].sort()).toEqual(['/blog/media/clip.mp4', '/blog/media/tone.mp3']);
  await claude.close();
});
