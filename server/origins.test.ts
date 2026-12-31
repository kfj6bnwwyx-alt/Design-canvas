import fs from 'node:fs/promises';
import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { MAX_DRAFT } from '../src/shared/drafts.ts';
import { type CanvasOptions, type CanvasServer, startCanvas } from './canvas.ts';
import { RUN_HEADER } from './claude/command.ts';

// The canvas, the proxied app and the drafts are separate origins (three ports), so the app's
// own scripts can't reach the canvas's window, storage or API.

let upstream: http.Server;
let canvas: CanvasServer;
let root: string;
let shell: string;
let app: string;
let shellPort: number;

beforeAll(async () => {
  upstream = http.createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' }).end('<html><head></head><body>app</body></html>');
  });
  const target = await new Promise<number>((resolve) =>
    upstream.listen(0, '127.0.0.1', () => resolve((upstream.address() as AddressInfo).port)),
  );
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-origins-'));
  await fs.writeFile(path.join(root, 'package.json'), '{}');
  canvas = await startCanvas({ target: `http://127.0.0.1:${target}`, port: 0, dev: false, project: root });
  shellPort = (canvas.address() as AddressInfo).port;
  shell = `http://localhost:${shellPort}`;
  app = `http://localhost:${(canvas.app.address() as AddressInfo).port}`;
});

