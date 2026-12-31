import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_OUTSIDE, outsideCode } from './outsideCode.ts';
import { loadsEachModule } from './unbundled.ts';

let repo: string;
beforeEach(async () => {
  repo = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-outside-')));
});
afterEach(() => fs.rm(repo, { recursive: true, force: true }));

const put = async (file: string, text: string) => {
  await fs.mkdir(path.dirname(path.join(repo, file)), { recursive: true });
  await fs.writeFile(path.join(repo, file), text);
};
const link = async (from: string, to: string) => {
  await fs.mkdir(path.dirname(path.join(repo, from)), { recursive: true });
  await fs.symlink(path.join(repo, to), path.join(repo, from));
};
const pkg = (dir: string, dependencies: Record<string, string> = {}) =>
  put(`${dir}/package.json`, JSON.stringify({ dependencies }));
const found = async () => (await outsideCode(path.join(repo, 'apps/web'))).map((d) => path.relative(repo, d)).sort();

describe('outsideCode', () => {
  it('finds linked packages, hoisted ones and what those depend on too, and no installed one', async () => {
    await pkg('apps/web', { '@acme/ui': 'workspace:*', react: '^19', '../evil': '1' });
    await pkg('packages/ui', { '@acme/tokens': 'workspace:*' });
    await pkg('packages/tokens', { '@acme/ui': 'workspace:*' });
    await pkg('node_modules/react');
    await pkg('packages/unused');
    await link('node_modules/@acme/ui', 'packages/ui');
    await link('node_modules/@acme/unused', 'packages/unused');
    await link('packages/ui/node_modules/@acme/tokens', 'packages/tokens');
    expect(await found()).toEqual(['packages/tokens', 'packages/ui']);
  });

  it('says so where there are more of them than are listened to', async () => {
    const names = Array.from({ length: MAX_OUTSIDE + 1 }, (_, i) => `p${i}`);
    const linkTo = async (some: string[]) => {
      await pkg('apps/web', Object.fromEntries(some.map((name) => [name, '1'])));
      const onMore = vi.fn();
      return { found: await outsideCode(path.join(repo, 'apps/web'), onMore), onMore };
    };
    for (const name of names) {
      await pkg(`packages/${name}`);
      await link(`node_modules/${name}`, `packages/${name}`);
    }
    const all = await linkTo(names);
    expect(all.found).toHaveLength(MAX_OUTSIDE);
    expect(all.onMore).toHaveBeenCalled();
    const fits = await linkTo(names.slice(1));
    expect(fits.found).toHaveLength(MAX_OUTSIDE);
    expect(fits.onMore).not.toHaveBeenCalled();
  });

  it('leaves out pnpm’s own store, a link inside the project and one to a folder that holds it', async () => {
    await pkg('apps/web', { a: '1', b: '1', c: '1' });
    await pkg('node_modules/.pnpm/a@1/node_modules/a');
    await pkg('apps/web/local');
    await pkg('.');
    await link('apps/web/node_modules/a', 'node_modules/.pnpm/a@1/node_modules/a');
    await link('apps/web/node_modules/b', 'apps/web/local');
    await link('apps/web/node_modules/c', '.');
    expect(await found()).toEqual([]);
  });

  it('takes the folders tsconfig paths lead to outside the project, one inside another once', async () => {
    await put('shared/index.ts', '');
    await put('shared/deep/x.ts', '');
    await put('apps/web/src/a.ts', '');
    await put(
      'apps/web/tsconfig.json',
      '{ "compilerOptions": { "paths": { "@/*": ["./src/*"], "shared": ["../../shared/index.ts"], "deep/*": ["../../shared/deep/*"], "gone/*": ["../../gone/*"], "*": ["../../*"] } } }',
    );
    expect(await found()).toEqual(['shared']);
  });
});

describe('loadsEachModule', () => {
  const is = () => loadsEachModule(path.join(repo, 'web'));

  it('is a Vite app with one page that loads its modules', async () => {
    expect(await is()).toBe(false);
    await put('web/index.html', '<div id="root"></div><script type="module" src="/src/main.tsx"></script>');
    expect(await is()).toBe(false);
    await put('web/vite.config.ts', '');
    expect(await is()).toBe(true);
  });

  it('is not one a server renders: with no such page, or a place in it for what was rendered', async () => {
    await put('web/vite.config.ts', '');
    expect(await is()).toBe(false);
    await put(
      'web/index.html',
      '<div id="root"><!--ssr-outlet--></div><script type="module" src="/src/entry-client.tsx"></script>',
    );
    expect(await is()).toBe(false);
  });
});
