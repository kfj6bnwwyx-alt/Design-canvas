import { afterEach, describe, expect, it } from 'vitest';
import { removeProject, writeProject } from './project.testing.ts';
import { BuildScripts } from './sheetCommands.ts';

const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map(removeProject));
});

async function mayTake(scripts: object, files: Record<string, string> = {}) {
  const root = await writeProject({ 'package.json': '{}', ...files });
  made.push(root);
  return new BuildScripts(root, scripts).whichMayTake();
}
const build = (script: string, files?: Record<string, string>) => mayTake({ build: script }, files);

describe('a project’s build scripts', () => {
  it.each([
    'vite build',
    'vite build --outDir out --mode staging',
    'vite build --sourcemap --emptyOutDir',
    'vite build --sourcemap=hidden',
    'NODE_ENV=production npx vite build',
    'cross-env NODE_ENV=production vite build',
  ])('are known to leave the sheet out for %s', async (script) => {
    expect(await build(script)).toBeNull();
  });

  it.each([
    'node scripts/build.mjs',
    'vite build && esbuild src/*.tsx --outdir=dist',
    'vite build && esbuild src/main.tsx',
    'vite build && cp -r src dist/src',
    'vite build ; cp -r . out',
    'vite build & cp -r . out',
    'vite build --config other.ts',
    'vite build web',
    'vite build --emptyOutDir web',
    'vite build --ssr',
    'vite build $MORE',
    'nx build app',
    'npm run gone',
    'tsc src/a.ts && vite build',
    'toString',
  ])('aren’t for %s', async (script) => {
    expect(await build(script)).toBe('build');
  });

  it('are each looked at, with what runs before and after, and what they run', async () => {
    const own = { build: 'node scripts/build.mjs', preview: 'vite build && vite preview' };
    expect(await mayTake(own)).toBe('build');
    expect(await mayTake({ build: 'vite build', 'build:prod': 'vite build && cp -r . out' })).toBe('build:prod');
    expect(await mayTake({ build: 'vite build', postbuild: 'node copy.js' })).toBe('build');
    expect(await mayTake({ build: 'npm run build:app', 'build:app': 'vite build' })).toBeNull();
    expect(await mayTake({ build: 'npm run build' })).toBe('build');
    expect(await mayTake({ dev: 'vite', lint: 'eslint .' })).toBeNull();
    expect(await mayTake({ build: 'vite build', deploy: 'cp -r .canvas-sheet out' })).toBe('deploy');
  });

  it('may have TypeScript in them, where no config of its names the folder', async () => {
    const lib = (config: string) => build('tsc -p tsconfig.lib.json && vite build', { 'tsconfig.lib.json': config });
    // A hidden folder isn't in what `include` takes unless it is named.
    expect(await lib('{"compilerOptions":{"outDir":"dist"},"include":["src"]}')).toBeNull();
    expect(await lib('{"include":["."]}')).toBeNull();
    expect(await lib('{"include":["src", ".canvas-sheet"]}')).toBe('build');
    expect(await lib('{"include":["./.*/**/*"]}')).toBe('build');
    expect(await lib('{"extends":"./base"}')).toBe('build');
    const template = { 'tsconfig.json': '{ "files": [], "references": [{ "path": "./tsconfig.app.json" }] }' };
    const app = (config: string) => build('tsc -b && vite build', { ...template, 'tsconfig.app.json': config });
    expect(await app('{\n// what the app is\n"compilerOptions":{"noEmit":true},"include":["src"]}')).toBeNull();
    expect(await app('{"include":["src", ".canvas-sheet/**/*"]}')).toBe('build');
    expect(await build('tsc && vite build')).toBe('build');
  });
});