afterAll(async () => {
  canvas.close();
  upstream.close();
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

const page = { 'sec-fetch-dest': 'document', accept: 'text/html' };

describe('who can reach it', () => {
  it('listens on this machine only', () => {
    expect((canvas.address() as AddressInfo).address).toBe('127.0.0.1');
    expect((canvas.app.address() as AddressInfo).address).toBe('127.0.0.1');
  });

  /** fetch won't set Host, so this is a raw request, as a rebound hostname would send. */
  const statusFor = (port: number, urlPath: string, host: string) =>
    new Promise<number>((resolve, reject) => {
      http
        .get({ host: '127.0.0.1', port, path: urlPath, headers: { host } }, (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        })
        .on('error', reject);
    });

  it('answers nothing to a rebound hostname, reading included', async () => {
    const appPort = (canvas.app.address() as AddressInfo).port;
    for (const p of ['claude', 'config', 'comments', 'edits', 'activity', 'context', 'project', 'events']) {
      expect(await statusFor(shellPort, `/__canvas/api/${p}`, 'evil.example')).toBe(403);
    }
    expect(await statusFor(shellPort, '/__canvas/', 'evil.example')).toBe(403);
    expect(await statusFor(appPort, '/', 'evil.example')).toBe(403);
    expect(await statusFor(shellPort, '/__canvas/api/claude', `localhost:${shellPort}`)).toBe(200);
  });

  it('says where a token is declared, to the canvas’s own page only', async () => {
    await fs.writeFile(path.join(root, 'app.css'), ':root { --clay: #c96442; }');
    const at = `${shell}/__canvas/api/tokens/declared`;
    const answer = await fetch(`${at}?name=--clay`);
    expect(await answer.json()).toEqual({ declared: [{ file: 'app.css', value: '#c96442' }] });
    for (const name of ['', 'clay', '--a%20b', '--clay%7D']) {
      expect((await fetch(`${at}?name=${name}`)).status).toBe(400);
    }
    expect((await fetch(`${at}?name=--clay`, { headers: { origin: app } })).status).toBe(403);
    await fs.rm(path.join(root, 'app.css'));
  });

  it('answers nothing to a rebound hostname on the drafts origin either', async () => {
    const draftPort = (canvas.draftsServer.address() as AddressInfo).port;
    expect(await statusFor(draftPort, '/__canvas-draft/plan', 'evil.example')).toBe(403);
    expect(await statusFor(draftPort, '/__canvas-draft/plan', `localhost:${draftPort}`)).not.toBe(403);
  });

  /** What a socket on this port is told when it asks to upgrade: empty if it's just closed. */
  const upgradeAnswer = (port: number, host: string) =>
    new Promise<string>((resolve, reject) => {
      const socket = net.connect(port, '127.0.0.1', () =>
        socket.write(
          `GET / HTTP/1.1\r\nHost: ${host}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGVzdA==\r\n\r\n`,
        ),
      );
      let heard = '';
      socket.on('data', (d) => {
        heard += d;
      });
      socket.on('close', () => resolve(heard));
      socket.on('error', reject);
    });

  it("doesn't serve a service worker, which would outlive this project on this origin", async () => {
    const res = await fetch(`${app}/sw.js`, { headers: { 'service-worker': 'script' } });
    expect(res.status).toBe(403);
    const inspector = await fetch(`${app}/__canvas/inspector.js`, { headers: { 'service-worker': 'script' } });
    expect(inspector.status).toBe(403);
  });

  it("sends the drafts' origin elsewhere for anything that isn't a draft", async () => {
    const draftPort = (canvas.draftsServer.address() as AddressInfo).port;
    const res = await fetch(`http://localhost:${draftPort}/secret`, { redirect: 'manual' });
    expect(res.status).toBeGreaterThanOrEqual(300);
    expect(res.status).toBeLessThan(400);
    expect(res.headers.get('location')).toBe(`${app}/secret`);
  });

  it("answers another site's request with no Origin on it, as an image or event stream sends", async () => {
    const res = await fetch(`${shell}/__canvas/api/events`, {
      headers: { 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'empty' },
    });
    expect(res.status).toBe(403);
  });

  it('lets someone follow a link to the canvas from another site', async () => {
    const res = await fetch(`${shell}/__canvas/`, {
      headers: { 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'document' },
    });
    expect(res.status).not.toBe(403);
  });

  it('only lets its own page run its own scripts', async () => {
    const res = await fetch(`${shell}/__canvas/`);
    expect(res.headers.get('content-security-policy')).toContain("script-src 'self'");
  });

  it("won't pass a websocket from a rebound hostname to the app", async () => {
    let upgrades = 0;
    const count = () => {
      upgrades++;
    };
    upstream.on('upgrade', count);
    await upgradeAnswer((canvas.app.address() as AddressInfo).port, 'evil.example');
    upstream.off('upgrade', count);
    expect(upgrades).toBe(0);
  });

  it("serves nothing above the shell's own folder", async () => {
    const answer = await new Promise<number>((resolve, reject) => {
      http
        .get(
          {
            host: '127.0.0.1',
            port: shellPort,
            path: '/__canvas/%2e%2e/%2e%2e/package.json',
            headers: { host: 'localhost' },
          },
          (res) => {
            res.resume();
            resolve(res.statusCode ?? 0);
          },
        )
        .on('error', reject);
    });
    expect(answer).toBe(403);
  });
});

describe('saving a draft', () => {
  it("refuses one too large, with the size it's over by no means saved", async () => {
    await fs.mkdir(path.join(root, '.canvas', 'drafts'), { recursive: true });
    const file = path.join(root, '.canvas', 'drafts', 'big.html');
    await fs.writeFile(file, '<p>small</p>');
    const res = await fetch(`${shell}/__canvas/api/drafts/big`, {
      method: 'PUT',
      headers: { origin: shell, 'content-type': 'application/json' },
      body: JSON.stringify({ html: 'x'.repeat(MAX_DRAFT + 1) }),
    });
    expect(res.status).toBe(413);
    expect(await fs.readFile(file, 'utf8')).toBe('<p>small</p>');
  });
});

describe('requests it should survive', () => {
  it('answers a badly encoded URL instead of going down with whatever was running', async () => {
    expect((await fetch(`${shell}/__canvas/%E0%A4%A`)).status).toBe(400);
    expect((await fetch(`${shell}/__canvas/api/config`)).status).toBe(200);
  });
});

describe('a site on another machine', () => {
  it("doesn't run Claude for it, whatever command is set", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-remote-'));
    const remote = await startCanvas({
      target: 'https://remote.example/',
      port: 0,
      dev: false,
      project: dir,
      claudeBin: 'claude',
    });
    const url = `http://localhost:${(remote.address() as AddressInfo).port}/__canvas/api/claude`;
    expect((await (await fetch(url)).json()).unavailable).toContain('another machine');
    remote.close();
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });
});

describe('the API', () => {
  it("answers an address it doesn't have, rather than giving a script the shell's page", async () => {
    const res = await fetch(`${shell}/__canvas/api/nothing-here`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not found' });
  });
});

describe('where an element is written', () => {
  const ask = (headers: Record<string, string>) =>
    fetch(`${shell}/__canvas/api/components/owner`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ classes: '', html: '<div>', text: '', source: 'package.json:1:1' }),
    });

  it("is told to the canvas's own page only", async () => {
    expect((await ask({})).status).toBe(403);
    expect((await ask({ origin: 'http://localhost:1' })).status).toBe(403);
    const answer = await ask({ origin: shell });
    expect(answer.status).toBe(200);
    expect(await answer.text()).not.toContain(path.basename(root));
  });
});

