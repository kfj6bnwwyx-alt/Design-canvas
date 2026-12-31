import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UNKNOWN_PROJECT } from '../src/shared/project.ts';
import { buildContext, contextCache, mediaWidths, readTokens, themeSwitch, tokenFiles } from './context.ts';
import { detectProject } from './detect.ts';
import { MAX_OWN_FILE } from './ownFile.ts';

const made: string[] = [];
async function project(files: Record<string, string>): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-context-'));
  made.push(dir);
  for (const [rel, body] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(dir, rel)), { recursive: true });
    await fs.writeFile(path.join(dir, rel), body);
  }
  return dir;
}
afterEach(async () => {
  for (const d of made.splice(0)) await fs.rm(d, { recursive: true, force: true });
});

describe('tailwind config', () => {
  it('passes over one too large to read, and over CSS that is', async () => {
    const dir = await project({
      'package.json': '{"devDependencies":{"tailwindcss":"^3.4.0"}}',
      'tailwind.config.js': '',
      'src/huge.css': '',
    });
    await fs.truncate(path.join(dir, 'tailwind.config.js'), MAX_OWN_FILE + 1);
    await fs.truncate(path.join(dir, 'src', 'huge.css'), MAX_OWN_FILE + 1);
    expect((await buildContext(await detectProject(dir))).theme).toBeNull();
  });

  it("doesn't follow a link for it out of the project", async () => {
    const dir = await project({ 'package.json': '{"devDependencies":{"tailwindcss":"^3.4.0"}}' });
    const outside = await project({ 'theirs.js': "module.exports = { darkMode: 'class' };" });
    await fs.symlink(path.join(outside, 'theirs.js'), path.join(dir, 'tailwind.config.js'));
    expect((await buildContext(await detectProject(dir))).theme).toBeNull();
  });

  it('reads it when it is really here', async () => {
    const dir = await project({
      'package.json': '{"devDependencies":{"tailwindcss":"^3.4.0"}}',
      'tailwind.config.js': "module.exports = { darkMode: 'class' };",
    });
    expect((await buildContext(await detectProject(dir))).theme).toEqual({ kind: 'class', className: 'dark' });
  });
});

describe('readTokens', () => {
  it('reads custom properties from :root, html and @theme', () => {
    expect(
      readTokens(`:root { --brand: #0a66c2; --radius: 8px }
        .card { --local: 1px; }
        @theme { --text-hero: 4rem; }
        html { --gutter: 16px; }`),
    ).toEqual({ '--brand': '#0a66c2', '--radius': '8px', '--text-hero': '4rem', '--gutter': '16px' });
  });
});

describe('readTokens by the inspector’s rule', () => {
  it('takes a selector list that names the root', () => {
    expect(
      Object.keys(
        readTokens(
          ':root, [data-theme=light] { --a: 1 } :root, :host { --b: 2 } html, body { --c: 3 } body { --d: 4 }',
        ),
      ),
    ).toEqual(['--a', '--b', '--c']);
  });

  it('leaves out a theme’s own rule, a nested rule, and anything inside a media query', () => {
    expect(
      readTokens(
        '.dark { --a: 1 } :root.dark { --b: 2 } [data-theme=dark] { --c: 3 } :root { --d: 4; .x { --e: 5 } } @media (min-width: 1px) { :root { --f: 6 } }',
      ),
    ).toEqual({ '--d': '4' });
  });

  it('looks inside a layer, @supports and a container query, as Tailwind 4 writes its theme', () => {
    expect(
      readTokens(
        '@layer theme { :root, :host { --x: 1 } } @supports (a: b) { html { --y: 2 } } @theme inline { --z: 3 }',
      ),
    ).toEqual({ '--x': '1', '--y': '2', '--z': '3' });
  });

  it('keeps the last text a token is declared with, as the inspector does', () => {
    expect(readTokens(':root { --a: red } html { --a: var(--blue) } .dark { --a: black }')).toEqual({
      '--a': 'var(--blue)',
    });
  });

  it('is not slowed down by a statement before a rule or a huge run of nothing', () => {
    expect(readTokens('@import "x.css"; @layer a, b; :root { --a: 1 }')).toEqual({ '--a': '1' });
    expect(Object.keys(readTokens(`${'a{}'.repeat(30000)}:root { --a: 1 }`))).toEqual([]);
  });
});

