import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { UNKNOWN_PROJECT } from '../src/shared/project.ts';
import { buildContext, readTokens, themeSwitch, tokenFiles } from './context.ts';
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

describe('tokenFiles', () => {
  it('names each file that declares a token, in order, and no file for a class’s own property', () => {
    expect(
      tokenFiles([
        { file: 'src/base.css', css: ':root { --brand: red; --gap: 4px }' },
        { file: 'src/theme.css', css: '@theme { --brand: blue } .card { --local: 1px }' },
        { file: 'src/none.css', css: '.a { color: red }' },
      ]),
    ).toEqual({ '--brand': ['src/base.css', 'src/theme.css'], '--gap': ['src/base.css'] });
  });

  it('keeps ten files at most for one token', () => {
    const files = Array.from({ length: 12 }, (_, i) => ({ file: `f${i}.css`, css: ':root { --x: 1 }' }));
    expect(tokenFiles(files)['--x']).toHaveLength(10);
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
