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
