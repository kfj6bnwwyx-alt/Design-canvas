import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BY_GIT, BY_NAME, buildFolderOf, findGenerated, generatedNotes, whyGenerated } from './generated.ts';

let dir: string;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-generated-'));
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

async function files(...names: string[]) {
  for (const name of names) {
    await fs.mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await fs.writeFile(path.join(dir, name), '');
  }
}

describe('findGenerated', () => {
  it('names build folders, by their name, at the root and below it', async () => {
    await files('dist/app.css', 'public/build/app.js', 'apps/web/.next/static/a.css', 'src/app.css');
    const { folders } = await findGenerated(dir, []);
    expect(folders).toEqual({ dist: BY_NAME, 'public/build': BY_NAME, 'apps/web/.next': BY_NAME });
  });

  it('names a folder git ignores that holds pages, and no other', async () => {
    await files('public/assets/a.css', 'logs/today.log', 'node_modules/x/index.js', '.cache/a.js', 'src/a.ts');
    await fs.writeFile(path.join(dir, '.gitignore'), 'public/assets/\nlogs\nnode_modules\n.cache\n');
    expect((await findGenerated(dir, [])).folders).toEqual({ 'public/assets': BY_GIT });
  });

  it('flags a named file in a build folder, one git ignores, and one beside its source', async () => {
    await files('css/theme.css', 'css/theme.scss', 'css/app.min.js', 'css/app.js', 'css/own.css', 'css/made.css');
    await fs.writeFile(path.join(dir, '.gitignore'), 'made.css\n');
    const named = ['dist/x.css', 'css/theme.css', 'css/app.min.js', 'css/own.css', 'css/made.css', 'css/theme.scss'];
    expect((await findGenerated(dir, named)).files).toEqual({
      'dist/x.css': `in dist, ${BY_NAME}`,
      'css/theme.css': 'looks made from css/theme.scss, beside it',
      'css/app.min.js': 'looks made from css/app.js, beside it',
      'css/made.css': BY_GIT,
    });
  });

  it('says when the project folder itself is named as a build output', async () => {
    await files('dist/index.html');
    const found = await findGenerated(path.join(dir, 'dist'), []);
    expect(found.projectFolder).toBe('dist');
    expect(generatedNotes(found)[0]).toContain('named dist');
  });

  it('has nothing to say of an ordinary project', async () => {
    await files('src/app.css', 'index.html');
    const found = await findGenerated(dir, ['src/app.css']);
    expect(found).toEqual({ folders: {}, files: {} });
    expect(generatedNotes(found)).toEqual([]);
  });
});

describe('whyGenerated', () => {
  const found = { folders: { 'public/assets': BY_GIT }, files: { 'a.css': BY_GIT } };

  it('knows a flagged file, a file in a flagged folder, and a build folder by name', () => {
    expect(whyGenerated(found, 'a.css')).toBe(BY_GIT);
    expect(whyGenerated(found, 'public/assets/b.css')).toBe(`in public/assets, ${BY_GIT}`);
    expect(whyGenerated(found, 'x/out/b.js')).toBe(`in x/out, ${BY_NAME}`);
    expect(whyGenerated(found, 'src/build.ts')).toBeNull();
    expect(buildFolderOf('src/dist')).toBeNull();
  });
});
