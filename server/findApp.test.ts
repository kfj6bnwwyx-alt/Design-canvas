import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { type FindProbes, findApp } from './findApp.ts';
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
}

function probes({ servers = [], pages, canvases = [] }: World): FindProbes {
  return {
    listening: async () => servers,
    servesPage: async (url) => (pages ?? (servers ?? []).map((s) => s.port)).includes(Number(url.port)),
    isCanvas: async (url) => canvases.includes(Number(url.port)),
    answers: async (port) => (servers ?? []).some((s) => s.port === port),
    home: path.join(work, 'home'),
  };
}

const found = async (folder: string, world: World) => {
  const app = await findApp(folder, probes(world));
  if (app.kind === 'none') return app;
  return 'urls' in app ? { kind: app.kind, urls: app.urls.map((u) => u.href) } : { ...app, url: app.url.href };
};

describe('a running app', () => {
  it('is this folder’s when it was started from it, or from a folder inside it', async () => {
    const shop = project();
    const inside = project(undefined, `${path.basename(shop)}/web`);
    expect(await found(shop, { servers: [on(5173, shop)] })).toEqual({
      kind: 'running',
      url: 'http://localhost:5173/',
    });
    expect(await found(shop, { servers: [on(3000, inside)] })).toEqual({
      kind: 'running',
      url: 'http://localhost:3000/',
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

  it('goes by the script alone where the system can’t say what is running', async () => {
    expect(await startsAt(dev('vite'), { servers: null })).toBe('dev http://localhost:5173/');
  });

  it('is none with no package.json, or no dev or start script', async () => {
    expect(await found(project(), {})).toEqual({ kind: 'none' });
    expect(await found(project({ scripts: { build: 'vite build' } }), {})).toEqual({ kind: 'none' });
  });
});
