import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { detectLoose, linksBootstrap, tailwindVersionInCss } from './loose.ts';

describe('tailwindVersionInCss', () => {
  it('tells 4 from 3 and from neither', () => {
    expect(tailwindVersionInCss('@import "tailwindcss";')).toBe(4);
    expect(tailwindVersionInCss("@import url('tailwindcss/theme.css');")).toBe(4);
    expect(tailwindVersionInCss(':root{} @theme { --color-x: red }')).toBe(4);
    expect(tailwindVersionInCss('@tailwind base;\n@tailwind utilities;')).toBe(3);
    expect(tailwindVersionInCss('body { color: red }')).toBeNull();
  });

  it('is not fooled by a lookalike name or a directive that only starts like one', () => {
    expect(tailwindVersionInCss('@import "tailwindcss-animate-x";')).toBeNull();
    expect(tailwindVersionInCss('@themed { }')).toBeNull();
    expect(tailwindVersionInCss('@tailwind screens;')).toBeNull();
  });

  it('prefers 4 when both show', () => {
    expect(tailwindVersionInCss('@tailwind base; @theme { }')).toBe(4);
  });
});

describe('linksBootstrap', () => {
  it('finds a stylesheet link whatever its quotes, case or other attributes', () => {
    expect(linksBootstrap('<link rel="stylesheet" href="https://cdn/bootstrap.min.css">')).toBe(true);
    expect(linksBootstrap("<LINK HREF='/css/bootstrap.css' rel=stylesheet>")).toBe(true);
  });

  it('ignores a script, a plain mention and a non-CSS href', () => {
    expect(linksBootstrap('<script src="bootstrap.js"></script>')).toBe(false);
    expect(linksBootstrap('<p>we use bootstrap.css here</p>')).toBe(false);
    expect(linksBootstrap('<link rel="icon" href="bootstrap.png">')).toBe(false);
  });
});

describe('detectLoose', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'loose-'));
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));
  const put = (name: string, text: string) => fs.writeFile(path.join(dir, name), text);

  it('finds nothing in an empty folder', async () => {
    expect(await detectLoose(dir)).toBeNull();
  });

  it('reads Tailwind 4 from a stylesheet', async () => {
    await put('app.css', '@import "tailwindcss";');
    expect((await detectLoose(dir))?.deps).toEqual({ tailwindcss: '^4' });
  });

  it('takes a JS config alone as Tailwind 3', async () => {
    await put('tailwind.config.js', 'module.exports = {}');
    expect((await detectLoose(dir))?.deps).toEqual({ tailwindcss: '^3' });
  });

  it('lets the stylesheet say 4 over a config that suggests 3', async () => {
    await put('tailwind.config.js', 'module.exports = {}');
    await put('app.css', '@theme { --spacing: 4px }');
    expect((await detectLoose(dir))?.deps).toEqual({ tailwindcss: '^4' });
  });

  it('finds Bootstrap linked from the index page, and ignores other pages', async () => {
    await put('about.html', '<link rel="stylesheet" href="bootstrap.min.css">');
    expect(await detectLoose(dir)).toBeNull();
    await put('index.html', '<link rel="stylesheet" href="bootstrap.min.css">');
    expect((await detectLoose(dir))?.deps).toEqual({ bootstrap: '*' });
  });
});
