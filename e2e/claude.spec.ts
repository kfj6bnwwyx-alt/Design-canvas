import { expect, type Page, test } from '@playwright/test';
import { bumpHeaderFont, clearBoardBeforeEach, connectClaude, open, screen } from './helpers.ts';

clearBoardBeforeEach();

test('Claude adds screens to the board, and a repeat brings the same one back', async ({ page }) => {
  await open(page);
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const claude = new Client({ name: 'e2e', version: '1.0.0' });
  await claude.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4410/__canvas/mcp')));
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = await claude.callTool({ name, arguments: args });
    return JSON.parse((r.content as { text: string }[])[0].text);
  };

  expect(await call('add_screen', { page: '/orders', name: 'Orders', device: 'Mobile' })).toMatchObject({ ok: true });
  await expect(page.locator('.device')).toHaveCount(2);
  const added = page.locator('.device-label').nth(1);
  await expect(added.locator('.device-name')).toHaveText('Orders');
  await expect(added.locator('.device-meta')).toHaveText(/^390×/);
  await expect(screen(page, 1).locator('.card-header')).toBeVisible();

  // Asked for again: the same screen, renamed, rather than a second one.
  expect(await call('add_screen', { page: '/orders', name: 'All orders', device: 'Mobile' })).toMatchObject({
    ok: true,
  });
  await expect(added.locator('.device-name')).toHaveText('All orders');
  await expect(page.locator('.device')).toHaveCount(2);

  // Claude can see what's there, by the name people see.
  await expect
    .poll(async () => (await call('list_screens', {})).map((s: { page: string; name: string }) => s.name))
    .toContainEqual(expect.stringContaining('All orders'));

  // Two at once both land.
  await Promise.all([call('add_screen', { page: '/a' }), call('add_screen', { page: '/b' })]);
  await expect(page.locator('.device')).toHaveCount(4);
  await claude.close();
});

test('marks a screen ready for dev, and Claude can read it', async ({ page }) => {
  await open(page);
  await page.locator('.device-label').first().click();
  await page.getByRole('checkbox', { name: 'Ready for dev' }).check();
  await expect(page.locator('.device-ready')).toHaveText('Ready');

  const claude = await connectClaude();
  const list = async () => {
    const r = await claude.callTool({ name: 'list_screens', arguments: {} });
    return JSON.parse((r.content as { text: string }[])[0].text);
  };
  await expect.poll(async () => (await list())[0].ready).toBe(true);
  await claude.close();

  // The activity log says who signed it off, and when.
  const events = () =>
    page.request
      .get('/__canvas/api/activity')
      .then((r) => r.json() as Promise<{ event: string; at: string; who: { kind: string } }[]>);
  await expect.poll(async () => (await events()).filter((e) => e.event === 'ready').length).toBeGreaterThan(0);
  const ready = (await events()).filter((e) => e.event === 'ready').at(-1);
  expect(ready?.who.kind).toBe('person');
  expect(Number.isNaN(Date.parse(ready?.at ?? ''))).toBe(false);
  await page.getByRole('button', { name: /^Activity/ }).click();
  await expect(page.locator('.activity-list li').first()).toContainText('marked a screen ready for dev');

  await page.reload();
  await expect(page.locator('.device-ready')).toHaveText('Ready');
  await page.locator('.device-label').first().click();
  await page.getByRole('checkbox', { name: 'Ready for dev' }).uncheck();
  await expect(page.locator('.device-ready')).toHaveCount(0);
  await expect.poll(async () => (await events()).at(-1)?.event).toBe('unready');
});

