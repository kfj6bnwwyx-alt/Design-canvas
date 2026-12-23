import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { detectTailwind } from './tailwind.ts';

describe('a theme sheet reached by an alias', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'alias-'));
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));
  const put = async (name: string, text: string) => {
    await fs.mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await fs.writeFile(path.join(dir, name), text);
  };
  const detect = async () => (await detectTailwind(dir, { tailwindcss: '^4' }))?.tailwind;
  const project = async (importing = '@/styles/theme.css') => {
    await put('src/index.css', `@import "tailwindcss";\n@import "${importing}";`);
    await put('src/styles/theme.css', '@theme { --color-*: initial; --spacing-*: initial; --color-brand: #123456; }');
  };
  const reset = { colors: ['brand'], removed: ['color-*'], noSpacing: true, paletteRead: true };

  it('is placed by tsconfig paths, comments and all', async () => {
    await project();
    await put(
      'tsconfig.json',
      '{ // paths\n "compilerOptions": { "baseUrl": ".", "paths": { "@/*": ["./src/*"], }, }, }',
    );
    expect(await detect()).toMatchObject(reset);
  });

  it('is placed by paths of a config that is extended, and by jsconfig', async () => {
    await project();
    await put('tsconfig.json', '{ "extends": "./tsconfig.base" }');
    await put('tsconfig.base.json', '{ "compilerOptions": { "paths": { "@/*": ["src/*"] } } }');
    expect(await detect()).toMatchObject(reset);
    await fs.rm(path.join(dir, 'tsconfig.json'));
    await put('jsconfig.json', '{ "compilerOptions": { "paths": { "~/*": ["src/*"] } } }');
    await project('~/styles/theme.css');
    expect(await detect()).toMatchObject(reset);
  });

  it('is placed by an alias written out in the Vite config', async () => {
    await project();
    await put('vite.config.ts', "export default defineConfig({ resolve: { alias: { '@': '/src' } } });");
    expect(await detect()).toMatchObject(reset);
  });

  it('is placed by none that is computed, and takes nothing away then', async () => {
    await project();
    await put('vite.config.ts', "export default { resolve: { alias: { '@': path.resolve(__dirname, 'src') } } };");
    const theme = await detect();
    expect(theme?.noSpacing).toBeUndefined();
    expect(theme?.removed).toBeUndefined();
    expect(theme?.paletteRead).toBeUndefined();
  });
});
