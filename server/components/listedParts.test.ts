import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listedParts } from './listedParts.ts';
import { removeProject, writeProject } from './project.testing.ts';
import { readProject } from './projectRead.ts';

let root = '';

beforeAll(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'canvas-listed-'));
  await writeFile(path.join(root, 'package.json'), '{"name":"x"}');
  await writeFile(
    path.join(root, 'Button.tsx'),
    'export function Button({ size, children }: { size: "s" | "m"; children: React.ReactNode }) {\n  return <button>{children}</button>;\n}\n',
  );
  await writeFile(path.join(root, 'Chip.tsx'), 'export function Chip() {\n  return <span />;\n}\n');
  await writeFile(
    path.join(root, 'App.tsx'),
    "import { Button } from './Button';\nimport { Chip } from './Chip';\nexport default function App() {\n  return <main><Button size=\"s\">Go</Button><Chip /></main>;\n}\n",
  );
});
afterAll(() => rm(root, { recursive: true, force: true }));

describe('listedParts', () => {
  it('gives each component’s name, file, uses and parts', async () => {
    const got = await listedParts(root, await readProject(root), 'butt', 50);
    expect(got).toEqual({
      components: [{ name: 'Button', file: 'Button.tsx', uses: 1, parts: ['size (variant: s, m)', 'children (slot)'] }],
      complete: true,
      more: 0,
    });
  });

  it('stops at the most and says how many more', async () => {
    const got = await listedParts(root, await readProject(root), '', 1);
    expect([got.components.length, got.more]).toEqual([1, 1]);
  });

  it('says what isn’t all there is, and tells a file it couldn’t read from one with no props', async () => {
    const files = {
      'A.tsx': "import type { P } from './t';\nexport function A({ x }: P) { return <b/> }\n",
      'B.tsx': 'export function B() { return <b/> }\n',
      'U.tsx': "import { A } from './A';\nimport { B } from './B';\nexport function U() { return <><A /><B /></> }\n",
    };
    const at = await writeProject(files);
    const project = await readProject(at);
    expect((await listedParts(at, project, '', 50)).components).toEqual([
      { name: 'A', file: 'A.tsx', uses: 1, parts: ['x (other)'], partsUnread: true },
      { name: 'B', file: 'B.tsx', uses: 1, parts: [] },
    ]);
    await rm(path.join(at, 'B.tsx'));
    project.index.complete = false;
    const [, gone] = (await listedParts(at, project, '', 50)).components;
    expect(gone).toEqual({ name: 'B', file: 'B.tsx', uses: 'at least 1', parts: null, partsUnread: true });
    await removeProject(at);
  });

  it('finds one that is past the end of the panel’s list', async () => {
    const files: Record<string, string> = { 'zz/Rare.tsx': 'export function ZRare() { return <b/> }\n' };
    let imports = "import { ZRare } from './zz/Rare';\n";
    for (let i = 0; i < 1100; i++) {
      files[`c${i}.tsx`] = `export function C${i}() { return <b/> }\n`;
      imports += `import { C${i} } from './c${i}';\n`;
    }
    const at = await writeProject({ ...files, 'U.tsx': `${imports}export function U() { return <C1 /> }\n` });
    const got = await listedParts(at, await readProject(at), 'ZRare', 50);
    expect([got.components.map((c) => c.name), got.more]).toEqual([['ZRare'], 0]);
    await removeProject(at);
  });
});
