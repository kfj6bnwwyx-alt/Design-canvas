import fs from 'node:fs/promises';
import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_DRAFT } from '../src/shared/drafts.ts';
import { NEEDS_PAGE_KEY, PAGE_KEY, PASS_HASH } from '../src/shared/pageKey.ts';
import { type CanvasOptions, type CanvasServer, startCanvas } from './canvas.ts';
import { RUN_HEADER } from './claude/command.ts';
import { fetchAsPage, pageHeaders } from './fetchAsPage.ts';
import { KEYLESS, KEYLESS_READS, routeName } from './routes/keyless.ts';
import { type RouteOptions, routeList } from './routes.ts';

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
    expect(await statusFor(shellPort, '/__canvas/api/config', `localhost:${shellPort}`)).toBe(200);
  });

  it('says where a token is declared, to the canvas’s own page only', async () => {
    await fs.writeFile(path.join(root, 'app.css'), ':root { --clay: #c96442; }');
    const at = `${shell}/__canvas/api/tokens/declared`;
    const answer = await fetchAsPage(`${at}?name=--clay`);
    expect(await answer.json()).toEqual({ declared: [{ file: 'app.css', value: '#c96442' }] });
    for (const name of ['', 'clay', '--a%20b', '--clay%7D']) {
      expect((await fetchAsPage(`${at}?name=${name}`)).status).toBe(400);
    }
    expect((await fetchAsPage(`${at}?name=--clay`, { headers: { origin: app } })).status).toBe(403);
    expect((await fetch(`${at}?name=--clay`)).status).toBe(403);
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
    expect((await (await fetchAsPage(url)).json()).unavailable).toContain('another machine');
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
    expect((await ask({ origin: shell })).status).toBe(403);
    const answer = await ask(await pageHeaders(shell));
    expect(answer.status).toBe(200);
    expect(await answer.text()).not.toContain(path.basename(root));
  });
});

describe('answering for the person', () => {
  const approve = (headers: Record<string, string>) =>
    fetchAs(shell, 'claude/approve', headers, { id: 'a1', allow: true });

  it("won't take a yes from anything but the canvas's page", async () => {
    expect((await approve({})).status).toBe(403);
    expect((await approve({ origin: 'http://localhost:1' })).status).toBe(403);
    expect((await approve({ origin: shell })).status).toBe(200);
  });
});

/** As the canvas's own page, with the key it was given, where `headers` say so; as they are for anything else. */
const fetchAs = (at: string, name: string, headers: Record<string, string>, body: unknown) => {
  const init = { method: 'POST', headers, body: JSON.stringify(body) };
  return (headers.origin === at ? fetchAsPage : fetch)(`${at}/__canvas/api/${name}`, init);
};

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
    fetchAs(at, `edits/${name}`, headers, body);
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
    expect((await (await fetchAsPage(`${own}/__canvas/api/config`)).json()).direct).toBe(true);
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
    const { turns } = await (await fetchAsPage(`${own}/__canvas/api/claude`)).json();
    expect(turns).toEqual([]);
  });

  it('writes nothing while a run works from the board, nor puts back', async () => {
    const own = await startDirect({ claudeBin: path.resolve('fixtures/fake-claude.mjs') });
    await post(own, 'direct', { origin: own }, { edit });
    // The stand-in for Claude waits for good on an edit with this text.
    const held = { ...edit, id: 'e2', element: { ...edit.element, text: 'hold the run' } };
    const sent = await fetchAs(own, 'edits', { origin: own }, { edits: [held] });
    expect(sent.status).toBe(200);
    const refused = { refused: { reason: 'working', count: 0 } };
    const other = { ...edit, id: 'e3', changes: [{ prop: 'padding-top', from: 'p-6', to: 'p-8' }] };
    expect(await (await post(own, 'direct', { origin: own }, { edit: other })).json()).toMatchObject(refused);
    expect(await (await post(own, 'direct/put-back', { origin: own }, { id: 'e1' })).json()).toMatchObject(refused);
    expect(await card()).toBe(CARD.replace('p-4', 'p-6'));
    await fetchAs(own, 'claude/stop', { origin: own }, {});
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
    expect((await (await fetchAsPage(`${own}/__canvas/api/config`)).json()).direct).toBe(false);
    expect((await ask(own, { origin: own })).status).toBe(404);
    expect((await post(own, 'direct', { origin: own }, { edit })).status).toBe(404);
    expect((await post(own, 'direct/put-back', { origin: own }, { id: 'e1' })).status).toBe(404);
    expect(await card()).toBe(CARD);
  });
});

