import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cpuNow, NO_CLOCK_LIMIT } from '../scripts/cpuTime.ts';
import { declaredTokens } from './declaredTokens.ts';

// The timing tests are CPU-bound: the clock's limit would only fail them on a busy machine.
vi.setConfig({ testTimeout: NO_CLOCK_LIMIT });

let root = '';
const write = async (file: string, css: string) => {
  await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
  await fs.writeFile(path.join(root, file), css);
};

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-declared-'));
});
afterEach(() => fs.rm(root, { recursive: true, force: true }));

describe('declaredTokens', () => {
  it.each([
    ['@theme', '@theme { --clay: #c96442; }'],
    [':root', ':root { --clay: #c96442; }'],
    ['html', 'html { --clay: #c96442 !important; }'],
    ['a layer', '@layer base { :root { --clay: #c96442 } }'],
  ])('finds one in %s, with its file and value', async (_where, css) => {
    await write('src/app.css', css);
    expect(await declaredTokens(root, '--clay')).toEqual([{ file: 'src/app.css', value: '#c96442' }]);
  });

  it('leaves out a comment and another name', async () => {
    await write('src/app.css', '/* :root { --clay: #333; } */ :root { --clay-dark: #444; } .a { --claym: 1px }');
    expect(await declaredTokens(root, '--clay')).toEqual([]);
  });

  // Not the root's own, so no check goes by it; but the name is taken (a new :root value would sit under it).
  it.each([
    ['a theme', '.dark { --clay: #111; }', '.dark'],
    ['part of the page', '.card { --clay: #111 }', '.card'],
    ['the body', 'body { --clay: #111 }', 'body'],
    ['a media query', '@media (min-width: 1px) { :root { --clay: #111 } }', '@media (min-width: 1px)'],
    ['a rule nested in the root', ':root { .card { --clay: #111 } }', '.card'],
    ['@theme inline', '@theme inline { --clay: #111; }', '@theme inline'],
  ])('says where else the name is declared: %s', async (_what, css, where) => {
    await write('src/app.css', css);
    expect(await declaredTokens(root, '--clay')).toEqual([{ file: 'src/app.css', value: '#111', where }]);
  });

  it('says both the root’s and another declaration of one file', async () => {
    await write('src/app.css', ':root { --clay: red } .dark { --clay: blue }');
    expect(await declaredTokens(root, '--clay')).toEqual([
      { file: 'src/app.css', value: 'red' },
      { file: 'src/app.css', value: 'blue', where: '.dark' },
    ]);
  });

  it('takes !important off, however it is spaced', async () => {
    await write('src/app.css', ':root { --clay: red   !IMPORTANT ; }');
    expect(await declaredTokens(root, '--clay')).toEqual([{ file: 'src/app.css', value: 'red' }]);
  });

  it('reads afresh each time, and says each file', async () => {
    await write('src/app.css', ':root {}');
    expect(await declaredTokens(root, '--clay')).toEqual([]);
    await write('src/app.css', ':root { --clay: red; }');
    await write('styles/theme.css', '@theme { --clay: blue; }');
    expect(await declaredTokens(root, '--clay')).toEqual([
      { file: 'src/app.css', value: 'red' },
      { file: 'styles/theme.css', value: 'blue' },
    ]);
  });
});

// The largest sheet the canvas reads is 512 KB, and the server answers nothing else while one is read.
describe('what reading a hostile sheet costs', () => {
  const SIZE = 512 * 1024;
  it.each([
    ['spaces before !important', `:root { --clay: a${' '.repeat(SIZE - 40)}b !important; }`],
    ['a run of dashes', `:root { ${'-'.repeat(SIZE - 10)} }`],
    ['spaces inside another rule', `.dark { --clay: a${' '.repeat(SIZE - 40)}b !important; }`],
    ['a run of dashes outside the root', `.dark { ${'-'.repeat(SIZE - 10)} }`],
    ['open braces', '{'.repeat(SIZE)],
    ['open rules', '.a {'.repeat(SIZE / 4)],
    ['empty rules', 'a{}'.repeat(SIZE / 3)],
    ['statements with no rule', 'a;'.repeat(SIZE / 2)],
  ])('%s: under a second and a half', async (_what, css) => {
    const styles = async () => [{ file: 'a.css', css }];
    const start = cpuNow();
    await declaredTokens(root, '--clay', styles);
    expect(cpuNow() - start).toBeLessThan(1500);
  });
});
