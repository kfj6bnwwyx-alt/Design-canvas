import { afterEach, describe, expect, it } from 'vitest';
import { removeProject, writeProject } from './project.testing.ts';
import { sheetPlace } from './sheetBuild.ts';

const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map(removeProject));
});

const APP = {
  'package.json': JSON.stringify({
    scripts: { dev: 'vite', build: 'vite build' },
    dependencies: { react: '^19.0.0', 'react-dom': '^19.0.0' },
  }),
  'index.html': '<div id="root"></div><script type="module" src="/src/main.tsx"></script>',
  'vite.config.ts': `import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\nexport default defineConfig({ plugins: [react()] });\n`,
};
const config = (inside: string, before = '') =>
  `import { resolve } from 'node:path';\nimport { defineConfig } from 'vite';\n${before}\nexport default defineConfig({ ${inside} });\n`;

async function placed(files: Record<string, string> = {}) {
  const root = await writeProject({ ...APP, ...files });
  made.push(root);
  return sheetPlace(root);
}
const withConfig = (inside: string, before?: string) => placed({ 'vite.config.ts': config(inside, before) });
const TAKES_ALL = 'This project’s build takes every HTML file it has, so a sheet would ship with the app.';

describe('sheetPlace', () => {
  it('is a page at the root of a plain React app on Vite', async () => {
    expect(await placed()).toEqual({ base: '/' });
  });

  it('takes the canvas’s own plugin as it is, by its name or from a checkout of it', async () => {
    expect(await sheetPlace(new URL('../../fixtures/components', import.meta.url).pathname)).toEqual({ base: '/' });
    const plugin = (from: string) => `import { canvasSource } from '${from}';`;
    expect(await withConfig('plugins: [canvasSource()]', plugin('visual-canvas/vite'))).toEqual({ base: '/' });
    const other = { 'adapters/vite.ts': "import x from 'any-plugin';\nexport const canvasSource = x;\n" };
    const named = { ...other, 'vite.config.ts': config('plugins: [canvasSource()]', plugin('./adapters/vite.ts')) };
    expect(await placed(named)).toMatchObject({ why: expect.stringContaining('any-plugin') });
  });

  it('is under the address the config gives the app', async () => {
    expect(await withConfig("base: '/shop/'")).toEqual({ base: '/shop/' });
    expect(await withConfig("base: './'")).toEqual({ base: '/' });
    expect(await withConfig("base: process.env.BASE ?? '/'")).toMatchObject({ why: expect.any(String) });
  });

  it('is none for what isn’t a React app on Vite: Next.js, Vue, an old React, or a site that renders on a server', async () => {
    const none = { why: null };
    expect(await placed({ 'vite.config.ts': '', 'index.html': '' })).toEqual(none);
    expect(await placed({ 'package.json': '{"dependencies":{"vue":"3"}}' })).toEqual(none);
    expect(await placed({ 'package.json': '{"dependencies":{"react":"^17.0.0"}}' })).toEqual(none);
  });

  it('is there where the build names its pages', async () => {
    const input = (v: string) => withConfig(`build: { rollupOptions: { input: ${v} } }`);
    expect(await input("'index.html'")).toEqual({ base: '/' });
    expect(await input("{ main: resolve(__dirname, 'index.html'), admin: resolve(__dirname, 'admin.html') }")).toEqual({
      base: '/',
    });
    expect(await input("[resolve(import.meta.dirname, 'index.html')]")).toEqual({ base: '/' });
    expect(await withConfig("build: { rollupOptions: { output: { manualChunks: { vendor: ['react'] } } } }")).toEqual({
      base: '/',
    });
  });

  it('is none, and says why, where the build takes every HTML file or may', async () => {
    const input = (v: string, before?: string) => withConfig(`build: { rollupOptions: { input: ${v} } }`, before);
    expect(await input("globSync('*.html')", "import { globSync } from 'node:fs';")).toEqual({ why: TAKES_ALL });
    expect(await input('pages', "import fs from 'node:fs';\nconst pages = fs.readdirSync('.');")).toEqual({
      why: TAKES_ALL,
    });
    expect(await input("'*.html'")).toEqual({ why: TAKES_ALL });
    expect(await input("'canvas-sheet.html'")).toEqual({ why: TAKES_ALL });
    expect(await input('pages', 'const pages = make();')).toMatchObject({ why: expect.stringContaining('its input') });
    expect(await withConfig('build: { rollupOptions }', 'const rollupOptions = {};')).toMatchObject({
      why: expect.stringContaining('rollupOptions'),
    });
  });

  it('follows the config’s own files, and stops at a package it doesn’t know', async () => {
    const shared = (text: string) =>
      placed({
        'vite.config.ts': config('...pages', "import { pages } from './build/pages';"),
        'build/pages.ts': text,
      });
    expect(await shared("export const pages = { build: { rollupOptions: { input: 'index.html' } } };")).toEqual({
      base: '/',
    });
    expect(
      await shared("import { globSync } from 'node:fs';\nexport const pages = { input: globSync('*.html') };"),
    ).toEqual({ why: TAKES_ALL });
    expect(await withConfig('plugins: [mpa()]', "import mpa from 'vite-plugin-mpa';")).toEqual({
      why: 'The canvas can’t tell what this project’s build takes (its Vite config uses vite-plugin-mpa), so no sheet page is written.',
    });
    expect(await withConfig('...a', "import { a } from './gone';")).toMatchObject({ why: expect.any(String) });
  });

  it('doesn’t mind what a comment says', async () => {
    expect(await withConfig('plugins: []', "// input: globSync('*.html')")).toEqual({ base: '/' });
  });

  it('is none where another folder is served, or copied whole into the build', async () => {
    expect(await withConfig("root: 'web'")).toMatchObject({ why: expect.stringContaining('root') });
    expect(await withConfig("publicDir: '.'")).toMatchObject({ why: expect.stringContaining('publicDir') });
    expect(await withConfig("publicDir: 'static'")).toEqual({ base: '/' });
  });

  it('is none where the build isn’t known to be Vite’s own', async () => {
    const build = (script: string) =>
      placed({
        'package.json': JSON.stringify({
          scripts: { build: script },
          dependencies: { react: '19', 'react-dom': '19' },
        }),
      });
    expect(await build('nx build app')).toMatchObject({ why: expect.stringContaining('its build script') });
    expect(await build('vite build --config other.ts')).toMatchObject({ why: expect.any(String) });
    expect(await build('vite build && cp *.html dist')).toMatchObject({ why: expect.any(String) });
    expect(await build('vite build --outDir out')).toEqual({ base: '/' });
  });

  it('is none where TypeScript may write its own copy of the script', async () => {
    const pkg = JSON.stringify({
      scripts: { build: 'tsc && vite build' },
      dependencies: { react: '19', 'react-dom': '19' },
    });
    const tsc = (tsconfig: string) => placed({ 'package.json': pkg, 'tsconfig.json': tsconfig });
    expect(await tsc('{"compilerOptions":{"noEmit":true},"include":["src"]}')).toEqual({ base: '/' });
    expect(await tsc('{\n// "noEmit": true\n"include":["src"]}')).toMatchObject({ why: expect.any(String) });
    expect(await tsc('{"compilerOptions":{"outDir":"dist"},"include":["src"]}')).toMatchObject({
      why: expect.stringContaining('tsc'),
    });
  });
});
