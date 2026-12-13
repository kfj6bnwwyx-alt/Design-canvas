import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { kindsOf, routeFilePaths, routeOf } from './routes.ts';

describe('routeOf', () => {
  it('reads Astro pages by their names', () => {
    expect(routeOf('astro', ['index.astro'])).toBe('/');
    expect(routeOf('astro', ['blog', 'index.md'])).toBe('/blog');
    expect(routeOf('astro', ['about.astro'])).toBe('/about');
    expect(routeOf('astro', ['blog', '[slug].astro'])).toBeNull();
    expect(routeOf('astro', ['_draft.astro'])).toBeNull();
    expect(routeOf('astro', ['_parts', 'a.astro'])).toBeNull();
    expect(routeOf('astro', ['logo.svg'])).toBeNull();
  });

  it("reads Next's app folder by its page files, groups left out of the path", () => {
    expect(routeOf('next-app', ['page.tsx'])).toBe('/');
    expect(routeOf('next-app', ['(shop)', 'cart', 'page.tsx'])).toBe('/cart');
    expect(routeOf('next-app', ['cart', 'layout.tsx'])).toBeNull();
    expect(routeOf('next-app', ['[id]', 'page.tsx'])).toBeNull();
    expect(routeOf('next-app', ['@modal', 'page.tsx'])).toBeNull();
    expect(routeOf('next-app', ['_private', 'page.tsx'])).toBeNull();
  });

  it("reads Next's pages folder, with no API routes or special files", () => {
    expect(routeOf('next-pages', ['pricing.tsx'])).toBe('/pricing');
    expect(routeOf('next-pages', ['api', 'x.ts'])).toBeNull();
    expect(routeOf('next-pages', ['_app.tsx'])).toBeNull();
  });

  it('reads SvelteKit and Nuxt', () => {
    expect(routeOf('sveltekit', ['+page.svelte'])).toBe('/');
    expect(routeOf('sveltekit', ['(app)', 'docs', '+page.svelte'])).toBe('/docs');
    expect(routeOf('sveltekit', ['docs', '+layout.svelte'])).toBeNull();
    expect(routeOf('sveltekit', ['[[lang]]', '+page.svelte'])).toBeNull();
    expect(routeOf('nuxt', ['index.vue'])).toBe('/');
    expect(routeOf('nuxt', ['team', 'index.vue'])).toBe('/team');
    expect(routeOf('nuxt', ['[id].vue'])).toBeNull();
  });
});

describe('kindsOf', () => {
  it('names the kinds a package has', () => {
    expect(kindsOf((n) => n === 'astro')).toEqual(['astro']);
    expect(kindsOf((n) => n === 'next')).toEqual(['next-app', 'next-pages']);
    expect(kindsOf(() => false)).toEqual([]);
  });
});

describe('routeFilePaths', () => {
  let dir = '';
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));
  const make = async (pkg: object, files: string[]) => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-routes-'));
    await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify(pkg));
    for (const f of files) {
      await fs.mkdir(path.dirname(path.join(dir, f)), { recursive: true });
      await fs.writeFile(path.join(dir, f), '');
    }
  };

  it("lists a project's static routes, sorted, from folder names alone", async () => {
    await make({ dependencies: { astro: '*' } }, [
      'src/pages/index.astro',
      'src/pages/about.astro',
      'src/pages/blog/[slug].astro',
      'src/pages/blog/index.astro',
      'src/components/Nav.astro',
    ]);
    expect(await routeFilePaths(dir)).toEqual(['/', '/about', '/blog']);
  });

  it('lists nothing for a project whose routes are not files', async () => {
    await make({ dependencies: { react: '*' } }, ['src/pages/index.astro']);
    expect(await routeFilePaths(dir)).toEqual([]);
  });

  it('does not follow a link out of the folder', async () => {
    await make({ dependencies: { astro: '*' } }, ['src/pages/a.astro', 'elsewhere/secret.astro']);
    await fs.symlink(path.join(dir, 'elsewhere'), path.join(dir, 'src/pages/out'));
    expect(await routeFilePaths(dir)).toEqual(['/a']);
  });
});