describe('answering for the person', () => {
  const approve = (headers: Record<string, string>) =>
    fetch(`${shell}/__canvas/api/claude/approve`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ id: 'a1', allow: true }),
    });

  it("won't take a yes from anything but the canvas's page", async () => {
    expect((await approve({})).status).toBe(403);
    expect((await approve({ origin: 'http://localhost:1' })).status).toBe(403);
    expect((await approve({ origin: shell })).status).toBe(200);
  });
});

describe('an edit written in the source by the canvas itself', () => {
  const CARD = '<div className="card p-4">Hi</div>';
  const edit = {
    id: 'e1',
    framework: 'react',
    css: 'tailwind',
    status: 'pending',
    element: {
      source: null,
      page: '/',
      selector: '.card',
      classes: 'card p-4',
      text: 'Hi',
      html: '<div class="card p-4">',
    },
    changes: [{ prop: 'padding-top', from: 'p-4', to: 'p-6' }],
  };
  let direct: CanvasServer | undefined;
  let dir: string;
  /** The project's folder is to be the person's home too. */
  let homeToo = false;

  const startDirect = async (more: Partial<CanvasOptions> = {}) => {
    dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-direct-')));
    await fs.writeFile(path.join(dir, 'package.json'), '{}');
    await fs.writeFile(path.join(dir, 'Card.tsx'), CARD);
    if (homeToo) vi.stubEnv('HOME', dir);
    const { port } = upstream.address() as AddressInfo;
    direct = await startCanvas({ target: `http://127.0.0.1:${port}`, port: 0, dev: false, project: dir, ...more });
    return `http://localhost:${(direct.address() as AddressInfo).port}`;
  };
  const post = (at: string, name: string, headers: Record<string, string>, body: unknown) =>
    fetch(`${at}/__canvas/api/edits/${name}`, { method: 'POST', headers, body: JSON.stringify(body) });
  const ask = (at: string, headers: Record<string, string>, body: unknown = { edit }) =>
    post(at, 'direct/find', headers, body);
  const card = () => fs.readFile(path.join(dir, 'Card.tsx'), 'utf8');
  /** A session of Claude's, by itself or as the run with this token. */
  const session = async (at: string, headers: Record<string, string> = {}) => {
    const client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${at}/__canvas/mcp`), { requestInit: { headers } }),
    );
    return client;
  };

  afterEach(async () => {
    vi.unstubAllEnvs();
    homeToo = false;
    direct?.close();
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it("answers only the canvas's own page, and changes nothing", async () => {
    const own = await startDirect();
    const itsApp = `http://localhost:${(direct!.app.address() as AddressInfo).port}`;
    const itsDrafts = `http://localhost:${(direct!.draftsServer.address() as AddressInfo).port}`;
    for (const headers of [{}, { origin: itsApp }, { origin: itsDrafts }, { origin: 'null' }] as Record<
      string,
      string
    >[])
      expect((await ask(own, headers)).status).toBe(403);
    const found = await ask(own, { origin: own });
    expect(found.status).toBe(200);
    expect(await found.json()).toEqual({ found: { file: 'Card.tsx', line: 1, swaps: [{ from: 'p-4', to: 'p-6' }] } });
    expect(await fs.readFile(path.join(dir, 'Card.tsx'), 'utf8')).toBe(CARD);
    expect((await (await fetch(`${own}/__canvas/api/config`)).json()).direct).toBe(true);
  });

  it('says why an edit is not one to write, and refuses what is no edit', async () => {
    const own = await startDirect();
    const answer = async (e: unknown) => (await ask(own, { origin: own }, { edit: e })).json();
    const other = { ...edit, element: { ...edit.element, classes: 'p-4 other' } };
    expect(await answer(other)).toMatchObject({ refused: { reason: 'none', count: 0 } });
    const broader = { ...edit, changes: [{ prop: 'padding-top', from: 'p-4', to: 'pt-6' }] };
    expect(await answer(broader)).toMatchObject({ refused: { reason: 'utility', count: 0 } });
    expect((await ask(own, { origin: own }, { edit: { id: 'e1' } })).status).toBe(400);
  });

  it('writes and puts back for its own page alone', async () => {
    const own = await startDirect();
    const others: Record<string, string>[] = [
      {},
      { origin: `http://localhost:${(direct!.app.address() as AddressInfo).port}` },
      { origin: `http://localhost:${(direct!.draftsServer.address() as AddressInfo).port}` },
      { origin: 'null' },
      { origin: own.replace('localhost', 'elsewhere.example') },
      { [RUN_HEADER]: 'a-run' },
      { 'mcp-session-id': 'a-session' },
    ];
    for (const headers of others) expect((await post(own, 'direct', headers, { edit })).status).toBe(403);
    expect(await card()).toBe(CARD);

    const wrote = await post(own, 'direct', { origin: own }, { edit });
    expect(await wrote.json()).toEqual({ written: { file: 'Card.tsx', line: 1, swaps: [{ from: 'p-4', to: 'p-6' }] } });
    expect(await card()).toBe(CARD.replace('p-4', 'p-6'));
    for (const headers of others) expect((await post(own, 'direct/put-back', headers, { id: 'e1' })).status).toBe(403);
    expect(await card()).toBe(CARD.replace('p-4', 'p-6'));

    const back = await post(own, 'direct/put-back', { origin: own }, { id: 'e1' });
    expect(await back.json()).toEqual({ putBack: { file: 'Card.tsx', line: 1, swaps: [{ from: 'p-6', to: 'p-4' }] } });
    expect(await card()).toBe(CARD);
    expect((await post(own, 'direct/put-back', { origin: own }, { id: 'e1' })).status).toBe(409);
  });

  it('takes no file, place or text from a request', async () => {
    const own = await startDirect();
    const before = await fs.readdir(dir);
    const extra = { file: '../x.ts', offset: 0, hash: 'x', text: 'theirs', swaps: [{ offset: 0, from: '<', to: 'x' }] };
    const evil = (to: string) => ({ ...edit, changes: [{ prop: 'padding-top', from: 'p-4', to }] });
    for (const to of ['p-6" onClick={x}', 'p-[url(x)]"', 'p-6 fixed', 'p-6}', '<b>', 'fixed'])
      expect((await post(own, 'direct', { origin: own }, { edit: evil(to), ...extra })).status).not.toBe(200);
    expect((await post(own, 'direct', { origin: own }, extra)).status).toBe(400);
    expect((await post(own, 'direct/put-back', { origin: own }, { ...extra, id: ['e1'] })).status).toBe(400);
    expect((await post(own, 'direct/put-back', { origin: own }, { ...extra, id: 'e1' })).status).toBe(409);
    expect(await card()).toBe(CARD);
    expect(await fs.readdir(dir)).toEqual(before);
  });

  it('writes nothing for a place alone, however it is given', async () => {
    const own = await startDirect();
    const away = { ...edit.element, classes: 'other p-4', html: '<div class="other p-4">', source: 'Card.tsx:1:1' };
    const lying = { ...edit, element: away };
    const refused = { refused: { reason: 'none', count: 0 } };
    expect(await (await ask(own, { origin: own }, { edit: lying })).json()).toMatchObject(refused);
    const extra = { source: 'Card.tsx:1:1', file: 'Card.tsx', line: 1 };
    expect(await (await post(own, 'direct', { origin: own }, { edit: lying, ...extra })).json()).toMatchObject(refused);
    for (const source of [
      '../Card.tsx:1:1',
      `${dir}/Card.tsx:1:1`,
      'file:///Card.tsx:1:1',
      'Card.tsx',
      { file: 'x' },
    ]) {
      const e = { ...edit, element: { ...edit.element, source } };
      expect((await post(own, 'direct', { origin: own }, { edit: e })).status).toBe(400);
    }
    const app = `http://localhost:${(direct!.app.address() as AddressInfo).port}`;
    const placed = { ...edit, element: { ...edit.element, source: 'Card.tsx:1:1' } };
    expect((await post(own, 'direct', { origin: app }, { edit: placed })).status).toBe(403);
    expect(await card()).toBe(CARD);
  });

  it('never hands Claude what it wrote, nor gives it a way to write', async () => {
    const own = await startDirect({ claudeBin: path.resolve('fixtures/fake-claude.mjs') });
    await post(own, 'direct', { origin: own }, { edit });
    const client = await session(own);
    const waiting = await client.callTool({ name: 'get_pending_edits', arguments: {} });
    expect(JSON.stringify(waiting.content)).not.toContain('e1');
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).filter((name) => /direct|swap|source|put_back/.test(name))).toEqual([]);
    await client.close();
    const { turns } = await (await fetch(`${own}/__canvas/api/claude`)).json();
    expect(turns).toEqual([]);
  });

  it('writes nothing while a run works from the board, nor puts back', async () => {
    const own = await startDirect({ claudeBin: path.resolve('fixtures/fake-claude.mjs') });
    await post(own, 'direct', { origin: own }, { edit });
    // The stand-in for Claude waits for good on an edit with this text.
    const held = { ...edit, id: 'e2', element: { ...edit.element, text: 'hold the run' } };
    const sent = await fetch(`${own}/__canvas/api/edits`, { method: 'POST', body: JSON.stringify({ edits: [held] }) });
    expect(sent.status).toBe(200);
    const refused = { refused: { reason: 'working', count: 0 } };
    const other = { ...edit, id: 'e3', changes: [{ prop: 'padding-top', from: 'p-6', to: 'p-8' }] };
    expect(await (await post(own, 'direct', { origin: own }, { edit: other })).json()).toMatchObject(refused);
    expect(await (await post(own, 'direct/put-back', { origin: own }, { id: 'e1' })).json()).toMatchObject(refused);
    expect(await card()).toBe(CARD.replace('p-4', 'p-6'));
    await fetch(`${own}/__canvas/api/claude/stop`, { method: 'POST', body: '{}' });
  });

  it.each<[string, () => Partial<CanvasOptions>]>([
    ['it is allowed', () => ({ direct: false })],
    ['the target is on this machine', () => ({ target: `http://0.0.0.0:${(upstream.address() as AddressInfo).port}` })],
    ['the site is not under review', () => ({ review: {} })],
    ['there is an app', () => ({ noApp: true, target: 'http://drafts.localhost/' })],
    ['the project is not the home folder', () => ({})],
  ])('has none of its routes unless %s, and tells the board so', async (name, more) => {
    homeToo = name.includes('home folder');
    const own = await startDirect(more());
    expect((await (await fetch(`${own}/__canvas/api/config`)).json()).direct).toBe(false);
    expect((await ask(own, { origin: own })).status).toBe(404);
    expect((await post(own, 'direct', { origin: own }, { edit })).status).toBe(404);
    expect((await post(own, 'direct/put-back', { origin: own }, { id: 'e1' })).status).toBe(404);
    expect(await card()).toBe(CARD);
  });
});

