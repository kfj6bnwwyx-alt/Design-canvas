import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { detectTailwind } from './tailwind.ts';

describe('detectTailwind: whether the palette is whole', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'palette-'));
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));
  const put = (name: string, text: string) => fs.writeFile(path.join(dir, name), text);
  const detect = async (version: string) =>
    (await detectTailwind(dir, { tailwindcss: version }))?.tailwind.paletteRead === true;

  it('reads a Tailwind 4 project whose theme is in its own stylesheet as whole', async () => {
    await put('app.css', '@import "tailwindcss";\n@theme { --color-brand: #f00; }');
    expect(await detect('^4.0.0')).toBe(true);
  });

  it('does not for one with a plugin, a package theme, or no stylesheet found', async () => {
    expect(await detect('^4.0.0')).toBe(false);
    await put('app.css', '@import "tailwindcss";\n@plugin "daisyui";');
    expect(await detect('^4.0.0')).toBe(false);
    await put('app.css', '@import "tailwindcss";\n@import "@acme/ui/theme.css";');
    expect(await detect('^4.0.0')).toBe(false);
  });

  it('reads a Tailwind 3 config with its colours written out as whole, and one with a plugin as not', async () => {
    await put('tailwind.config.js', 'module.exports = { theme: { extend: { colors: { brand: "#f00" } } } }');
    const found = await detectTailwind(dir, { tailwindcss: '^3.4.0' });
    expect(found?.tailwind).toMatchObject({ version: 3, colors: ['brand'], paletteRead: true });
    await put('tailwind.config.js', 'module.exports = { plugins: [require("daisyui")] }');
    expect(await detect('^3.4.0')).toBe(false);
  });

  it('does not for Tailwind 3 with no config found: it may live somewhere the reader did not look', async () => {
    expect(await detect('^3.4.0')).toBe(false);
  });
});

describe('detectTailwind: a theme over several sheets', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'theme-order-'));
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));
  const put = (name: string, text: string) => fs.writeFile(path.join(dir, name), text);
  const theme = async () => (await detectTailwind(dir, { tailwindcss: '^4.0.0' }))?.tailwind;

  it('applies a reset in import order, whatever the files are called', async () => {
    await put('z-base.css', '@theme { --spacing-gutter: 40px; --color-old: red; }');
    await put('a-reset.css', '@theme { --spacing-gutter: initial; --color-*: initial; --color-brand: blue; }');
    await put('main.css', '@import "tailwindcss"; @import "./z-base.css"; @import "./a-reset.css";');
    const reset = await theme();
    expect(reset).toMatchObject({ colors: ['brand'], removed: ['color-*'] });
    expect(reset?.spacingTokens ?? []).toEqual([]);
    await put('main.css', '@import "tailwindcss"; @import "./a-reset.css"; @import "./z-base.css";');
    const other = await theme();
    expect(other).toMatchObject({ spacingTokens: ['gutter'], colors: ['brand', 'old'], removed: ['color-*'] });
  });

  it('starts at the sheet that imports the one with Tailwind, whose own theme comes last', async () => {
    await put('a.css', '@import "./tw.css"; @theme { --radius-card: initial; }');
    await put('tw.css', '@import "tailwindcss"; @theme { --radius-card: 9px; }');
    expect((await theme())?.radius).toBeUndefined();
  });

  it('has Tailwind’s own names again when Tailwind is imported after the reset', async () => {
    await put('reset.css', '@theme { --color-*: initial; }');
    await put('main.css', '@import "./reset.css"; @import "tailwindcss";');
    expect((await theme())?.removed).toBeUndefined();
  });

  it('keeps apart two Tailwind entries, and a sheet nothing imports from both', async () => {
    await put('one.css', '@import "tailwindcss"; @theme { --color-one: red; }');
    await put('two.css', '@import "tailwindcss"; @theme { --color-*: initial; --color-two: red; }');
    expect(await theme()).toMatchObject({ colors: ['one', 'two'] });
    expect((await theme())?.removed).toBeUndefined();
    await put('two.css', '@theme { --color-*: initial; --color-two: red; }');
    expect((await theme())?.colors?.sort()).toEqual(['one', 'two']);
    expect((await theme())?.removed).toBeUndefined();
  });

  it('survives sheets that import each other', async () => {
    await put('a.css', '@import "tailwindcss"; @import "./b.css"; @theme { --color-a: red; }');
    await put('b.css', '@import "./a.css"; @theme { --color-b: red; }');
    expect((await theme())?.colors?.sort()).toEqual(['a', 'b']);
  });
});