describe('the tokens of several sheets', () => {
  it('are the first so many named, each with its last value anywhere', async () => {
    const names = Array.from({ length: 299 }, (_, i) => `--n${i}:0`).join(';');
    const dir = await project({
      'package.json': '{}',
      'a.css': `:root { --a: 1; ${names} }`,
      'b.css': ':root { --late: 1; --a: 2 }',
    });
    const { tokens } = await contextCache(dir)();
    expect([Object.keys(tokens).length, tokens['--a'], '--late' in tokens]).toEqual([300, '2', false]);
  });
});

describe('tokenFiles', () => {
  it('names each file that declares a token, in order, and no file for a class’s own property', async () => {
    expect(
      await tokenFiles([
        { file: 'src/base.css', css: ':root { --brand: red; --gap: 4px }' },
        { file: 'src/theme.css', css: '@theme { --brand: blue } .card { --local: 1px }' },
        { file: 'src/none.css', css: '.a { color: red }' },
      ]),
    ).toEqual({ '--brand': ['src/base.css', 'src/theme.css'], '--gap': ['src/base.css'] });
  });

  it('names a file for a token declared only in a selector list, and none for one only inside a media query', async () => {
    expect(
      await tokenFiles([
        { file: 'a.css', css: ':root, [data-theme=light] { --brand: red }' },
        { file: 'b.css', css: '@media (min-width: 1px) { :root { --wide: 1px } }' },
      ]),
    ).toEqual({ '--brand': ['a.css'] });
  });

  it('names a file whose body rule declares a token, and leaves the project’s root values alone', async () => {
    const css = 'body { --x: 1px } body.night { --x: 2px; --y: 3px } body .card { --z: 4px }';
    expect(await tokenFiles([{ file: 'a.css', css }])).toEqual({ '--x': ['a.css'], '--y': ['a.css'] });
    expect(readTokens(css)).toEqual({});
  });

  it('keeps ten files at most for one token', async () => {
    const files = Array.from({ length: 12 }, (_, i) => ({ file: `f${i}.css`, css: ':root { --x: 1 }' }));
    expect((await tokenFiles(files))['--x']).toHaveLength(10);
  });
});

describe('buildContext tokens', () => {
  it('says where each token is declared, relative to the project', async () => {
    const dir = await project({ 'package.json': '{}', 'src/style.css': ':root { --brand: #0a66c2 }' });
    const ctx = await buildContext(await detectProject(dir));
    expect(ctx.tokenFiles).toEqual({ '--brand': ['src/style.css'] });
  });
});

describe('themeSwitch', () => {
  const tw = { ...UNKNOWN_PROJECT, css: 'tailwind' as const, tailwind: { version: 4 as const } };
  it('finds a class switch, an attribute switch, or only the media query', () => {
    expect(themeSwitch('.dark body { color: white }', '', '', UNKNOWN_PROJECT)).toEqual({
      kind: 'class',
      className: 'dark',
    });
    expect(themeSwitch('@custom-variant dark (&:where(.dark, .dark *));', '', '', tw)).toEqual({
      kind: 'class',
      className: 'dark',
    });
    expect(themeSwitch('', '', "module.exports = { darkMode: 'class' }", tw)).toEqual({
      kind: 'class',
      className: 'dark',
    });
    expect(themeSwitch('[data-theme="dim"] { } [data-theme=dark] {}', '', '', UNKNOWN_PROJECT)).toEqual({
      kind: 'attribute',
      name: 'data-theme',
      values: ['dim', 'dark'],
    });
    expect(themeSwitch('@media (prefers-color-scheme: dark) { body {} }', '', '', UNKNOWN_PROJECT)).toEqual({
      kind: 'media',
    });
    expect(themeSwitch('body { color: red }', '', '', UNKNOWN_PROJECT)).toBeNull();
  });
  it("recognises Bootstrap 5.3's data-bs-theme", () => {
    const bs = { ...UNKNOWN_PROJECT, css: 'bootstrap' as const };
    expect(themeSwitch('', '{"dependencies":{"bootstrap":"^5.3.3"}}', '', bs)).toEqual({
      kind: 'attribute',
      name: 'data-bs-theme',
      values: ['light', 'dark'],
    });
  });
});

