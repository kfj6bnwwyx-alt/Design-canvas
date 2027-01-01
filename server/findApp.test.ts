import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { type FindProbes, findApp, pageAt } from './findApp.ts';
import type { Listening } from './listening.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-find-')));
afterAll(() => fs.rmSync(work, { recursive: true, force: true }));

let made = 0;
/** A project folder, with a package.json where given. */
function project(pkg?: object, name = `p${made++}`): string {
  const dir = path.join(work, name);
  fs.mkdirSync(dir, { recursive: true });
  if (pkg) fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkg));
  return dir;
}

const on = (port: number, folder: string, pid = port, hostname = '*'): Listening => ({ pid, port, hostname, folder });

interface World {
  servers?: Listening[] | null;
  /** The ports that answer with a page. */
  pages?: number[];
  /** The ports of a canvas's own server. */
  canvases?: number[];
  /** The ports something holds that the system's list doesn't have. */
  taken?: number[];
  /** The ports that haven't answered in time. */
  late?: number[];
  /** For a server's process, what is above it: each one's command and folder. */
  above?: Record<number, [command: string, folder: string][]>;
}

function probes({ servers = [], pages, canvases = [], taken = [], late = [], above = {} }: World): FindProbes {
  return {
    listening: async () => servers,
    servesPage: async (url) =>
      late.includes(Number(url.port))
        ? 'late'
        : (pages ?? (servers ?? []).map((s) => s.port)).includes(Number(url.port)),
    isCanvas: async (url) => canvases.includes(Number(url.port)),
    answers: async (port) => taken.includes(port) || (servers ?? []).some((s) => s.port === port),
    startersOf: async (pid, matches) => (above[pid] ?? []).filter(([cmd]) => matches(cmd)).map(([, folder]) => folder),
    home: path.join(work, 'home'),
  };
}

const found = async (folder: string, world: World) => {
  const app = await findApp(folder, probes(world));
  const nested = 'nested' in app && app.nested?.map((n) => `${n.folder} ${n.url.href}`);
  const more = nested ? { nested } : {};
  if (app.kind === 'none') return { ...app, ...more };
  if ('urls' in app) return { kind: app.kind, urls: app.urls.map((u) => u.href) };
  return { ...app, url: app.url.href, ...more };
};

describe('a running app', () => {
  it('is this folder’s when it was started from it', async () => {
    const shop = project();
    expect(await found(shop, { servers: [on(5173, shop)] })).toEqual({
      kind: 'running',
      url: 'http://localhost:5173/',
    });
  });

  it('isn’t when it was started from a parent, a sibling or elsewhere', async () => {
    const shop = project(undefined, 'shop');
    const sibling = project(undefined, 'shop-2');
    const elsewhere = project();
    for (const folder of [work, sibling, elsewhere]) {
      expect(await found(shop, { servers: [on(5173, folder)] })).toEqual({ kind: 'none' });
    }
  });

  it('is found through links in either path', async () => {
    const real = project();
    const link = path.join(work, `link-${made++}`);
    fs.symlinkSync(real, link);
    const answer = { kind: 'running', url: 'http://localhost:5173/' };
    expect(await found(link, { servers: [on(5173, real)] })).toEqual(answer);
    expect(await found(real, { servers: [on(5173, link)] })).toEqual(answer);
  });

  it('isn’t taken from inside a home folder', async () => {
    const home = project(undefined, 'home');
    const other = project(undefined, 'home/other');
    expect(await found(home, { servers: [on(5173, other)] })).toEqual({ kind: 'none' });
  });

  it('is none in a home folder or a root, though a server was started right there', async () => {
    const home = project({ scripts: { dev: 'vite' } }, 'home');
    expect(await found(home, { servers: [on(5173, home)] })).toEqual({ kind: 'none' });
    expect(await found('/', { servers: [on(5173, '/')] })).toEqual({ kind: 'none' });
  });

  it('is opened, and said to be late, where this folder’s server hasn’t answered yet', async () => {
    const shop = project({ scripts: { dev: 'vite' } });
    expect(await found(shop, { servers: [on(5173, shop)], late: [5173] })).toEqual({
      kind: 'running',
      url: 'http://localhost:5173/',
      late: true,
    });
  });

  it('is the one that answered, where another of this folder’s is late', async () => {
    const shop = project();
    expect(await found(shop, { servers: [on(3000, shop), on(5173, shop)], late: [3000] })).toEqual({
      kind: 'running',
      url: 'http://localhost:5173/',
    });
  });

  it('is the one that serves a page, not the one that answers with JSON', async () => {
    const shop = project();
    const world = { servers: [on(4000, shop), on(5173, shop)], pages: [5173] };
    expect(await found(shop, world)).toEqual({ kind: 'running', url: 'http://localhost:5173/' });
  });

  it('is one of several where two serve pages, in port order', async () => {
    const shop = project();
    expect(await found(shop, { servers: [on(5173, shop), on(3000, shop)] })).toEqual({
      kind: 'several',
      urls: ['http://localhost:3000/', 'http://localhost:5173/'],
    });
  });

  it('counts a server listening at two addresses once', async () => {
    const shop = project();
    const servers = [on(5173, shop, 1, '127.0.0.1'), on(5173, shop, 1, '::1')];
    expect(await found(shop, { servers })).toEqual({ kind: 'running', url: 'http://localhost:5173/' });
  });

  it('is named by its own address where another project has the same port at another', async () => {
    const shop = project();
    const servers = [on(5173, shop, 1, '127.0.0.1'), on(5173, project(), 2, '::1')];
    expect(await found(shop, { servers })).toEqual({ kind: 'running', url: 'http://127.0.0.1:5173/' });
  });

  it('is never one of the canvas’s own servers, on any of its ports', async () => {
    const shop = project();
    const servers = [on(4400, shop, 7), on(4401, shop, 7), on(4402, shop, 7)];
    expect(await found(shop, { servers, canvases: [4400] })).toEqual({ kind: 'none' });
  });
});

