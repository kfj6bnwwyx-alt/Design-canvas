import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listedParts } from './listedParts.ts';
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
});
