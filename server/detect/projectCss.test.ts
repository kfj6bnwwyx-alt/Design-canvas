import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { projectCss } from './projectCss.ts';

describe('projectCss', () => {
  let root: string;
  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'css-'));
  });
  afterEach(() => fs.rm(root, { recursive: true, force: true }));
  const put = async (rel: string, text = 'a{}') => {
    await fs.mkdir(path.dirname(path.join(root, rel)), { recursive: true });
    await fs.writeFile(path.join(root, rel), text);
  };
  const found = async () => (await projectCss(root)).map((f) => path.relative(root, f)).sort();

  it('finds stylesheets by extension in the usual folders, and nothing else', async () => {
    await put('src/a.css');
    await put('src/b.pcss');
    await put('styles/c.postcss');
    await put('src/d.scss');
    await put('src/e.css.map');
    expect(await found()).toEqual(['src/a.css', 'src/b.pcss', 'styles/c.postcss']);
  });

  it('leaves out installed packages, build output and dot folders', async () => {
    await put('src/node_modules/x/a.css');
    await put('src/dist/a.css');
    await put('src/.cache/a.css');
    await put('src/ok.css');
    expect(await found()).toEqual(['src/ok.css']);
  });

  it('skips a file over 512 KiB, so a huge generated sheet is never read', async () => {
    await put('src/big.css', 'a'.repeat(512 * 1024 + 1));
    await put('src/edge.css', 'a'.repeat(512 * 1024));
    expect(await found()).toEqual(['src/edge.css']);
  });

  it('looks one level into the project folder itself, and five into the usual ones', async () => {
    await put('top.css');
    await put('other/deep.css');
    await put('other/more/deeper.css');
    await put('src/a/b/c/d/e.css');
    await put('src/a/b/c/d/e/f.css');
    await put('src/a/b/c/d/e/g/h.css');
    expect(await found()).toEqual(['other/deep.css', 'src/a/b/c/d/e.css', 'src/a/b/c/d/e/f.css', 'top.css']);
  });

  it('lists a file once though two of the folders reach it', async () => {
    await put('src/a.css');
    expect(await projectCss(root)).toHaveLength(1);
  });

  it('stops at 300 files', async () => {
    await Promise.all(Array.from({ length: 320 }, (_, i) => put(`src/f${i}.css`)));
    expect(await projectCss(root)).toHaveLength(300);
  });

  it('answers with nothing for a folder that is not there', async () => {
    expect(await projectCss(path.join(root, 'missing'))).toEqual([]);
  });
});
