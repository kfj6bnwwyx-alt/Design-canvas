import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isClone } from './install.ts';

const root = path.resolve('some', 'canvas');
const holding = (...files: string[]) => {
  const all = new Set(['package.json', ...files].map((f) => path.join(root, f)));
  return async (file: string) => all.has(file);
};

describe('isClone', () => {
  it('knows a clone by the source an installed package leaves out', async () => {
    expect(await isClone(path.join(root, 'server'), holding('tsconfig.json'))).toBe(true);
    expect(await isClone(path.join(root, 'dist', 'server'), holding('tsconfig.json'))).toBe(true);
  });

  it('says an installed package is none', async () => {
    expect(await isClone(path.join(root, 'dist', 'server'), holding())).toBe(false);
  });
});