describe('separate origins for the canvas and the app', () => {
  it('serves the app, with the inspector tag naming the canvas port, on the app port only', async () => {
    const html = await (await fetch(`${app}/`, { headers: page })).text();
    expect(html).toContain(`data-shell-port="${shellPort}"`);
    expect((await fetch(`${app}/__canvas/inspector.js`)).status).toBe(200);
    // And the script that runs before the page's own, first in its head.
    expect(html).toContain(
      '<script src="/__canvas/early.js" data-canvas-early></script><script src="/__canvas/inspector.js"',
    );
    expect((await fetch(`${app}/__canvas/early.js`)).status).toBe(200);
    // The canvas's port sends anything that isn't the canvas back to it.
    const res = await fetch(`${shell}/orders`, { redirect: 'manual' });
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/__canvas/');
  });

  it("serves none of the canvas on the app's origin", async () => {
    for (const p of ['/__canvas/', '/__canvas/api/config', '/__canvas/api/comments', '/__canvas/mcp']) {
      expect((await fetch(app + p)).status).toBe(404);
    }
  });

  it('tells the shell where the app is, and refuses changes coming from the app', async () => {
    const config = await (await fetch(`${shell}/__canvas/api/config`)).json();
    expect(`http://localhost:${config.appPort}`).toBe(app);
    const fromApp = await fetch(`${shell}/__canvas/api/comments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: app },
      body: JSON.stringify({ anchor: { kind: 'canvas', x: 0, y: 0 }, body: 'Planted' }),
    });
    expect(fromApp.status).toBe(403);
    expect((await (await fetch(`${shell}/__canvas/api/comments`)).json()).threads).toEqual([]);
  });

  it("won't let the canvas be framed", async () => {
    const res = await fetch(`${shell}/__canvas/api/config`);
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(res.headers.get('x-frame-options')).toBe('DENY');
  });
});
