import { afterEach, expect, it, vi } from 'vitest';
import { cpuNow, NO_CLOCK_LIMIT } from '../scripts/cpuTime.ts';
import { removeProject, writeProject } from './components/project.testing.ts';
import { contextCache } from './context.ts';
import { routeReport } from './detect/routes.ts';
import { detectProject } from './detect.ts';

vi.setConfig({ testTimeout: NO_CLOCK_LIMIT });

const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map(removeProject));
});
async function project(files: Record<string, string>): Promise<string> {
  const root = await writeProject(files);
  made.push(root);
  return root;
}

let n = 0;
const over = (part: string, size: number) => part.repeat(size / part.length).replace(/#/g, () => String(n++));
const PACKAGE = JSON.stringify({ dependencies: { tailwindcss: '^4', vite: '^8', 'react-router': '^7' } });
/** Each just under what the canvas reads of one, and each ending its read: an ordinary file of the size doesn't. */
const HOSTILE = {
  'package.json': PACKAGE,
  'vite.config.ts': `export default ${over('a:const a ', 200_000)}`,
  'src/index.css': `@import "tailwindcss";\n@theme{${over('--color-a#:red;--color-a#:initial;', 480_000)}`,
  'src/router.tsx': `import { createBrowserRouter } from 'react-router';\n${over('routes:[', 200_000)}`,
};

it('opens a project made to hold it up, and says what it did not read', async () => {
  const root = await project(HOSTILE);
  const started = cpuNow();
  const found = await detectProject(root);
  const routes = await routeReport(root);
  const context = await contextCache(root)();
  expect(cpuNow() - started).toBeLessThan(5000);
  expect(found.notes.join('\n')).toContain("Couldn't read src/index.css");
  // Nothing is said of the routes that would have a page taken for missing.
  expect(routes).toMatchObject({ paths: [], read: false });
  expect(JSON.stringify(context.project)).toContain("Couldn't read src/index.css");

  // It is not gone through again while it says the same.
  const again = cpuNow();
  expect((await detectProject(root)).notes).toEqual(found.notes);
  expect(cpuNow() - again).toBeLessThan(500);
});

it('has the time of one look for many files that each take a while, not of each', async () => {
  const slow = over('routes:[', 190_000);
  const files = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`src/r${i}.tsx`, `// Route ${i}\n${slow}`]));
  const root = await project({ 'package.json': PACKAGE, ...files });
  const started = cpuNow();
  expect(await routeReport(root)).toMatchObject({ read: false });
  expect(cpuNow() - started).toBeLessThan(6000);
});
