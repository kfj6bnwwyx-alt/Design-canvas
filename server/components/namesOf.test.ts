import { afterEach, expect, it } from 'vitest';
import type { FileFacts } from './fileFacts.ts';
import { namesOf } from './namesOf.ts';
import { removeProject, writeProject } from './project.testing.ts';
import { type ProjectRead, readProject } from './projectRead.ts';

const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map(removeProject));
});

const FILES = {
  'index.html': '<script type="module" src="/src/main.tsx"></script>',
  'src/main.tsx': "import { App } from './App';\ncreateRoot(el).render(<App />);\n",
  'src/App.tsx':
    "import { Card } from './ui/Card';\nimport { Tag } from './ui/Tag';\nimport { Odd } from './odd/Odd';\nexport const App = () => <main><Card /><Tag /><Odd /></main>;\n",
  'src/ui/Card.tsx': 'const Inside = () => <b />;\nexport const Card = () => <div><Inside /></div>;\n',
  'src/ui/Tag.tsx': 'export const Tag = () => <i />;\n',
  'src/ui/pricing.ts': 'export const price = 1;\n',
  'src/odd/Odd.tsx': 'export const Odd = () => <i />;\n',
  'src/lib/dates.ts': 'export const day = 1;\n',
};

async function read(files: Record<string, string>): Promise<ProjectRead> {
  const root = await writeProject(files);
  made.push(root);
  return readProject(root);
}

it('names every component, a page or one its file keeps to itself too, and the files where components are kept', async () => {
  const said = namesOf(await read(FILES));
  expect(said).toMatchObject({ complete: true, folder: 'src/ui' });
  // A file of theirs a new component would be written over, whatever its case.
  expect([...said.names].sort()).toEqual(['App', 'Card', 'Inside', 'Odd', 'Tag', 'pricing']);
});

it('says when not everything was read, and names no folder where there is no component', async () => {
  const project = await read({ 'src/a.ts': 'export const a = 1;\n' });
  project.index.complete = false;
  expect(namesOf(project)).toEqual({ names: [], complete: false, folder: null });
});

it('never gives more than it may, and says that it is not all', async () => {
  const project = await read(FILES);
  const [file, facts] = [...project.graph.files].find(([, f]) => f.inner.length) as [string, FileFacts];
  const inner = Array.from({ length: 6000 }, (_, i) => ({ ...facts.inner[0], name: `C${i}` }));
  (project.graph.files as Map<string, FileFacts>).set(file, { ...facts, inner });
  const said = namesOf(project);
  expect(said.names).toHaveLength(5000);
  expect(said.complete).toBe(false);
});
