import { afterEach, expect, it, vi } from 'vitest';
import { cpuNow, NO_CLOCK_LIMIT } from '../scripts/cpuTime.ts';
import { removeProject, writeProject } from './components/project.testing.ts';
import { contextCache } from './context.ts';
import { routerRoutes } from './detect/routerPages.ts';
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
  'src/index.css': `@import "tailwindcss";\n@theme{${over('--color-a#:red;--color-a#-*:initial;', 480_000)}`,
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
  // 12 s on a fast machine when each file had a time of its own; a slow one takes 5 s now.
  expect(cpuNow() - started).toBeLessThan(9000);
});

const table = (path: string, children: number) =>
  `// createBrowserRouter\nexport default [route("${path}","f",[${Array.from({ length: children }, (_, i) => `route("b${i}","f")`)}])]`;

it('counts putting the routes together too: a long path with many under it', async () => {
  const root = await project({ 'package.json': PACKAGE, 'src/routes.ts': table('a/'.repeat(25_000), 3000) });
  const started = cpuNow();
  expect(await routeReport(root)).toMatchObject({ paths: [], read: false });
  expect(cpuNow() - started).toBeLessThan(1500);
});

it('reads a large ordinary table of routes whole', async () => {
  const files = Object.fromEntries(
    Array.from({ length: 20 }, (_, i) => [`src/r${i}/routes.ts`, table(`area-${i}/section/page`, 200)]),
  );
  const { paths, read } = await routerRoutes(await project({ 'package.json': PACKAGE, ...files }));
  expect([paths.length, read]).toEqual([4000, true]);
});

it('gives a `.gitignore` one share for all the paths asked of it, and says when it ran out', async () => {
  const rules = Array.from({ length: 500 }, (_, i) => `${'*a?'.repeat(4)}${'a'.repeat(170)}${i}`).join('\n');
  const folder = (i: number) => `f${i}/${`${'a'.repeat(200)}/`.repeat(3)}`;
  const files = Object.fromEntries(Array.from({ length: 150 }, (_, i) => [`${folder(i)}a.css`, 'a{b:c}']));
  const root = await project({ 'package.json': PACKAGE, '.gitignore': rules, ...files });
  const started = cpuNow();
  const context = await contextCache(root)();
  expect(cpuNow() - started).toBeLessThan(3000);
  expect(context.gaps.join('\n')).toContain("Couldn't read .gitignore");
});

/** The most of the processor's time that went by with nothing else let in, in ms, and all of it. */
async function heldBy(run: () => Promise<unknown>): Promise<{ held: number; all: number }> {
  const started = cpuNow();
  let [last, held, over] = [started, 0, false];
  const look = () => {
    const now = cpuNow();
    [held, last] = [Math.max(held, now - last), now];
    if (!over) setImmediate(look);
  };
  setImmediate(look);
  await run();
  over = true;
  look();
  return { held, all: last - started };
}

it('lets others in between the sheets of the context, and keeps no more names than it gives', async () => {
  const sheet = (i: number) => `:root{${Array.from({ length: 33_000 }, (_, j) => `--t${i}x${j}:1;`).join('')}}`;
  const files = Object.fromEntries(Array.from({ length: 290 }, (_, i) => [`src/s${i}.css`, sheet(i)]));
  const ask = contextCache(await project({ 'package.json': '{}', ...files }));
  const { held, all } = await heldBy(ask);
  expect(held).toBeLessThan(2000);
  // 22 s on a fast machine when every name was kept; a slow one takes 8.5 s now.
  expect(all).toBeLessThan(14_000);
  expect(Object.keys((await ask()).tokens)).toHaveLength(300);
});
