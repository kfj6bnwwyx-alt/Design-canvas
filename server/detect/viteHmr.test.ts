import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { astroHmrPathIn, hmrPathIn, viteHmrPath } from './viteHmr.ts';

const config = (body: string) => `import { defineConfig } from 'vite';\nexport default defineConfig({ ${body} });`;

describe('hmrPathIn', () => {
  it('joins the base and the path as Vite does', () => {
    expect(hmrPathIn(config(''))).toBe('/');
    expect(hmrPathIn(config(`server: { hmr: { path: 'live' } }`))).toBe('/live');
    expect(hmrPathIn(config(`server: { hmr: { path: '/live' } }`))).toBe('/live');
    expect(hmrPathIn(config(`base: '/shop'`))).toBe('/shop/');
    expect(hmrPathIn(config(`base: '/shop/', server: { hmr: { path: 'live' } }`))).toBe('/shop/live');
    expect(hmrPathIn(config(`base: 'https://cdn.example.com/a/', server: { hmr: true }`))).toBe('/a/');
    expect(hmrPathIn(config(`base: './'`))).toBe('/');
  });

  it('takes the newer name for it first', () => {
    expect(hmrPathIn(config(`server: { ws: { path: 'new' }, hmr: { path: 'old' } }`))).toBe('/new');
  });

  it('reads past what it need not understand, and a config made by a function', () => {
    expect(hmrPathIn(config(`plugins: [react({ a: 1 })], /* base: '/no' */ server: { hmr: { path: 'live' } }`))).toBe(
      '/live',
    );
    expect(hmrPathIn(`export default defineConfig(({ mode }) => ({ base: '/shop/' }));`)).toBe('/shop/');
  });

  it('says nothing of what is worked out when it runs', () => {
    expect(hmrPathIn(config('base: process.env.BASE'))).toBeNull();
    expect(hmrPathIn(config('server: { hmr: { path: livePath() } }'))).toBeNull();
    expect(hmrPathIn('export default await load();')).toBeNull();
  });
});

it('reads the config as it is now, and says nothing with none', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-vite-'));
  expect(await viteHmrPath(root)).toBeNull();
  await fs.writeFile(path.join(root, 'vite.config.ts'), config(`base: '/a/'`));
  expect(await viteHmrPath(root)).toBe('/a/');
  await fs.writeFile(path.join(root, 'vite.config.ts'), config(`base: '/b/'`));
  expect(await viteHmrPath(root)).toBe('/b/');
  await fs.rm(root, { recursive: true, force: true });
});

describe('a base set outside the Vite config', () => {
  let root = '';
  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-vite-'));
  });
  afterEach(() => fs.rm(root, { recursive: true, force: true }));
  const write = (name: string, text: string) => fs.writeFile(path.join(root, name), text);
  const script = (dev: string) => write('package.json', JSON.stringify({ scripts: { dev } }));

  it('is the dev script’s, over the config’s', async () => {
    await script('vite --base /store/');
    expect(await viteHmrPath(root)).toBe('/store/');
    await write('vite.config.js', config(`base: '/shop/', server: { hmr: { path: 'live' } }`));
    expect(await viteHmrPath(root)).toBe('/store/live');
    await script('vite --base $BASE');
    expect(await viteHmrPath(root)).toBeNull();
    await script('vite');
    expect(await viteHmrPath(root)).toBe('/shop/live');
  });

  it('is SvelteKit’s, over both', async () => {
    await script('vite dev --base /store/');
    await write('vite.config.js', config(`plugins: [sveltekit()], server: { hmr: { path: 'live' } }`));
    const kit = (body: string) =>
      write('svelte.config.js', `const config = { kit: { ${body} } };\nexport default config;`);
    await kit(`adapter: adapter(), paths: { base: '/shop' }`);
    expect(await viteHmrPath(root)).toBe('/shop/live');
    await kit('adapter: adapter()');
    expect(await viteHmrPath(root)).toBe('/live');
    await kit(`paths: { base: process.env.BASE }`);
    expect(await viteHmrPath(root)).toBeNull();
    // Svelte with no SvelteKit has nothing to say of it.
    await write('svelte.config.js', 'export default { preprocess: vitePreprocess() };');
    expect(await viteHmrPath(root)).toBe('/store/live');
  });

  it('is not Astro’s, which leaves Vite at the root and reads no Vite config', async () => {
    await write('vite.config.js', config(`base: '/shop/'`));
    await write('astro.config.mjs', config(`site: 'https://example.com', base: '/docs'`));
    expect(await viteHmrPath(root)).toBe('/');
    expect(astroHmrPathIn(config(`base: '/docs', vite: { server: { hmr: { path: 'live' } } }`))).toBe('/live');
    expect(astroHmrPathIn(config('vite: shared'))).toBeNull();
  });
});
