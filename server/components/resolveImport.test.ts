import { describe, expect, it } from 'vitest';
import { resolver } from '../detect/importAliases.ts';
import { resolveImport } from './resolveImport.ts';

const files = new Set([
  'src/ui/Button.tsx',
  'src/ui/Card.ts',
  'src/ui/Card.jsx',
  'src/ui/Tag.vue',
  'src/ui/Menu/index.tsx',
  'src/main.tsx',
]);
const aliases = resolver([{ pattern: '@/*', to: ['/project/src/*'] }]);
const find = (spec: string, from = 'src/pages/Home.tsx') => resolveImport('/project', from, spec, files, aliases);

describe('resolveImport', () => {
  it('tries the extensions, then index files', () => {
    expect(find('../ui/Button')).toBe('src/ui/Button.tsx');
    expect(find('../ui/Card')).toBe('src/ui/Card.ts');
    expect(find('../ui/Tag')).toBe('src/ui/Tag.vue');
    expect(find('../ui/Menu')).toBe('src/ui/Menu/index.tsx');
    expect(find('../ui/Tag.vue?raw')).toBe('src/ui/Tag.vue');
  });

  it('finds the file a .js import is written for', () => {
    expect(find('../ui/Button.js')).toBe('src/ui/Button.tsx');
  });

  it('follows an alias and a path from the root', () => {
    expect(find('@/ui/Button')).toBe('src/ui/Button.tsx');
    expect(find('/src/main.tsx', 'index.html')).toBe('src/main.tsx');
  });

  it('resolves a package, and a path out of the project, to nothing', () => {
    expect(find('react')).toBeNull();
    expect(find('@mui/material/Button')).toBeNull();
    expect(find('../../../outside')).toBeNull();
  });
});
