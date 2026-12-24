import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { UNKNOWN_PROJECT } from '../src/shared/project.ts';
import { ownRoutes, pageSuggester, routeKnowledge } from './pageSuggestions.ts';
import type { AppFetch } from './publish/appFetch.ts';

const NAMED = new URL('http://localhost:5173');
const xml = (...paths: string[]) =>
  new TextEncoder().encode(
    `<urlset>${paths.map((p) => `<url><loc>${NAMED.origin}${p}</loc></url>`).join('')}</urlset>`,
  );

describe('pageSuggester', () => {
  let dir = '';
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  const suggest = (fetchApp: AppFetch, app: boolean, root: string | null = null) =>
    pageSuggester({
      project: async () => ({ ...UNKNOWN_PROJECT, root }),
      app: () => (app ? { live: NAMED, named: NAMED } : null),
      fetchApp,
    })();

  it('asks the app for its sitemap at its own address, and only an XML answer counts', async () => {
    const asked: string[] = [];
    const ok: AppFetch = async (url) => {
      asked.push(url);
      return { type: 'application/xml', bytes: xml('/a', '/b') };
    };
    expect(await suggest(ok, true)).toEqual([
      { path: '/a', from: 'sitemap' },
      { path: '/b', from: 'sitemap' },
    ]);
    expect(asked).toEqual(['http://localhost:5173/sitemap.xml']);
    const spa: AppFetch = async () => ({ type: 'text/html', bytes: xml('/a') });
    expect(await suggest(spa, true)).toEqual([]);
    expect(await suggest(async () => ({ why: 'down' }), true)).toEqual([]);
  });

  it('asks nothing of an app that is not a dev server on this machine', async () => {
    let asked = 0;
    await suggest(async () => {
      asked++;
      return { why: 'x' };
    }, false);
    expect(asked).toBe(0);
  });

  it('adds the route files after the sitemap, without repeating a page', async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-suggest-'));
    await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ dependencies: { astro: '*' } }));
    await fs.mkdir(path.join(dir, 'src/pages'), { recursive: true });
    await fs.writeFile(path.join(dir, 'src/pages/a.astro'), '');
    await fs.writeFile(path.join(dir, 'src/pages/c.astro'), '');
    const fetchApp: AppFetch = async () => ({ type: 'text/xml', bytes: xml('/a') });
    expect(await suggest(fetchApp, true, dir)).toEqual([
      { path: '/a', from: 'sitemap' },
      { path: '/c', from: 'files' },
    ]);
  });
});

describe('routeKnowledge', () => {
  const knowledge = (root: string | null) =>
    routeKnowledge({
      project: async () => ({ ...UNKNOWN_PROJECT, root }),
      app: () => ({ live: NAMED, named: NAMED }),
      fetchApp: async () => ({ bytes: xml('/a', '/b'), type: 'application/xml' }) as never,
    })();

  it('takes the sitemap as pages that are there, and never as the whole of them', async () => {
    expect(await knowledge(null)).toEqual({ paths: ['/a', '/b'], patterns: [], dynamic: false, read: false });
  });

  it('counts as read only when route files were read', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-knowledge-'));
    try {
      await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ dependencies: { astro: '*' } }));
      await fs.mkdir(path.join(dir, 'src/pages'), { recursive: true });
      await fs.writeFile(path.join(dir, 'src/pages/c.astro'), '');
      const got = await knowledge(dir);
      expect(got.read).toBe(true);
      expect(got.paths).toEqual(expect.arrayContaining(['/a', '/b', '/c']));
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});

describe('ownRoutes', () => {
  const routes = (root: string | null) => ownRoutes(async () => ({ ...UNKNOWN_PROJECT, root }))();

  it('says what the route files say, params too, and nothing read for a project with none', async () => {
    const nothing = { paths: [], patterns: [], dynamic: false, read: false };
    expect(await routes(null)).toEqual(nothing);
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-own-'));
    try {
      expect(await routes(dir)).toEqual(nothing);
      await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ dependencies: { next: '*' } }));
      await fs.mkdir(path.join(dir, 'app/orders/[id]'), { recursive: true });
      await fs.writeFile(path.join(dir, 'app/orders/[id]/page.tsx'), '');
      expect(await routes(dir)).toEqual({ paths: [], patterns: ['/orders/:id'], dynamic: true, read: true });
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