describe('a server started from a folder inside this one', () => {
  /** A repository with a dev script, and a folder inside it. */
  function repo(inside = 'web') {
    const root = project({ scripts: { dev: 'vite' } });
    const sub = project(undefined, `${path.basename(root)}/${inside}`);
    return { root, sub };
  }

  it('isn’t taken for this folder’s: the script is offered, and the other is told of', async () => {
    const { root, sub } = repo('.claude/worktrees/x');
    expect(await found(root, { servers: [on(5173, sub)] })).toEqual({
      kind: 'startable',
      script: 'dev',
      url: 'http://localhost:5174/',
      nested: ['.claude/worktrees/x http://localhost:5173/'],
    });
  });

  it('is told of where there is no script to start either', async () => {
    const root = project();
    const sub = project(undefined, `${path.basename(root)}/web`);
    expect(await found(root, { servers: [on(3000, sub)] })).toEqual({
      kind: 'none',
      nested: ['web http://localhost:3000/'],
    });
  });

  it('isn’t told of where one runs from this folder, or serves no page, or is a canvas', async () => {
    const { root, sub } = repo();
    expect(await found(root, { servers: [on(5173, root), on(3000, sub)] })).toEqual({
      kind: 'running',
      url: 'http://localhost:5173/',
    });
    expect(await found(root, { servers: [on(3000, sub)], pages: [] })).not.toHaveProperty('nested');
    expect(await found(root, { servers: [on(4400, sub)], canvases: [4400] })).not.toHaveProperty('nested');
  });

  it('is this folder’s where this folder’s own dev or start script started it, as a workspace’s does', async () => {
    const { root, sub } = repo('packages/web');
    for (const command of [
      'npm run dev',
      'npm start',
      'pnpm dev',
      'pnpm -r --parallel run dev',
      'node /usr/lib/node_modules/corepack/dist/pnpm.js dev',
      'node /usr/local/bin/yarn.js start',
      'bun run dev',
    ])
      expect(await found(root, { servers: [on(3000, sub)], above: { 3000: [[command, root]] } }), command).toEqual({
        kind: 'running',
        url: 'http://localhost:3000/',
      });
  });

  it('isn’t by another script, another command, or the script of another folder', async () => {
    const { root, sub } = repo();
    for (const [command, folder] of [
      ['npm run build', root],
      ['claude', root],
      ['node server.js dev', root],
      ['npm run dev', sub],
    ]) {
      const app = await found(root, { servers: [on(3000, sub)], above: { 3000: [[command, folder]] } });
      expect(app, command).toHaveProperty('nested');
    }
  });

  it('never is in a checkout of its own, a worktree or a clone, whatever started it', async () => {
    const { root, sub } = repo('wt/x');
    fs.writeFileSync(path.join(path.dirname(sub), '.git'), 'gitdir: elsewhere');
    const app = await found(root, { servers: [on(3000, sub)], above: { 3000: [['npm run dev', root]] } });
    expect(app).toHaveProperty('nested', ['wt/x http://localhost:3000/']);
  });

  it('is named by its own address where another folder has the same port at another', async () => {
    const { root, sub } = repo();
    const servers = [on(5173, sub, 1, '127.0.0.1'), on(5173, project(), 2, '::1')];
    expect(await found(root, { servers })).toHaveProperty('nested', ['web http://127.0.0.1:5173/']);
  });
});