test("shows what Claude is doing, on the canvas and on the screen it's working on", async ({ page }) => {
  await open(page);
  const claude = await connectClaude();
  const line = page.locator('.agent-line');
  // The server holds the status, so one from an earlier test may still be showing.
  await claude.callTool({ name: 'set_status', arguments: { text: '' } });
  await expect(line).toBeEmpty();
  await expect(page.locator('.agent-marker')).toHaveCount(0);

  await claude.callTool({ name: 'set_status', arguments: { text: 'Thinking it over' } });
  await expect(line).toHaveText(/Claude · Thinking it over/);
  await expect(page.locator('.agent-marker')).toHaveCount(0);

  await claude.callTool({ name: 'set_status', arguments: { text: 'Fixing the header', page: '/' } });
  await expect(line).toHaveText(/Fixing the header/);
  await expect(page.locator('.agent-marker')).toHaveCount(1);

  // Its other tools move it too.
  await claude.callTool({ name: 'add_screen', arguments: { page: '/orders', name: 'Orders', device: 'Mobile' } });
  await expect(line).toHaveText(/Added Orders to the board/);
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(page.locator('.agent-marker')).toHaveAttribute('style', /translate\(/);

  // A canvas opened now shows it as well.
  await page.reload();
  await expect(line).toHaveText(/Added Orders/);

  await claude.callTool({ name: 'set_status', arguments: { text: '' } });
  await expect(line).toBeEmpty();
  await expect(page.locator('.agent-marker')).toHaveCount(0);
  await claude.close();
});

test("Claude's marker sits on the element it names, and the screen is worked on as a whole when it's gone", async ({
  page,
}) => {
  await open(page);
  const claude = await connectClaude();
  const avatar = page.locator('.agent-marker .agent-avatar');
  const centre = async () => {
    const box = await avatar.boundingBox();
    return box && { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const status = (args: Record<string, unknown>) => claude.callTool({ name: 'set_status', arguments: args });
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();

  // With only a page it sits on the screen's top-right corner, and the whole screen is marked as worked on.
  await status({ text: 'Fixing the header', page: '/' });
  await expect(page.locator('.device-working')).toHaveCount(1);
  const device = await page.locator('.device').first().boundingBox();
  if (!device) throw new Error('no screen');
  await expect.poll(centre).toEqual({ x: expect.closeTo(device.x + device.width, 0), y: expect.closeTo(device.y, 0) });

  // Naming an element puts it on that element's corner, and the screen around it stays clear.
  await status({ text: 'Fixing the header', page: '/', selector: '.card-header' });
  const header = await screen(page, 0).locator('.card-header').boundingBox();
  if (!header) throw new Error('no header');
  await expect.poll(centre).toEqual({ x: expect.closeTo(header.x + header.width, 0), y: expect.closeTo(header.y, 0) });
  await expect(page.locator('.device-working')).toHaveCount(0);

  // An element that isn't in the page: back to the screen, marked as a whole.
  await status({ text: 'Fixing the header', page: '/', selector: '.no-such-element' });
  await expect(page.locator('.device-working')).toHaveCount(1);
  await expect.poll(centre).toEqual({ x: expect.closeTo(device.x + device.width, 0), y: expect.closeTo(device.y, 0) });

  await status({ text: '' });
  await expect(page.locator('.device-working')).toHaveCount(0);
  await claude.close();
});

test('Claude takes a screenshot of a page at a device size', async () => {
  const claude = await connectClaude();
  const png = async (args: Record<string, unknown>) => {
    const r = await claude.callTool({ name: 'screenshot_page', arguments: args });
    expect(r.isError).toBeFalsy();
    const [image] = r.content as { type: string; data: string; mimeType: string }[];
    expect(image).toMatchObject({ type: 'image', mimeType: 'image/png' });
    const bytes = Buffer.from(image.data, 'base64');
    // Width and height sit at fixed places in a PNG's header.
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  };
  expect(await png({ page: '/', device: 'Mobile' })).toEqual({ width: 390, height: 844 });
  expect(await png({ page: '/' })).toEqual({ width: 1280, height: 800 });
  await claude.close();
});

test('a sent edit comes with a picture of its element, read by reference', async ({ request }) => {
  const id = 'pic-1';
  const edit = {
    id,
    framework: 'react',
    css: 'tailwind',
    element: {
      source: null,
      page: '/',
      selector: '.card-header',
      classes: 'card-header',
      text: '',
      html: '<div class="card-header"></div>',
    },
    changes: [{ prop: 'padding-top', from: 'py-3', to: 'pt-4' }],
    status: 'pending',
  };
  expect((await request.post('/__canvas/api/edits', { data: { edits: [edit] } })).ok()).toBe(true);
  const claude = await connectClaude();
  const picture = async () => {
    const r = await claude.callTool({ name: 'get_pending_edits', arguments: {} });
    const { edits } = JSON.parse((r.content as { text: string }[])[0].text);
    return edits.find((e: { id: string }) => e.id === id)?.picture as string | undefined;
  };
  // Taken after the send, so it is there a moment later, never in its way.
  await expect.poll(picture, { timeout: 20_000 }).toBe(`canvas://edits/${id}/picture`);
  const read = await claude.readResource({ uri: `canvas://edits/${id}/picture` });
  const [image] = read.contents as { mimeType: string; blob: string }[];
  expect(image.mimeType).toBe('image/png');
  const bytes = Buffer.from(image.blob, 'base64');
  // The element and a little around it: a small picture, not the page.
  expect(bytes.readUInt32BE(16)).toBeLessThan(1280);
  expect(bytes.readUInt32BE(20)).toBeLessThan(800);

  // Withdrawn, it goes with the edit.
  await request.post('/__canvas/api/edits/withdraw', { data: { ids: [id] } });
  await expect.poll(picture).toBeUndefined();
  await claude.close();
});

test('shows a variant Claude proposes over MCP', async ({ page }) => {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  await open(page);
  await screen(page, 0).locator('.card-header').click();
  const selector = ((await page.locator('.sel-head').getAttribute('title')) ?? '').split('\n')[0];

  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4410/__canvas/mcp')));
  const result = await client.callTool({
    name: 'propose_variant',
    arguments: { screen: '/', name: 'Roomy', changes: [{ selector, prop: 'padding-top', value: '24px' }] },
  });
  await client.close();
  expect(result.isError).toBeFalsy();

  await expect(page.locator('.variant-name')).toHaveText('Roomy');
  await expect(screen(page, 1).locator('.card-header')).toHaveCSS('padding-top', '24px');
  await expect(screen(page, 0).locator('.card-header')).toHaveCSS('padding-top', '12px');
  await expect(page.locator('.edit-variant')).toHaveText('Roomy');
});

test('two variants Claude proposes at once both appear', async ({ page }) => {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  await open(page);
  await screen(page, 0).locator('.card-header').click();
  const selector = ((await page.locator('.sel-head').getAttribute('title')) ?? '').split('\n')[0];
  const call = async (name: string, value: string) => {
    const client = new Client({ name: 'e2e', version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4410/__canvas/mcp')));
    const changes = [{ selector, prop: 'padding-top', value }];
    await client.callTool({ name: 'propose_variant', arguments: { screen: '/', name, changes } });
    await client.close();
  };
  await Promise.all([call('Roomy', '24px'), call('Compact', '4px')]);
  await expect(page.locator('.variant-name')).toHaveCount(2);
  expect((await page.locator('.variant-name').allTextContents()).sort()).toEqual(['Compact', 'Roomy']);
  // Each got its own place: the second didn't overwrite the first.
  const xs = await page.locator('.device').evaluateAll((els) => els.map((e) => (e as HTMLElement).style.left));
  expect(new Set(xs).size).toBe(3);
});

test('a screenshot wears the edits waiting in the canvas, says so, and gives the plain page when asked', async ({
  page,
}) => {
  await open(page);
  const claude = await connectClaude();
  const shot = async (args: Record<string, unknown> = {}) => {
    const r = await claude.callTool({ name: 'screenshot_page', arguments: { page: '/', ...args } });
    expect(r.isError, JSON.stringify(r.content).slice(0, 300)).toBeFalsy();
    const content = r.content as { type: string; data?: string; text?: string }[];
    return { png: content[0].data, said: content.find((c) => c.type === 'text')?.text ?? '' };
  };
  const before = await shot();
  expect(before.said).toBe('');

  await bumpHeaderFont(page);
  await expect.poll(async () => (await shot()).said, { timeout: 20_000 }).toContain('wears 1 edit waiting');
  const worn = await shot();
  expect(worn.said).toContain('1 not sent to you');
  expect(worn.said).toContain('edits: false');
  // The header's text is twice the size: far more than the few pixels a live dot can differ by.
  expect(await pixelsApart(page, before.png, worn.png)).toBeGreaterThan(300);

  const plain = await shot({ edits: false });
  expect(plain.said).toContain('1 edit waiting in the canvas is not in this picture');
  expect(await pixelsApart(page, before.png, plain.png)).toBeLessThan(100);

  await page.getByRole('button', { name: 'Discard edit' }).click();
  await expect.poll(async () => (await shot()).said, { timeout: 20_000 }).toBe('');
  await claude.close();
});

/** How many pixels of two PNGs of one size differ: Chrome may draw a moving dot a little differently each time. */
const pixelsApart = (page: Page, a = '', b = '') =>
  page.evaluate(
    async (sources) => {
      const [one, two] = await Promise.all(
        sources.map(async (data) => {
          const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
          const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
          context?.drawImage(image, 0, 0);
          return context?.getImageData(0, 0, image.width, image.height).data ?? new Uint8ClampedArray();
        }),
      );
      let apart = Math.abs(one.length - two.length) / 4;
      for (let i = 0; i < one.length; i += 4)
        if (one[i] !== two[i] || one[i + 1] !== two[i + 1] || one[i + 2] !== two[i + 2]) apart++;
      return apart;
    },
    [a, b],
  );
