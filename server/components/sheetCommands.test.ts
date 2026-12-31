import { afterEach, describe, expect, it } from 'vitest';
import { cpuNow } from '../../scripts/cpuTime.ts';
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
    // What only looks at the source, or takes the output folder away.
    'eslint . --ext ts,tsx --max-warnings 0 && vite build',
    'eslint "src/**/*.{ts,tsx}" && vite build',
    'npx biome ci . && vite build',
    "prettier --check 'src/**/*.tsx' && oxlint && stylelint src/*.css && vite build",
    'rm -rf dist && vite build',
    'rimraf dist && vite build && prettier --write dist',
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
    'eslint . | cp -r . out && vite build',
    'eslint . > dist/x && vite build',
    'eslint $(cp -r . out) && vite build',
    'eslint "a && cp -r . out" && vite build',
    'biome migrate && vite build',
    'vite build && cp dist/index.html dist/404.html',
    'vitest run && vite build',
    'rm-all && vite build',
    'vite build --outDir "out"',
    'vite build && npm publish',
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
    expect(await build('eslint . && tsc --noEmit && vite build', { 'tsconfig.json': '{}' })).toBeNull();
    // A list of what it extends, and a comment with a bracket in it.
    const listed = (b: string) =>
      build('tsc && vite build', {
        'tsconfig.json': '{ "extends": ["./a", // the [usual] ones\n "./b.json"], "include": ["src"] }',
        'a.json': '{ /* "include": [".canvas-sheet"] */ }',
        'b.json': b,
      });
    expect(await listed('{"include":["src"]}')).toBeNull();
    expect(await listed('{"include":["src", ".canvas-sheet"]}')).toBe('build');
    expect(await listed('{"include":["\\u002ecanvas-sheet"]}')).toBe('build');
  });

  it('that run each other over and over are not followed for ever', async () => {
    const all = (name: string) => Array(30).fill(`npm run ${name}`).join(' && ');
    const scripts = { build: all('a'), a: all('b'), b: all('c'), c: all('d'), d: 'rm -rf x' };
    const started = cpuNow();
    expect(await mayTake(scripts)).toBe('build');
    expect(cpuNow() - started).toBeLessThan(1000);
  });
});