describe('buildContext', () => {
  it('gathers components, docs, tokens, breakpoints and the theme switch from files', async () => {
    const dir = await project({
      'package.json': '{"devDependencies":{"tailwindcss":"^4.1.0"}}',
      'CLAUDE.md': '#',
      'docs/design-system.md': '#',
      'docs/notes.md': '#',
      'src/components/OrderCard.tsx': '',
      'src/components/order-card.test.tsx': '',
      'src/app/settings.component.ts': '',
      'src/lib/format.ts': '',
      'src/main.tsx': '',
      'src/index.css': '@theme { --breakpoint-md: 50rem; --color-brand: #f00; } .dark body { }',
    });
    const ctx = await buildContext(await detectProject(dir));
    expect(ctx.components).toEqual(
      expect.arrayContaining([
        { name: 'OrderCard', file: 'src/components/OrderCard.tsx' },
        { name: 'Settings', file: 'src/app/settings.component.ts' },
      ]),
    );
    expect(ctx.components).toHaveLength(2);
    expect(ctx.docs).toEqual(['CLAUDE.md', 'docs/design-system.md']);
    expect(ctx.tokens['--color-brand']).toBe('#f00');
    expect(ctx.breakpoints).toMatchObject({ md: 800, lg: 1024 });
    expect(ctx.theme).toEqual({ kind: 'class', className: 'dark' });
  });
});

describe('Angular components', () => {
  it('are found by their @Component decorator, since Angular 20 files carry no .component suffix', async () => {
    const dir = await project({
      'package.json': '{"dependencies":{"@angular/core":"^21.0.0"}}',
      'src/app/card-list.ts':
        "import { Component } from '@angular/core';\n@Component({ selector: 'app-card-list', template: '' })\nexport class CardList {}",
      'src/app/app.ts': "@Component({ selector: 'app-root', template: '' })\nexport class App {}",
      'src/app/legacy.component.ts': '',
      'src/app/format.ts': 'export const format = (s: string) => s;',
      'src/app/app.config.ts': '@Component({}) export class NotOne {}',
      'src/main.ts': '@Component({}) export class Boot {}',
    });
    const ctx = await buildContext(await detectProject(dir));
    expect(ctx.components).toEqual(
      expect.arrayContaining([
        { name: 'CardList', file: 'src/app/card-list.ts' },
        { name: 'App', file: 'src/app/app.ts' },
        { name: 'Legacy', file: 'src/app/legacy.component.ts' },
      ]),
    );
    expect(ctx.components).toHaveLength(3);
  });

  it('are not looked for in a project that is not Angular', async () => {
    const dir = await project({
      'package.json': '{"dependencies":{"react":"^19.0.0"}}',
      'src/card-list.ts': '@Component({}) export class CardList {}',
    });
    expect((await buildContext(await detectProject(dir))).components).toEqual([]);
  });
});

describe('a folder with no package.json', () => {
  const PAGE = '<!doctype html><title>x</title><link rel="stylesheet" href="site.css">';
  const SITE =
    ':root { --ink: #111; --gap: 8px; }\n@media (min-width: 768px) { p { margin: 0 } }\n@media (max-width: 40em) { p { margin: 1px } }';

  it('is a project folder: tokens and breakpoints come from its own stylesheets', async () => {
    const dir = await project({ 'index.html': PAGE, 'site.css': SITE });
    const ctx = await contextCache(dir)();
    expect(ctx.tokens).toEqual({ '--ink': '#111', '--gap': '8px' });
    expect(ctx.tokenFiles['--ink']).toEqual(['site.css']);
    expect(ctx.breakpoints).toEqual({ '640px': 640, '768px': 768 });
    expect(ctx.folder).toEqual({ detected: false, canvasFiles: '.canvas/' });
    expect(ctx.gaps.join('\n')).not.toMatch(/No project folder/);
    expect(ctx.gaps.join('\n')).toMatch(/No package\.json/);
    expect(ctx.gaps.join('\n')).toMatch(/plain CSS values/);
  });

  it('never gives an absolute path', async () => {
    const dir = await project({ 'index.html': PAGE, 'site.css': SITE });
    const text = JSON.stringify(await contextCache(dir)());
    expect(text).not.toContain(dir);
    expect(text).not.toContain(os.tmpdir());
  });

  it('says nothing is kept when the canvas keeps nothing in the folder', async () => {
    const dir = await project({ 'index.html': PAGE });
    const ctx = await contextCache(dir, false)();
    expect(ctx.folder).toEqual({ detected: false, canvasFiles: null });
    expect(ctx.gaps.join('\n')).toMatch(/home or root folder/);
    expect(ctx.gaps.join('\n')).not.toMatch(/No project folder/);
  });

  it('has the project root as "." and the canvas files in .canvas/ when a package.json is found', async () => {
    const dir = await project({ 'package.json': '{}' });
    const ctx = await contextCache(dir)();
    expect(ctx.project.root).toBe('.');
    expect(ctx.folder).toEqual({ detected: true, canvasFiles: '.canvas/' });
    expect(ctx.gaps.join('\n')).not.toMatch(/No package\.json/);
  });

  it('keeps "no project folder" for a context built with no folder at all', async () => {
    const ctx = await buildContext(UNKNOWN_PROJECT);
    expect(ctx.folder).toEqual({ detected: false, canvasFiles: null });
    expect(ctx.gaps.join('\n')).toMatch(/No project folder was given/);
  });

  it('puts no path in what detection says', async () => {
    const dir = await project({ 'index.html': PAGE });
    const info = await detectProject(dir);
    expect(info.notes.join('\n')).not.toContain(dir);
    expect(info.notes.join('\n')).toMatch(/No package\.json/);
  });
});