describe('an app that isn’t running', () => {
  const dev = (script: string, deps: object = {}) => ({ scripts: { dev: script }, dependencies: deps });
  const startsAt = async (pkg: object, world: World = {}) => {
    const app = await found(project(pkg), world);
    return app.kind === 'startable' && 'url' in app ? `${app.script} ${app.url}` : app.kind;
  };

  it('can be started, at the port its script names', async () => {
    expect(await startsAt(dev('vite --port 5999'))).toBe('dev http://localhost:5999/');
    expect(await startsAt(dev('next dev -p 5998'))).toBe('dev http://localhost:5998/');
    expect(await startsAt(dev('astro dev --port=5997'))).toBe('dev http://localhost:5997/');
    expect(await startsAt({ scripts: { start: 'node server.js' } })).toBe('start http://localhost:3000/');
  });

  it('or at its framework’s own', async () => {
    const ports = {
      vite: 5173,
      'vite dev': 5173,
      'next dev': 3000,
      'nuxt dev': 3000,
      'remix dev': 3000,
      'astro dev': 4321,
      'ng serve': 4200,
      'storybook dev': 6006,
      'node server.js': 3000,
    };
    for (const [script, port] of Object.entries(ports))
      expect(await startsAt(dev(script)), script).toBe(`dev http://localhost:${port}/`);
  });

  it('knows the framework by the dependencies where the script doesn’t say', async () => {
    expect(await startsAt(dev('node run.js', { '@sveltejs/kit': '2' }))).toBe('dev http://localhost:5173/');
    expect(await startsAt(dev('node run.js', { '@angular/core': '20' }))).toBe('dev http://localhost:4200/');
  });

  it('takes the next free port where another project has that one, so its app isn’t shown', async () => {
    const world = { servers: [on(5173, project()), on(5174, project())] };
    expect(await startsAt(dev('vite'), world)).toBe('dev http://localhost:5175/');
  });

  it('goes by the script where the system can’t say what is running and the port is free', async () => {
    expect(await startsAt(dev('vite'), { servers: null })).toBe('dev http://localhost:5173/');
  });

  it('never takes a port that answers where the system can’t say whose it is, and says which', async () => {
    const app = await found(project(dev('vite')), { servers: null, taken: [5173] });
    expect(app).toEqual({ kind: 'startable', script: 'dev', url: 'http://localhost:5174/', unsure: 5173 });
  });

  it('is none where every port it could take answers', async () => {
    const taken = Array.from({ length: 50 }, (_, i) => 5173 + i);
    expect(await found(project(dev('vite')), { servers: null, taken })).toEqual({ kind: 'none' });
  });

  it('is none with no package.json, or no dev or start script', async () => {
    expect(await found(project(), {})).toEqual({ kind: 'none' });
    expect(await found(project({ scripts: { build: 'vite build' } }), {})).toEqual({ kind: 'none' });
  });
});

describe('pageAt', () => {
  const served = async (handler: http.RequestListener, wait: number) => {
    const server = http.createServer(handler);
    await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
    try {
      return await pageAt(new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`), wait);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  };

  it('tells a server that hasn’t answered in time from one that serves no page', async () => {
    expect(await served(() => {}, 100)).toBe('late');
    expect(await served((_q, res) => res.writeHead(404).end(), 2000)).toBe(false);
    expect(await served((_q, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(), 2000)).toBe(true);
  });
});
