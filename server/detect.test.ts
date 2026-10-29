import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { detectProject, parseThemeCss, stripComments } from './detect.ts';

const made: string[] = [];

/** A throwaway project folder with the given files (path → contents). */
async function project(files: Record<string, string | object>): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-detect-'));
  made.push(dir);
  for (const [rel, body] of Object.entries(files)) {
    const file = path.join(dir, rel);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, typeof body === 'string' ? body : JSON.stringify(body));
  }
  return dir;
}

afterEach(async () => {
  for (const dir of made.splice(0)) await fs.rm(dir, { recursive: true, force: true });
});

describe('detectProject', () => {
  it('reads the UI framework from package.json', async () => {
    const cases: [object, string][] = [
      [{ dependencies: { react: '^19.0.0' } }, 'react'],
      [{ dependencies: { next: '15.0.0', react: '19' } }, 'react'],
      [{ dependencies: { vue: '^3.4.0' } }, 'vue'],
      [{ dependencies: { '@angular/core': '^21.0.0' } }, 'angular'],
      [{ devDependencies: { '@sveltejs/kit': '^2.0.0', svelte: '^5' } }, 'svelte'],
      [{ dependencies: { lodash: '4' } }, 'html'],
    ];
    for (const [pkg, framework] of cases) {
      expect((await detectProject(await project({ 'package.json': pkg }))).framework).toBe(framework);
    }
  });

  it('finds package.json in a parent folder', async () => {
    const dir = await project({ 'package.json': { dependencies: { vue: '3' } }, 'src/app/x.txt': '' });
    const info = await detectProject(path.join(dir, 'src/app'));
    expect(info).toMatchObject({ root: dir, framework: 'vue' });
  });

  it('says so when there is no project to read', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-empty-'));
    made.push(dir);
    // mkdtemp lives under the OS temp folder, which has no package.json above it.
    const info = await detectProject(dir);
    expect(info).toMatchObject({ root: null, framework: 'unknown', css: 'none' });
  });

  it('detects Tailwind 4 and reads its @theme from CSS', async () => {
    const dir = await project({
      'package.json': { dependencies: { react: '19' }, devDependencies: { tailwindcss: '^4.1.0' } },
      'src/index.css': `@import "tailwindcss";
        @theme {
          --spacing: 0.3rem;
          --text-sm: 13px;
          --text-sm--line-height: 1.4;
          --text-hero: 4rem;
          --breakpoint-md: 50rem;
          --color-brand: #f00;
        }`,
    });
    const info = await detectProject(dir);
    expect(info.css).toBe('tailwind');
    expect(info.tailwind).toEqual({
      version: 4,
      spacing: 4.8,
      text: { sm: 13, hero: 64 },
      breakpoints: { md: 800 },
    });
    expect(info.notes.join(' ')).toContain('src/index.css');
  });

  it('prefers the installed Tailwind version over the declared range', async () => {
    const dir = await project({
      'package.json': { devDependencies: { tailwindcss: 'latest' } },
      'node_modules/tailwindcss/package.json': { version: '3.4.17' },
    });
    expect((await detectProject(dir)).tailwind?.version).toBe(3);
  });

  it('treats a tailwind.config with no package as Tailwind 3 and says its custom values are not read', async () => {
    const dir = await project({ 'package.json': {}, 'tailwind.config.js': 'module.exports = {}' });
    const info = await detectProject(dir);
    expect(info.tailwind).toEqual({ version: 3 });
    expect(info.notes.join(' ')).toMatch(/tailwind\.config\.js aren't read/);
  });

  it('detects Bootstrap when there is no Tailwind', async () => {
    const dir = await project({ 'package.json': { dependencies: { bootstrap: '^5.3.0' } } });
    expect((await detectProject(dir)).css).toBe('bootstrap');
  });

  it('skips node_modules and build output when looking for @theme', async () => {
    const dir = await project({
      'package.json': { devDependencies: { '@tailwindcss/vite': '^4.0.0' } },
      'node_modules/lib/theme.css': '@theme { --spacing: 10px; }',
      'dist/app.css': '@theme { --spacing: 10px; }',
    });
    const info = await detectProject(dir);
    expect(info.tailwind).toEqual({ version: 4 });
  });
});

describe('stripComments', () => {
  it('removes comments in one pass, including an unterminated one', () => {
    expect(stripComments('a/* x */b/*/c*/d')).toBe('abd');
    expect(stripComments('a /* never closed')).toBe('a ');
    const t = Date.now();
    stripComments('/*'.repeat(100_000));
    expect(Date.now() - t).toBeLessThan(200);
  });
});

describe('parseThemeCss', () => {
  it('reads past nested blocks such as @keyframes', () => {
    expect(
      parseThemeCss(`@theme {
        --text-sm: 13px;
        @keyframes spin { to { transform: rotate(360deg); } }
        --spacing: 5px;
      }`),
    ).toEqual({ text: { sm: 13 }, spacing: 5 });
  });

  it('reads plain lengths and skips calc(), var() and comments', () => {
    expect(
      parseThemeCss(`
        /* @theme { --spacing: 99px; } */
        @theme inline {
          --spacing: calc(1rem / 4);
          --text-lg: var(--size);
          --text-xl: 22px;
        }`),
    ).toEqual({ text: { xl: 22 } });
  });
});