describe('mediaWidths', () => {
  it('reads min and max widths in px, em and rem, each once, in order', () => {
    expect(
      mediaWidths(
        '@media (min-width:600px){} @media screen and (max-width: 48em) and (min-width:600px){} @media (width >= 30rem){} @media (min-height: 500px){}',
      ),
    ).toEqual([480, 600, 768]);
  });
  it('stops at a few', () => {
    const css = Array.from({ length: 30 }, (_, i) => `@media (min-width: ${300 + i * 10}px){}`).join('');
    expect(mediaWidths(css)).toHaveLength(12);
  });
});

describe('what looks generated', () => {
  it('is said in the project notes, for the files named and the folders there', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-context-made-'));
    try {
      await fs.mkdir(path.join(root, 'dist'));
      await fs.mkdir(path.join(root, 'css'));
      await fs.writeFile(path.join(root, 'dist/app.css'), '');
      await fs.writeFile(path.join(root, 'css/theme.css'), ':root { --brand: red }');
      await fs.writeFile(path.join(root, 'css/theme.scss'), '');
      const ctx = await buildContext({ root, framework: 'html', css: 'none', notes: ['A page.'] }, root);
      expect(ctx.generated?.folders).toHaveProperty('dist');
      expect(ctx.generated?.files).toHaveProperty(['css/theme.css']);
      expect(ctx.project.notes[0]).toBe('A page.');
      expect(ctx.project.notes.join('\n')).toMatch(/dist \(a build folder[\s\S]*css\/theme\.css \(looks made from/);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});

describe('contextCache, when the code changes', () => {
  it('looks again at the next question where a file changed while it looked, once, and gives the new answer', async () => {
    const dir = await project({ 'package.json': '{}', 'a.css': ':root { --a: 1px }' });
    let heard = 0;
    const ask = contextCache(dir, true, () => heard);
    const during = ask();
    await fs.writeFile(path.join(dir, 'a.css'), ':root { --a: 2px }');
    heard++;
    const [after, beside] = [ask(), ask()];
    expect(after).not.toBe(during);
    expect(beside).toBe(after);
    expect((await after).tokens).toEqual({ '--a': '2px' });
    // Nothing changed since, so it is kept.
    expect(ask()).toBe(after);
  });
});

describe('a folder read in another order', () => {
  it('gives the same answer, whatever order the disk names its files in', async () => {
    const files = Object.fromEntries(['a', 'b', 'c'].map((n) => [`css/${n}.css`, `:root { --x: ${n}; --${n}: 1 }`]));
    const dir = await project({ 'package.json': '{}', ...files, 'docs/ui-b.md': '', 'docs/ui-a.md': '' });
    const first = await contextCache(dir)();
    const readdir = fs.readdir.bind(fs) as (...asked: unknown[]) => Promise<unknown[]>;
    const spy = vi
      .spyOn(fs, 'readdir')
      .mockImplementation((async (...asked: unknown[]) =>
        (await readdir(...asked)).reverse()) as unknown as typeof fs.readdir);
    try {
      expect(JSON.stringify(await contextCache(dir)())).toBe(JSON.stringify(first));
    } finally {
      spy.mockRestore();
    }
    expect(first.tokens['--x']).toBe('c');
  });
});

describe('contextCache styles', () => {
  it('reads the sheets once for as long as the context is kept', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-styles-'));
    try {
      await fs.writeFile(path.join(dir, 'a.css'), ':root { --a: 1px }');
      const cache = contextCache(dir);
      const first = await cache.styles(dir);
      expect(first.map((s) => s.file)).toEqual(['a.css']);
      expect(await cache.styles(dir)).toBe(first);
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(Date.now() + 6000);
      expect(await cache.styles(dir)).not.toBe(first);
    } finally {
      vi.useRealTimers();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
