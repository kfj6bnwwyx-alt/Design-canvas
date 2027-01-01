import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { kindsOf, patternOf, routeFilePaths, routeFilesOf, routeOf, routeReport } from './routes.ts';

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

describe('patternOf', () => {
  it('writes a whole dynamic folder or file as a param, for every kind', () => {
    expect(patternOf('next-app', ['orders', '[id]', 'page.tsx'])).toBe('/orders/:id');
    expect(patternOf('next-app', ['(shop)', '[shop]', 'orders', '[id]', 'page.tsx'])).toBe('/:shop/orders/:id');
    expect(patternOf('next-pages', ['orders', '[id]', 'index.tsx'])).toBe('/orders/:id');
    expect(patternOf('astro', ['blog', '[slug].astro'])).toBe('/blog/:slug');
    expect(patternOf('sveltekit', ['orders', '[id]', '+page.svelte'])).toBe('/orders/:id');
    expect(patternOf('nuxt', ['orders', '[order-id].vue'])).toBe('/orders/:order-id');
  });

  it('leaves out a catch-all, an optional segment, a matcher, a mixed one, and a static page', () => {
    expect(patternOf('next-app', ['docs', '[...slug]', 'page.tsx'])).toBeNull();
    expect(patternOf('next-app', ['docs', '[[...slug]]', 'page.tsx'])).toBeNull();
    expect(patternOf('sveltekit', ['[[lang]]', 'docs', '+page.svelte'])).toBeNull();
    expect(patternOf('sveltekit', ['orders', '[id=int]', '+page.svelte'])).toBeNull();
    expect(patternOf('astro', ['[lang]-[slug].astro'])).toBeNull();
    expect(patternOf('next-app', ['orders', 'page.tsx'])).toBeNull();
    expect(patternOf('next-app', ['orders', '[id]', 'layout.tsx'])).toBeNull();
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

  const makeWith = async (pkg: object, files: Record<string, string>) => {
    await make(pkg, []);
    for (const [f, text] of Object.entries(files)) {
      await fs.mkdir(path.dirname(path.join(dir, f)), { recursive: true });
      await fs.writeFile(path.join(dir, f), text);
    }
  };
  const router = { dependencies: { 'react-router-dom': '*' } };

  it("reads a client-side router's static routes from source, as text", async () => {
    await makeWith(router, {
      'src/main.tsx':
        'const r = createBrowserRouter([{ path: "/", children: [{ index: true }, { path: "orders" }, { path: "orders/:id" }] }]);',
      'src/routes.test.tsx': 'createBrowserRouter([{ path: "/only-in-a-test" }])',
      'node_modules/x/index.js': 'createBrowserRouter([{ path: "/dependency" }])',
      'other/main.tsx': 'createBrowserRouter([{ path: "/outside-source-folders" }])',
    });
    expect(await routeFilePaths(dir)).toEqual(['/', '/orders']);
  });

  it("offers a hash router's routes as hash pages", async () => {
    await makeWith(router, {
      'src/App.tsx': 'createHashRouter([{ path: "/" }, { path: "/orders" }])',
    });
    expect(await routeFilePaths(dir)).toEqual(['/#/orders']);
  });

  it('offers nothing it would have to guess at: a base path, or both kinds of router', async () => {
    await makeWith(router, {
      'src/a.tsx': 'createBrowserRouter([{ path: "/a" }], { basename: "/app" })',
    });
    expect(await routeFilePaths(dir)).toEqual([]);
    await fs.rm(dir, { recursive: true, force: true });
    await makeWith(router, {
      'src/a.tsx': 'createBrowserRouter([{ path: "/a" }])',
      'src/b.tsx': 'createHashRouter([{ path: "/b" }])',
    });
    expect(await routeFilePaths(dir)).toEqual([]);
  });

  it('reads no source for a project without a router library, or a file that is too big', async () => {
    await makeWith({ dependencies: { react: '*' } }, { 'src/a.tsx': 'createBrowserRouter([{ path: "/a" }])' });
    expect(await routeFilePaths(dir)).toEqual([]);
    await fs.rm(dir, { recursive: true, force: true });
    await makeWith(router, {
      'src/big.tsx': `createBrowserRouter([{ path: "/a" }]);${' '.repeat(300_000)}`,
    });
    expect(await routeFilePaths(dir)).toEqual([]);
  });
});

describe('routeReport', () => {
  let dir = '';
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));
  const make = async (pkg: object, files: Record<string, string>) => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-report-'));
    await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify(pkg));
    for (const [f, text] of Object.entries(files)) {
      await fs.mkdir(path.dirname(path.join(dir, f)), { recursive: true });
      await fs.writeFile(path.join(dir, f), text);
    }
  };
  const router = { dependencies: { 'react-router-dom': '*' } };

  it('says the routes were read when route files made pages, and that none has a dynamic part', async () => {
    await make({ dependencies: { astro: '*' } }, { 'src/pages/index.astro': '', 'src/pages/about.astro': '' });
    expect(await routeReport(dir)).toEqual({ paths: ['/', '/about'], patterns: [], dynamic: false, read: true });
  });

  it('says a route file with a dynamic part may match an address the pages do not list', async () => {
    await make({ dependencies: { astro: '*' } }, { 'src/pages/index.astro': '', 'src/pages/blog/[slug].astro': '' });
    expect(await routeReport(dir)).toEqual({ paths: ['/'], patterns: ['/blog/:slug'], dynamic: true, read: true });
  });

  it('says nothing was read for a project whose routes are not in files or a router it understands', async () => {
    await make({ dependencies: { react: '*' } }, { 'src/App.tsx': '' });
    expect(await routeReport(dir)).toEqual({ paths: [], patterns: [], dynamic: false, read: false });
    await fs.rm(dir, { recursive: true, force: true });
    await make(router, { 'src/a.tsx': 'createBrowserRouter([{ path: "/a" }], { basename: "/app" })' });
    expect((await routeReport(dir)).read).toBe(false);
  });

  it('reads a router that has a param route as dynamic, and a not-found catch-all as nothing', async () => {
    await make(router, {
      'src/main.tsx': 'createBrowserRouter([{ path: "/" }, { path: "orders" }, { path: "orders/:id" }])',
    });
    expect(await routeReport(dir)).toEqual({
      paths: ['/', '/orders'],
      patterns: ['/orders/:id'],
      dynamic: true,
      read: true,
    });
    await fs.rm(dir, { recursive: true, force: true });
    await make(router, {
      'src/main.tsx': 'createBrowserRouter([{ path: "/" }, { path: "orders" }, { path: "*" }])',
    });
    expect(await routeReport(dir)).toEqual({ paths: ['/', '/orders'], patterns: [], dynamic: false, read: true });
  });

  it('has no param routes where the router could not be read, however they are written', async () => {
    for (const text of [
      'createBrowserRouter([{ path: "/" }, { path: "orders/:id" }], { basename: "/app" })',
      'createBrowserRouter([{ path: "/orders/:id" }]); createHashRouter([{ path: "/orders/:id" }])',
    ]) {
      await make(router, { 'src/main.tsx': text });
      const { read, patterns } = await routeReport(dir);
      expect({ read, patterns }).toEqual({ read: false, patterns: [] });
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('has read a router whose every page has a param, where its routes name where they are', async () => {
    await make(router, {
      'src/main.tsx': 'createBrowserRouter([{ path: "/orders/:id" }, { path: "/:lang/docs/:slug" }])',
    });
    expect(await routeReport(dir)).toEqual({
      paths: [],
      patterns: ['/orders/:id', '/:lang/docs/:slug'],
      dynamic: true,
      read: true,
    });
    await fs.rm(dir, { recursive: true, force: true });
    await make(router, { 'src/main.tsx': 'createHashRouter([{ path: "/" }, { path: "/orders/:id" }])' });
    expect(await routeReport(dir)).toMatchObject({ patterns: ['/#/orders/:id'], read: true });
  });

  it('has not read one whose only routes are nothing but params, which may be mounted under another', async () => {
    // Taken as they are they would make every one-segment page of the app one route.
    await make(router, { 'src/orders/routes.tsx': 'export const routes = [{ path: ":id" }, { path: ":id/:item" }]' });
    expect(await routeReport(dir)).toEqual({ paths: [], patterns: [], dynamic: true, read: false });
    await fs.rm(dir, { recursive: true, force: true });
    // Beside one that does name its place, they are still left out.
    await make(router, { 'src/routes.tsx': 'export const routes = [{ path: ":id" }, { path: "/orders/:id" }]' });
    expect(await routeReport(dir)).toMatchObject({ patterns: ['/orders/:id'], read: true });
  });

  it("writes a hash router's param routes after the hash", async () => {
    await make(router, { 'src/main.tsx': 'createHashRouter([{ path: "/orders" }, { path: "/orders/:id" }])' });
    expect((await routeReport(dir)).patterns).toEqual(['/#/orders/:id']);
  });

  it('puts the pattern with the most static parts first', async () => {
    await make(router, {
      'src/main.tsx': 'createBrowserRouter([{ path: "/" }, { path: ":a/:b" }, { path: "orders/:id" }])',
    });
    expect((await routeReport(dir)).patterns).toEqual(['/orders/:id', '/:a/:b']);
  });
});

describe('routeFilesOf', () => {
  const made: string[] = [];
  afterEach(async () => {
    for (const root of made.splice(0)) await fs.rm(root, { recursive: true, force: true });
  });
  const filesOf = async (dependency: string, files: string[]) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-route-files-'));
    made.push(root);
    await fs.writeFile(path.join(root, 'package.json'), JSON.stringify({ dependencies: { [dependency]: '1' } }));
    for (const file of files) {
      await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
      await fs.writeFile(path.join(root, file), '');
    }
    return routeFilesOf(root);
  };

  it('names the files that are pages with their addresses, dynamic ones included', async () => {
    expect(
      await filesOf('next', [
        'app/page.tsx',
        'app/orders/[id]/page.tsx',
        'app/[...all]/page.tsx',
        'app/orders/Row.tsx',
      ]),
    ).toEqual([
      { file: 'app/[...all]/page.tsx', around: false, route: null },
      { file: 'app/orders/[id]/page.tsx', around: false, route: '/orders/:id' },
      { file: 'app/page.tsx', around: false, route: '/' },
    ]);
  });

  it('tells what goes round pages from the pages', async () => {
    expect(await filesOf('next', ['app/layout.tsx', 'pages/_app.tsx', 'app/_parts/page.tsx'])).toEqual([
      { file: 'app/layout.tsx', around: true, wraps: true, route: null },
      { file: 'pages/_app.tsx', around: true, wraps: true, route: null },
    ]);
    expect(await filesOf('@sveltejs/kit', ['src/routes/+layout.svelte'])).toEqual([
      { file: 'src/routes/+layout.svelte', around: true, wraps: true, route: null },
    ]);
  });
});