describe('acting on the canvas', () => {
  const thread = { anchor: { kind: 'canvas', x: 0, y: 0 }, body: 'Planted' };
  const edit = {
    id: 'e1',
    framework: 'react',
    css: 'none',
    status: 'pending',
    element: { source: null, page: '/', selector: '.a', classes: 'a', text: 'wait forever', html: '<a>' },
    changes: [{ prop: 'gap', from: '8px', to: '12px' }],
  };
  const board = { version: 2, frames: [], notes: [], connectors: [] };
  type Acting = [method: string, path: string, body?: unknown];
  const post = (name: string, body: unknown = {}): Acting => ['POST', name, body];

  /**
   * Every route on the canvas's port, with the requests that act on it: none for one that only reads. A new route goes
   * here, or the first test fails: a browser says nothing of where a page's own `GET` came from, so nothing a `GET` does
   * may change or start anything, though it needs the page's key.
   */
  const ROUTES: Record<string, Acting[]> = {
    'any config': [],
    'any events': [],
    'any app': [],
    'POST page-key': [post('page-key')],
    'POST app/start': [post('app/start')],
    'GET claude': [],
    'POST claude/ask': [post('claude/ask', { prompt: 'wait forever', mode: 'change' })],
    'POST claude/approve': [post('claude/approve', { id: 'a1', allow: true })],
    'POST claude/refuse': [post('claude/refuse', { id: 'a1' })],
    'POST claude/answer': [post('claude/answer', { id: 'a1', answers: [] })],
    'POST claude/agent': [post('claude/agent', { id: 'claude' })],
    'POST claude/stop': [post('claude/stop')],
    'POST claude/queue/edit': [post('claude/queue/edit', { id: 'x', prompt: 'y' })],
    'POST claude/queue/remove': [post('claude/queue/remove', { id: 'x' })],
    'POST claude/clear': [post('claude/clear')],
    'POST proposal-outcome': [post('proposal-outcome', { requestId: 'o1' })],
    'POST commands/claim': [post('commands/claim', { id: 'o1', tab: 't1' })],
    'POST names': [post('names', { names: [] })],
    'POST board': [post('board', { notes: [], lines: [] })],
    'any agent': [],
    'any board/saved': [post('board/saved', board), ['DELETE', 'board/saved']],
    'POST board/merge-sides': [post('board/merge-sides')],
    'any fits': [
      ['PUT', 'fits', { fits: {} }],
      ['DELETE', 'fits'],
    ],
    'POST drafts': [post('drafts')],
    'any drafts/*': [['PUT', 'drafts/kept', { html: '<p>theirs</p>' }]],
    'GET docs': [],
    'POST docs': [post('docs', { title: 'Planted' })],
    'POST doc-cards/claim': [post('doc-cards/claim', { ids: ['x'] })],
    'POST docs/*/rename': [post('docs/kept/rename', { title: 'Theirs' })],
    'any docs/*': [['PUT', 'docs/kept', { text: 'theirs' }]],
    'GET project-image': [],
    'any activity': [],
    'any context': [],
    'GET tokens/declared': [],
    'any project': [],
    'any pages': [],
    'any stories': [],
    'any routes': [],
    'POST routes/setting': [post('routes/setting', { route: '/orders/:id', as: 'apart' })],
    'GET comments': [],
    'POST comments': [post('comments', thread)],
    'POST comments/reply': [post('comments/reply', { id: 't1', body: 'x' })],
    'POST comments/resolve': [post('comments/resolve', { id: 't1' })],
    'POST comments/move': [post('comments/move', { id: 't1', anchor: thread.anchor })],
    'POST comments/delete': [post('comments/delete', { id: 't1' })],
    'POST comments/describe': [post('comments/describe', { id: 't1', element: thread.anchor })],
    'POST comments/ask': [post('comments/ask', { id: 't1' })],
    'any edits/tracked': [
      ['PUT', 'edits/tracked', { edits: [{ edit }] }],
      ['DELETE', 'edits/tracked'],
    ],
    'GET edits': [],
    'POST edits': [post('edits', { edits: [edit] })],
    'POST edits/status': [post('edits/status', { id: 'e1', status: 'applied' })],
    'POST edits/withdraw': [post('edits/withdraw')],
    'POST edits/direct/find': [post('edits/direct/find', { edit })],
    'POST edits/direct': [post('edits/direct', { edit })],
    'POST edits/direct/put-back': [post('edits/direct/put-back', { id: 'e1' })],
    'POST components/owner': [post('components/owner')],
    'POST components/list': [post('components/list')],
    'POST components/names': [post('components/names')],
    'POST components/made': [post('components/made')],
    'POST components/sheet-way': [post('components/sheet-way')],
    'POST components/sheet': [post('components/sheet', { id: null })],
    'POST components/one': [post('components/one', { id: 'x' })],
    'POST components/slots': [post('components/slots', { id: 'x' })],
    'GET snapshots': [],
    'PUT snapshots': [['PUT', 'snapshots', {}]],
    'any mcp': [],
  };

  /** Who but the canvas's own page may act, and why: each has a proof of its own, which it checks itself. */
  const OTHERS: Record<string, RegExp> = { 'any mcp': /MCP client/ };

  /** What acts for the person or answers with what is theirs, and so needs the key their page was given besides its Origin (server/pageKeys.ts). */
  const KEYED = [
    'POST app/start',
    'POST claude/ask',
    'POST claude/approve',
    'POST claude/answer',
    'POST claude/agent',
    'POST claude/queue/edit',
    'POST claude/queue/remove',
    'POST claude/clear',
    'POST proposal-outcome',
    'POST commands/claim',
    'POST comments',
    'POST comments/reply',
    'POST comments/ask',
    'POST comments/resolve',
    'POST comments/move',
    'POST comments/delete',
    'POST comments/describe',
    'POST edits/withdraw',
    'POST edits',
    'POST edits/direct',
    'POST edits/direct/put-back',
    // These answer with what is there: the board's hidden notes, a document, the edits, where the source is.
    'any board/saved',
    'POST routes/setting',
    'POST docs',
    'POST docs/*/rename',
    'any docs/*',
    'POST edits/status',
    'POST edits/direct/find',
    'POST components/owner',
    'POST components/list',
    'POST components/names',
    'POST components/made',
    'POST components/sheet-way',
    'POST components/sheet',
    'POST components/one',
    'POST components/slots',
  ];

  const listed = routeList({ claude: {}, runs: {}, direct: true, components: {} } as unknown as RouteOptions);
  const nameOf = routeName;

  let dir: string;
  let acting: CanvasServer;
  let own: string;
  /** What the canvas's own page sends. */
  let page: Record<string, string>;
  /** What anything but the canvas's own page can say of where it comes from. */
  let strangers: [string, Record<string, string>][];

  beforeAll(async () => {
    dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-acting-')));
    const dev = "node -e \"require('fs').writeFileSync('started.txt', '')\"";
    await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ scripts: { dev } }));
    await fs.mkdir(path.join(dir, '.canvas', 'drafts'), { recursive: true });
    await fs.mkdir(path.join(dir, '.canvas', 'docs'));
    await fs.writeFile(path.join(dir, '.canvas', 'drafts', 'kept.html'), '<p>mine</p>');
    await fs.writeFile(path.join(dir, '.canvas', 'docs', 'kept.md'), 'mine');
    acting = await startCanvas({
      target: 'http://127.0.0.1:1',
      port: 0,
      dev: false,
      project: dir,
      claudeBin: path.resolve('fixtures/fake-claude.mjs'),
    });
    const at = (s: http.Server) => `http://localhost:${(s.address() as AddressInfo).port}`;
    own = at(acting);
    page = await pageHeaders(own);
    strangers = [
      ['no Origin', {}],
      ['another site', { origin: 'https://evil.example' }],
      ['an opaque origin', { origin: 'null' }],
      ['the app', { origin: at(acting.app) }],
      ['the drafts', { origin: at(acting.draftsServer) }],
      ['another address of this machine', { origin: own.replace('localhost', '127.0.0.1') }],
      ['its own page, as another site has it', { origin: own, 'sec-fetch-site': 'cross-site' }],
      ['a run', { [RUN_HEADER]: 'a-run' }],
      ['a session', { 'mcp-session-id': 'a-session' }],
    ];
  });

  afterAll(async () => {
    acting.close();
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  const send = ([method, name, body]: Acting, headers: Record<string, string>) =>
    fetch(`${own}/__canvas/api/${name}`, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  const read = async (name: string) => (await fetchAsPage(`${own}/__canvas/api/${name}`)).json();
  /** Everything an acting request could have changed: the project's files, and what the canvas holds in memory. */
  const everything = async () => {
    const files = await fs.readdir(dir, { recursive: true, withFileTypes: true });
    const texts = files
      .filter((f) => f.isFile())
      .map(async (f) => [f.name, await fs.readFile(path.join(f.parentPath, f.name), 'utf8')]);
    const held = ['claude', 'app', 'agent', 'edits', 'comments', 'docs', 'board/saved', 'fits', 'routes', 'snapshots'];
    return { files: (await Promise.all(texts)).sort(), held: await Promise.all(held.map(read)) };
  };

  it('has each of its routes listed here, so that a new one is looked at', () => {
    expect(listed.map(nameOf).sort()).toEqual(Object.keys(ROUTES).sort());
  });

  it("is the canvas's own page's alone, but for those that say why and are listed here", () => {
    const others = listed.filter((r) => r.othersMayAct !== undefined);
    expect(others.map(nameOf)).toEqual(Object.keys(OTHERS));
    for (const r of others) expect(r.othersMayAct).toMatch(OTHERS[nameOf(r)]);
  });

  it('is refused to anything else on every route, by any method, and does nothing', async () => {
    const before = await everything();
    const paths = listed.filter((r) => !OTHERS[nameOf(r)]).map((r) => r.path.replace('*', 'kept'));
    for (const [who, headers] of strangers) {
      for (const request of Object.values(ROUTES).flat())
        expect((await send(request, headers)).status, `${who}: ${request[0]} ${request[1]}`).toBe(403);
      for (const at of paths)
        await Promise.all(
          ['POST', 'PUT', 'PATCH', 'DELETE'].map(async (method) =>
            expect((await fetch(own + at, { method, headers })).status, `${who}: ${method} ${at}`).toBe(403),
          ),
        );
    }
    expect(await everything()).toEqual(before);
  });

  it('needs the page’s key too on every route that acts for the person, and says of any other why not', () => {
    const acts = listed.map(nameOf).filter((name) => ROUTES[name].length && !OTHERS[name]);
    // One that is in neither list fails here, and is refused without a key until somebody has decided.
    expect(acts.filter((name) => !Object.hasOwn(KEYLESS, name)).sort()).toEqual([...KEYED].sort());
    expect(Object.keys(KEYLESS).filter((name) => !acts.includes(name))).toEqual([]);
    for (const why of Object.values(KEYLESS)) expect(why.length).toBeGreaterThan(20);
  });

  it('is refused to a program that only writes the canvas’s Origin, whatever it says its key is', async () => {
    const before = await everything();
    const { [PAGE_KEY]: key } = page;
    const guesses = [
      '',
      'null',
      'undefined',
      'true',
      '*',
      key.slice(1),
      key.toUpperCase(),
      `${key} `.repeat(2),
      `${key},${key}`,
    ];
    const forged: Record<string, string>[] = [
      { origin: own },
      { origin: own, 'sec-fetch-site': 'same-origin', referer: `${own}/__canvas/` },
      { origin: own, cookie: `${PAGE_KEY}=${key}`, authorization: `Bearer ${key}` },
      { origin: own, [RUN_HEADER]: 'a-run' },
      ...guesses.map((guess) => ({ origin: own, [PAGE_KEY]: guess })),
      // The key alone is no more than the Origin alone.
      { [PAGE_KEY]: key },
    ];
    for (const headers of forged)
      for (const name of KEYED)
        for (const request of ROUTES[name])
          expect((await send(request, headers)).status, `${name} ${JSON.stringify(headers)}`).toBe(403);
    expect(await everything()).toEqual(before);
  });

  it('is refused under a rebound hostname, whose page and address agree', async () => {
    const { port } = acting.address() as AddressInfo;
    const host = `evil.example:${port}`;
    const status = await new Promise((resolve, reject) => {
      const headers = { host, origin: `http://${host}`, 'content-type': 'application/json' };
      const path = '/__canvas/api/claude/ask';
      http
        .request({ host: '127.0.0.1', port, path, method: 'POST', headers }, (res) => {
          res.resume();
          resolve(res.statusCode);
        })
        .on('error', reject)
        .end(JSON.stringify({ prompt: 'hello', mode: 'change' }));
    });
    expect(status).toBe(403);
    expect((await read('claude')).turns).toEqual([]);
  });

  it("starts, stops and clears a run for the canvas's own page, and for nothing else", async () => {
    const turns = async () => (await read('claude')).turns.map((t: { status: string }) => t.status);
    expect((await send(ROUTES['POST claude/ask'][0], page)).status).toBe(200);
    await expect.poll(turns).toEqual(['running']);
    expect((await send(post('claude/stop'), {})).status).toBe(403);
    expect((await send(post('claude/clear'), {})).status).toBe(403);
    expect(await turns()).toEqual(['running']);
    expect((await send(post('claude/stop'), page)).status).toBe(200);
    await expect.poll(turns).toEqual(['stopped']);
    expect((await send(post('claude/clear'), page)).status).toBe(200);
    expect(await turns()).toEqual([]);
  });

  it("takes edits, asks and the app's start from the canvas's own page", async () => {
    expect((await send(post('app/start'), page)).status).toBe(200);
    await expect.poll(() => fs.readdir(dir)).toContain('started.txt');
    expect((await send(post('edits', { edits: [edit] }), page)).status).toBe(200);
    expect((await read('edits')).map((e: { id: string }) => e.id)).toEqual(['e1']);
    const { thread: made } = await (await send(post('comments', thread), page)).json();
    expect((await send(post('comments/ask', { id: made.id }), page)).status).toBe(200);
    await send(post('claude/stop'), page);
  });

  it("lets the canvas's own page reach every acting route", async () => {
    // Asking for a key is refused while a run goes, the last test's included until its process has.
    await expect.poll(async () => (await send(post('page-key'), page)).status).toBe(200);
    for (const request of Object.values(ROUTES).flat())
      expect((await send(request, page)).status, `${request[0]} ${request[1]}`).not.toBe(403);
    await send(post('claude/stop'), page);
  });

  /** What a `GET` of each route reads; the events, which never end, are held by their status alone. */
  const readable = () => listed.filter((r) => r.method === undefined || r.method === 'GET');
  const readAs = async (route: string, headers: Record<string, string> = {}) => {
    const stop = new AbortController();
    const res = await fetch(own + route.replace('*', 'kept'), { headers, signal: stop.signal });
    const said = { status: res.status, needsKey: res.headers.has(NEEDS_PAGE_KEY) };
    stop.abort();
    return said;
  };

  it('answers no read to a program with no page’s key, but for the few that say why', async () => {
    const reads = readable().filter((r) => !OTHERS[nameOf(r)]);
    expect(Object.keys(KEYLESS_READS).sort()).toEqual(['GET project-image', 'any config']);
    for (const why of Object.values(KEYLESS_READS)) expect(why.length).toBeGreaterThan(20);
    const { [PAGE_KEY]: key } = page;
    // A browser sends no Origin with a page's own read, so a stranger with none and one that writes it are alike.
    const without = [{}, { origin: own }, { origin: own, cookie: `${PAGE_KEY}=${key}` }, { [RUN_HEADER]: 'a-run' }];
    for (const r of reads.filter((r) => !Object.hasOwn(KEYLESS_READS, nameOf(r)))) {
      for (const headers of without)
        expect(await readAs(r.path, headers as Record<string, string>), nameOf(r)).toEqual({
          status: 403,
          needsKey: true,
        });
      expect((await readAs(r.path, { [PAGE_KEY]: key })).status, nameOf(r)).not.toBe(403);
    }
    // An old key is never shown less instead: the page is told, and asks for another.
    for (const r of reads)
      for (const old of ['', key.slice(1)])
        expect(await readAs(r.path, { [PAGE_KEY]: old }), nameOf(r)).toEqual({ status: 403, needsKey: true });
  });

  it('is asked nothing by an address with the key in it, which a log would keep', async () => {
    const { [PAGE_KEY]: key } = page;
    for (const name of ['page-key', 'key', PAGE_KEY])
      expect((await readAs(`/__canvas/api/claude?${name}=${key}`)).status).toBe(403);
  });

  it('tells a program with no key which canvas this is, and nothing more, as another canvas asks', async () => {
    const said = await (await fetch(`${own}/__canvas/api/config`)).json();
    const whole = await read('config');
    expect(said).toEqual({ project: whole.project, appPort: whole.appPort, safe: whole.safe });
    expect(Object.keys(whole).length).toBeGreaterThan(10);
  });

  it('answers what acts with no key with nothing of what was there', async () => {
    const PLANTED = 'Planted-by-the-person';
    await send(post('comments', { ...thread, body: PLANTED }), page);
    await send(['PUT', 'docs/kept', { text: PLANTED }], page);
    await send(['PUT', 'drafts/kept', { html: PLANTED }], page);
    await send(['PUT', 'edits/tracked', { edits: [{ edit: { ...edit, note: PLANTED } }] }], page);
    const note = { id: 'n1', x: 0, y: 0, text: PLANTED, hidden: true };
    await send(post('board/saved', { ...board, notes: [note], force: true }), page);
    await send(post('claude/ask', { prompt: `wait forever ${PLANTED}`, mode: 'change' }), page);
    for (const name of Object.keys(KEYLESS))
      for (const request of ROUTES[name]) {
        const res = await send(request, { origin: own });
        expect(await res.text(), name).not.toContain(PLANTED);
      }
    await send(post('claude/stop'), page);
  });
});

describe('a run that reaches the canvas’s port', () => {
  let dir: string;
  let running: CanvasServer;
  let own: string;
  let page: Record<string, string>;
  const links: string[] = [];

  const call = (name: string, body: unknown, headers: Record<string, string>) =>
    fetch(`${own}/__canvas/api/${name}`, { method: 'POST', headers, body: JSON.stringify(body) });
  const claude = async () => (await fetch(`${own}/__canvas/api/claude`, { headers: page })).json();

  beforeEach(async () => {
    links.length = 0;
    dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-key-')));
    await fs.writeFile(path.join(dir, 'package.json'), '{}');
    running = await startCanvas({
      target: 'http://127.0.0.1:1',
      port: 0,
      dev: false,
      project: dir,
      claudeBin: path.resolve('fixtures/fake-claude.mjs'),
      onPageRefused: (link) => links.push(link),
    });
    own = `http://localhost:${(running.address() as AddressInfo).port}`;
    page = { origin: own };
    const { key } = await (await call('page-key', {}, page)).json();
    page[PAGE_KEY] = key;
    expect((await call('claude/ask', { prompt: 'run commands', mode: 'change' }, page)).status).toBe(200);
    // A process of its own, which has to start and find the canvas first.
    await expect.poll(async () => (await claude()).approvals.length, { timeout: 8_000 }).toBe(1);
  });

  afterEach(async () => {
    running.close();
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it('cannot say yes to itself, by any name this machine has, nor be given what it would take', async () => {
    const [{ id }] = (await claude()).approvals;
    const { port } = running.address() as AddressInfo;
    for (const host of ['localhost', '127.0.0.1', '127.1', 'any.localhost']) {
      const at = `http://${host}:${port}`;
      // Every Origin it could think of, that one's own included.
      for (const origin of [new URL(at).origin, own]) {
        const ask = (name: string, body: unknown, more = {}) =>
          fetch(`${at}/__canvas/api/${name}`, {
            method: 'POST',
            headers: { origin, ...more },
            body: JSON.stringify(body),
          })
            .then((res) => res.status)
            // A name this machine's resolver doesn't have.
            .catch(() => 403);
        expect(await ask('claude/approve', { id, allow: true, forRun: true })).toBe(403);
        expect(await ask('claude/answer', { id, answers: [] })).toBe(403);
        for (const guess of [undefined, '', id, 'x'.repeat(43), { $ne: '' }, ['x']])
          expect(await ask('page-key', { pass: guess, key: guess })).toBe(403);
      }
    }
    expect((await claude()).approvals.map((a: { id: string }) => a.id)).toEqual([id]);
    expect((await call('claude/approve', { id, allow: false }, page)).status).toBe(200);
  });

  it('finds the key nowhere it can look: no answer, event, file or MCP reply has it', async () => {
    const { [PAGE_KEY]: key } = page;
    const events = await fetch(`${own}/__canvas/api/events`, { headers: page });
    const reader = events.body?.getReader();
    const first = new TextDecoder().decode((await reader?.read())?.value);
    await reader?.cancel();
    const names = [
      'config',
      'claude',
      'app',
      'activity',
      'context',
      'project',
      'edits',
      'comments',
      'agent',
      'page-key',
    ];
    const answers = await Promise.all(
      names.map(async (name) => (await fetch(`${own}/__canvas/api/${name}`, { headers: page })).text()),
    );
    const shellPage = await (await fetch(`${own}/__canvas/`)).text();
    const client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${own}/__canvas/mcp`)));
    const { resources } = await client.listResources();
    const read = await Promise.all(resources.map(({ uri }) => client.readResource({ uri })));
    await client.close();
    const files = (await fs.readdir(dir, { recursive: true, withFileTypes: true })).filter((f) => f.isFile());
    const texts = await Promise.all(files.map((f) => fs.readFile(path.join(f.parentPath, f.name), 'utf8')));
    expect(files.length).toBeGreaterThan(1);
    for (const text of [first, ...answers, shellPage, JSON.stringify(read), ...texts]) expect(text).not.toContain(key);
  });

  it('may be stopped and told no by any page of the canvas, with no key, and by nothing else', async () => {
    const [{ id }] = (await claude()).approvals;
    const app = `http://localhost:${(running.app.address() as AddressInfo).port}`;
    for (const headers of [{}, { origin: app }, { origin: 'null' }, { origin: own, 'sec-fetch-site': 'cross-site' }]) {
      expect((await call('claude/refuse', { id }, headers as Record<string, string>)).status).toBe(403);
      expect((await call('claude/stop', {}, headers as Record<string, string>)).status).toBe(403);
    }
    expect((await claude()).approvals).toHaveLength(1);
    // A no, whatever else it says: it can't be turned into a yes.
    const no = await call('claude/refuse', { id, allow: true, forRun: true }, { origin: own });
    expect(await no.json()).toEqual({ answered: true });
    await expect.poll(async () => (await claude()).approvals[0]?.id, { timeout: 8_000 }).not.toBe(id);
    expect(JSON.stringify((await claude()).turns)).not.toContain('Bash allow');
    expect((await call('claude/stop', {}, { origin: own })).status).toBe(200);
    expect((await claude()).turns.at(-1).status).toBe('stopped');
  });

  it('may not have its question skipped by a page with no key: what it is told then is to choose for itself', async () => {
    await call('claude/stop', {}, page);
    await expect.poll(async () => (await claude()).turns.at(-1).status, { timeout: 8_000 }).toBe('stopped');
    expect((await call('claude/ask', { prompt: 'ask me', mode: 'change' }, page)).status).toBe(200);
    await expect
      .poll(async () => (await claude()).approvals[0]?.questions?.length, { timeout: 8_000 })
      .toBeGreaterThan(0);
    const [{ id }] = (await claude()).approvals;
    expect(await (await call('claude/refuse', { id }, { origin: own })).json()).toEqual({ answered: false });
    expect((await call('claude/approve', { id, allow: false }, { origin: own })).status).toBe(403);
    expect((await claude()).approvals.map((a: { id: string }) => a.id)).toEqual([id]);
    expect(await (await call('claude/approve', { id, allow: false }, page)).json()).toEqual({ answered: true });
  });

  it('leaves the person a way in: the link in their terminal, once a run, and a key again when it is over', async () => {
    for (let i = 0; i < 3; i++) {
      const refused = await call('page-key', {}, { origin: own });
      expect(refused.status).toBe(403);
      expect((await refused.json()).error).toContain('open the link printed in the terminal');
    }
    expect(links).toHaveLength(1);
    const link = new URL(links[0]);
    expect(link.origin + link.pathname).toBe(`${own}/__canvas/`);
    const pass = link.hash.slice(PASS_HASH.length);
    const { key } = await (await call('page-key', { pass }, { origin: own })).json();
    expect((await call('page-key', { pass }, { origin: own })).status).toBe(403);
    expect(links).toHaveLength(1);
    // Kept by the browser, it is good for whatever page is opened there next.
    expect(await (await call('page-key', { key }, { origin: own })).json()).toEqual({ key });
    expect((await call('claude/clear', {}, { origin: own, [PAGE_KEY]: key })).status).toBe(200);
    await call('claude/stop', {}, { origin: own });
    await expect.poll(async () => (await call('page-key', {}, { origin: own })).status, { timeout: 8_000 }).toBe(200);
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
    expect((await (await fetchAsPage(`${shell}/__canvas/api/comments`)).json()).threads).toEqual([]);
  });

  it("won't let the canvas be framed", async () => {
    const res = await fetch(`${shell}/__canvas/api/config`);
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(res.headers.get('x-frame-options')).toBe('DENY');
  });
});
