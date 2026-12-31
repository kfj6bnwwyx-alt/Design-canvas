import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { fileOf } from './bundled.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

describe('fileOf', () => {
  it('says a module as a path from the repository, its query dropped', () => {
    expect(fileOf(path.join(root, 'node_modules/vite/a.js?worker'))).toBe('node_modules/vite/a.js');
  });

  it('counts a module a package made up under that package, whose code it is', () => {
    expect(fileOf('\0vite/preload-helper.js')).toBe('node_modules/vite/preload-helper.js');
    expect(fileOf('\0vite/modulepreload-polyfill.js')).toBe('node_modules/vite/modulepreload-polyfill.js');
    expect(fileOf('\0rolldown/runtime.js')).toBe('node_modules/rolldown/runtime.js');
  });

  it('leaves out a made-up module that names no installed package', () => {
    expect(fileOf('\0virtual:entry')).toBeNull();
    expect(fileOf('\0no-such-package/x.js')).toBeNull();
    expect(fileOf('virtual:entry')).toBeNull();
  });
});
