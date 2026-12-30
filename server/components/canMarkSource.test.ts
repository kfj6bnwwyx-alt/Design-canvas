import { afterEach, expect, it } from 'vitest';
import { canMarkSource } from './canMarkSource.ts';
import { removeProject, writeProject } from './project.testing.ts';

const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map(removeProject));
});

const VITE = { 'vite.config.ts': '', 'index.html': '<script type="module" src="/src/main.js"></script>' };
const can = async (dependency: string, files: Record<string, string>) => {
  const root = await writeProject({
    'package.json': JSON.stringify({ dependencies: { [dependency]: '1' } }),
    ...files,
  });
  made.push(root);
  return canMarkSource(root);
};

it('is so for JSX on Vite, and for nothing else', async () => {
  expect(await can('react', VITE)).toBe(true);
  expect(await can('solid-js', VITE)).toBe(true);
  expect(await can('vue', VITE)).toBe(false);
  expect(await can('react', {})).toBe(false);
});
