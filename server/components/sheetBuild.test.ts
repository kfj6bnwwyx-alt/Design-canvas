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

  it('is none where the config finds, copies or puts out files of its own, whatever for', async () => {
    const fs = "import fs from 'node:fs';\nimport { execSync } from 'node:child_process';";
    const looks = { why: expect.stringContaining('looks for files') };
    expect(await withConfig("build: { lib: { entry: fs.globSync('src/*.tsx') } }", fs)).toMatchObject(looks);
    const plugin = (inside: string) => withConfig(`plugins: [{ name: 'own', generateBundle() { ${inside} } }]`, fs);
    expect(
      await plugin("for (const f of fs.readdirSync('src')) this.emitFile({ type: 'chunk', id: f });"),
    ).toMatchObject(looks);
    const puts = { why: expect.stringContaining('copies files or runs something') };
    expect(await plugin("this.emitFile({ type: 'chunk', id: name });")).toMatchObject(puts);
    expect(await plugin("fs.cpSync('.', 'dist/all', { recursive: true });")).toMatchObject(puts);
    expect(await plugin("execSync('cp -r . dist');")).toMatchObject(puts);
    expect(await withConfig("define: { v: execSync('git rev-parse HEAD') }", fs)).toEqual({ base: '/' });
    expect(await withConfig("define: { v: /a/.exec('a')?.[0] }")).toEqual({ base: '/' });
    const names = { why: expect.stringContaining('names the sheet’s folder') };
    expect(await withConfig("build: { rollupOptions: { input: '.canvas-sheet/index.html' } }")).toMatchObject(names);
  });

  it('is none where it copies by any other spelling, and is there where it only asks git something', async () => {
    const puts = { why: expect.stringContaining('copies files or runs something') };
    const using = (head: string, line: string) =>
      withConfig(`plugins: [{ name: 'own', closeBundle() { ${line} } }]`, head);
    for (const [head, line] of [
      ["import * as files from 'node:fs';", "files.cp('.', 'dist/all', { recursive: true }, () => {});"],
      ["import fs from 'node:fs';", "fs.promises.cp('.', 'dist/all', { recursive: true });"],
      ["import fs from 'node:fs';", "fs['cpSync']('.', 'dist/all');"],
      ["import { cpSync as copy } from 'node:fs';", "copy('.', 'dist/all', { recursive: true });"],
      ["import { cp } from 'node:fs/promises';", "cp('.', 'dist/all', { recursive: true });"],
      ["import fs from 'node:fs';", "fs.symlinkSync('..', 'dist/all');"],
      ["import { execSync as run } from 'node:child_process';", "run('cp -r . dist/all');"],
      ["import * as child from 'node:child_process';", "child.exec('cp -r . dist/all');"],
      ["import * as cp from 'node:child_process';", "cp.execSync('git clone . dist/all');"],
      ["import cp from 'node:child_process';", "cp.execSync('git status && cp -r . dist/all');"],
    ]) {
      expect(await using(head, line), line).toMatchObject(puts);
    }
    const cp = "import * as cp from 'node:child_process';";
    expect(await withConfig("define: { v: cp.execSync('git rev-parse HEAD') }", cp)).toEqual({ base: '/' });
    expect(await withConfig('define: { v: 1 }', '// Vite does cp and execSync by itself.')).toEqual({ base: '/' });
  });

  it('is none where a build script isn’t known to be Vite’s own', async () => {
    const build = (script: string) =>
      placed({
        'package.json': JSON.stringify({
          scripts: { build: script },
          dependencies: { react: '19', 'react-dom': '19' },
        }),
      });
    expect(await build('node scripts/build.mjs')).toEqual({
      why: 'The canvas can’t tell what this project’s build takes (its script "build" isn’t Vite’s build alone), so no sheet page is written.',
    });
    expect(await build('vite build --outDir out')).toEqual({ base: '/' });
  });
});
