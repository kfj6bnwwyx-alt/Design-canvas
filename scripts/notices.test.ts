import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { noticesOf, viewerShare } from './notices.mjs';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-notices-'));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

function install(name: string, version: string, files: Record<string, string>) {
  const folder = `node_modules/${name}`;
  fs.mkdirSync(path.join(root, folder), { recursive: true });
  for (const [file, text] of Object.entries({ 'package.json': JSON.stringify({ name, version }), ...files }))
    fs.writeFileSync(path.join(root, folder, file), text);
  return { name, version, folder };
}

describe('noticesOf', () => {
  it('has each package with its version and its licence’s text, its notice too', () => {
    const react = install('react', '19.3.1', { LICENSE: 'MIT, of React\n' });
    const zod = install('@scope/zod', '4.6.7', { 'license.md': 'MIT, of zod', NOTICE: 'With thanks' });
    const text = noticesOf([react, zod], root);
    expect(text).toContain('react 19.3.1\n');
    expect(text).toContain('MIT, of React');
    expect(text).toContain('@scope/zod 4.6.7\n');
    expect(text).toContain('MIT, of zod');
    expect(text).toContain('With thanks');
  });

  it('reads a British spelling and a COPYING file', () => {
    const a = install('a', '1.0.0', { LICENCE: 'licence of a' });
    const b = install('b', '1.0.0', { COPYING: 'copying of b' });
    expect(noticesOf([a, b], root)).toMatch(/licence of a[\s\S]*copying of b/);
  });

  it('fails for a package with no licence file, naming every one', () => {
    const bare = install('bare', '1.0.0', {});
    const noted = install('noted', '2.0.0', { NOTICE: 'a notice is no licence' });
    const fine = install('fine', '1.0.0', { LICENSE: 'MIT' });
    expect(() => noticesOf([bare, fine, noted], root)).toThrow(/bare 1\.0\.0, noted 2\.0\.0/);
  });

  it('fails where it is given no package, so an empty list is never a notice', () => {
    expect(() => noticesOf([], root)).toThrow(/no package/i);
  });
});

describe('viewerShare', () => {
  it('is what goes beside a published board: the viewer and the inspector copied with it', () => {
    const output = (file: string) => ({ inputs: { [file]: { bytesInOutput: 1 } } });
    const share = viewerShare({
      inputs: {},
      outputs: {
        'viewer/assets/index.js': output('node_modules/react/index.js'),
        'scripts/dist/inspector-view.js': output('node_modules/a/index.js'),
        'scripts/dist/server/cli.js': output('node_modules/zod/index.js'),
        'shell/assets/index.js': output('node_modules/tiptap/index.js'),
      },
    });
    expect(Object.keys(share.outputs)).toEqual(['viewer/assets/index.js', 'scripts/dist/inspector-view.js']);
  });
});
