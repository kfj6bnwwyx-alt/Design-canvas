import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { detectTailwind } from './tailwind.ts';
import { styleBlocks, themeParts } from './themeSources.ts';

describe('themeParts', () => {
  it('keeps imports, code and theme blocks, comments and strings aside', () => {
    const css = `@import "tailwindcss";/* @theme { --color-no: #000 } */
.a { content: "}"; }
@theme { --color-a: #111; /* } */ --font-x: "}"; @keyframes k { to { opacity: 0 } } --color-b: #222; }
.b { color: red }`;
    const parts = themeParts(css);
    expect(parts).toContain('@import "tailwindcss";');
    expect(parts).toContain('--color-b: #222; }');
    expect(parts).not.toContain('color-no');
    expect(parts).not.toContain('.b');
  });
});

describe('styleBlocks', () => {
  it('gives what each style holds', () => {
    expect(styleBlocks('<p/><style scoped>a{}</style><STYLE lang="css">b{}</style ><style>c')).toEqual(['a{}', 'b{}']);
  });
});

describe('a theme outside the ordinary sheets', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sources-'));
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));
  const put = async (name: string, text: string) => {
    await fs.mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await fs.writeFile(path.join(dir, name), text);
  };
  const detect = async () => detectTailwind(dir, { tailwindcss: '^4' });

  it('reads the style of a Vue, Svelte and Astro component, taking nothing away with it', async () => {
    await put('src/index.css', '@import "tailwindcss";\n@theme { --color-brand: #111; }');
    await put('src/A.vue', '<template/><style>@theme { --color-*: initial; --color-vue: #222; }</style>');
    await put('src/B.svelte', '<style>@theme { --color-svelte: #333; }</style>');
    await put('src/pages/C.astro', '---\n---\n<style is:global>@theme { --color-astro: #444; }</style>');
    const found = await detect();
    expect(found?.tailwind.colors?.sort()).toEqual(['astro', 'brand', 'svelte', 'vue']);
    expect(found?.tailwind.removed).toBeUndefined();
    expect(found?.note).toContain('src/A.vue');
  });

  it('reads the theme of a sheet over 512 KB, its imports included', async () => {
    const filler = `.x { color: red; }\n`.repeat(40_000);
    await put('src/index.css', `@import "tailwindcss";\n@import "./big.css";`);
    await put('src/big.css', `${filler}@theme { --color-*: initial; --color-big: #555; }\n${filler}`);
    const theme = (await detect())?.tailwind;
    expect(theme).toMatchObject({ colors: ['big'], removed: ['color-*'], paletteRead: true });
  });
});
