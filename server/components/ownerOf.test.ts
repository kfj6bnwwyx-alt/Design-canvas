import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { componentIndex } from './componentIndex.ts';
import { ownerOf } from './ownerOf.ts';
import { removeProject, writeProject } from './project.testing.ts';

const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map(removeProject));
});

const FILES = {
  'index.html': '<script type="module" src="/src/main.tsx"></script>',
  'src/main.tsx': "import { App } from './App';\ncreateRoot(el).render(<App />);\n",
  'src/App.tsx': [
    "import { Card } from './Card';",
    "import { LibCard } from 'some-package';",
    'export function App() {',
    '  return (',
    '    <main>',
    '      <Card>',
    '        <p className="lead-text">From the page</p>',
    '      </Card>',
    '      <LibCard className="given-to-a-package" />',
    '      <p className="said-twice">One</p>',
    '      <p className="said-twice">Two</p>',
    '    </main>',
    '  );',
    '}',
    '',
  ].join('\n'),
  'src/Card.tsx': [
    'export function Card({ children }) {',
    '  return <div className="card-box">{children}</div>;',
    '}',
    '',
    'const outside = 1;',
    '',
    'export function CardTitle() {',
    '  return <h2 className="card-title">Title</h2>;',
    '}',
    '',
  ].join('\n'),
};

async function setup(files: Record<string, string> = FILES) {
  const root = await writeProject(files);
  made.push(root);
  const index = await componentIndex(root);
  const ask = (el: { classes?: string; html?: string; text?: string; source?: string | null }) =>
    ownerOf(root, index, { classes: '', html: '<div>', text: '', source: null, ...el });
  return { root, index, ask };
}

describe('ownerOf: where an element is written', () => {
  it('takes the component a source place is in', async () => {
    const { ask } = await setup();
    expect(await ask({ source: 'src/Card.tsx:2:10' })).toEqual({
      kind: 'component',
      id: 'src/Card.tsx#Card',
      name: 'Card',
      file: 'src/Card.tsx',
      line: 1,
      uses: 1,
    });
    expect(await ask({ source: 'src/Card.tsx:8:10' })).toMatchObject({ name: 'CardTitle', uses: 0 });
  });

  it('takes a page file for a page, its component included', async () => {
    const { ask } = await setup();
    expect(await ask({ source: 'src/App.tsx:7:9' })).toEqual({ kind: 'page', file: 'src/App.tsx', line: 7 });
    expect(await ask({ source: 'src/main.tsx:2:1' })).toEqual({ kind: 'page', file: 'src/main.tsx', line: 2 });
  });

  it("can't tell for a line in no component, or a file the index doesn't know", async () => {
    const { ask, root } = await setup();
    const unknown = { kind: 'unknown', why: 'notFound' };
    expect(await ask({ source: 'src/Card.tsx:5:1' })).toEqual(unknown);
    await writeProject({ 'src/notes.txt': 'x' }, root);
    expect(await ask({ source: 'src/notes.txt:1:1' })).toEqual(unknown);
  });

  it('searches by the classes when there is no source place', async () => {
    const { ask } = await setup();
    expect(await ask({ classes: 'card-box', html: '<div class="card-box">' })).toMatchObject({ name: 'Card' });
    expect(await ask({ classes: 'lead-text', html: '<p class="lead-text">' })).toEqual({
      kind: 'page',
      file: 'src/App.tsx',
      line: 7,
    });
  });

  it('says why it cannot tell', async () => {
    const { ask } = await setup();
    expect(await ask({ classes: 'said-twice', html: '<p class="said-twice">' })).toEqual({
      kind: 'unknown',
      why: 'several',
    });
    expect(await ask({ html: '<div>' })).toEqual({ kind: 'unknown', why: 'noSource' });
    expect(await ask({ classes: 'nowhere', html: '<p class="nowhere">' })).toEqual({
      kind: 'unknown',
      why: 'notFound',
    });
  });

  it('never calls what a package renders a part of the page', async () => {
    const { ask } = await setup();
    const owner = await ask({ classes: 'given-to-a-package', html: '<div class="given-to-a-package">' });
    expect(owner).toEqual({ kind: 'unknown', why: 'notFound' });
  });

  it('is unsure when the search may have missed something', async () => {
    const { root, ask } = await setup();
    const away = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-away-'));
    made.push(away);
    await fs.symlink(away, path.join(root, 'src/linked'));
    expect(await ask({ classes: 'card-box', html: '<div class="card-box">' })).toEqual({
      kind: 'unknown',
      why: 'incomplete',
    });
  });

  it('goes by the classes for a source that is no place, or names no file of the project', async () => {
    const { ask } = await setup();
    const card = { classes: 'card-box', html: '<div class="card-box">' };
    for (const source of ['../out/Card.tsx:1:1', '/etc/passwd:1:1', 'src/Gone.tsx:1:1', 'nonsense']) {
      expect(await ask({ ...card, source })).toMatchObject({ kind: 'component', name: 'Card' });
    }
  });
});
