import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { hmrPathIn, viteHmrPath } from './viteHmr.ts';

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
