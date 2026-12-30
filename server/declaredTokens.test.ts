import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { declaredTokens } from './declaredTokens.ts';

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
    ['@theme inline', '@theme inline { --clay: #c96442; }'],
    [':root', ':root { --clay: #c96442; }'],
    ['html', 'html { --clay: #c96442 !important; }'],
    ['a layer', '@layer base { :root { --clay: #c96442 } }'],
  ])('finds one in %s, with its file and value', async (_where, css) => {
    await write('src/app.css', css);
    expect(await declaredTokens(root, '--clay')).toEqual([{ file: 'src/app.css', value: '#c96442' }]);
  });

  it('leaves out a theme, a media query, a comment and another name', async () => {
    await write(
      'src/app.css',
      `.dark { --clay: #111; }
       @media (min-width: 1px) { :root { --clay: #222; } }
       /* :root { --clay: #333; } */
       :root { --clay-dark: #444; }`,
    );
    expect(await declaredTokens(root, '--clay')).toEqual([]);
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
