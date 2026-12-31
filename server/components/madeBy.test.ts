import { afterEach, expect, it } from 'vitest';
import { ComponentReader } from './componentReader.ts';
import { removeProject, writeProject } from './project.testing.ts';

const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map(removeProject));
});

const FILES = {
  'index.html': '<script type="module" src="/src/main.tsx"></script>',
  'src/main.tsx': "import { App } from './App';\ncreateRoot(el).render(<App />);\n",
  'src/App.tsx':
    'import { Card } from \'./Card\';\nexport const App = () => (\n  <main>\n    <Card />\n    <div className="box">One</div>\n  </main>\n);\n',
  'src/Card.tsx':
    'export const Card = () => (\n  <div className="box">\n    <button className="go">Go</button>\n  </div>\n);\n',
};

async function reader() {
  const root = await writeProject(FILES);
  made.push(root);
  return new ComponentReader(root, () => 0);
}
const el = (tag: string, classes: string, source: string | null) => ({ html: `<${tag}>`, classes, text: '', source });

it('says which component an element is the whole of', async () => {
  const r = await reader();
  expect(await r.madeBy(el('div', 'box', 'src/Card.tsx:2:3'), 'src/App.tsx:3:3')).toEqual({
    id: 'src/Card.tsx#Card',
    name: 'Card',
  });
  expect(await r.madeBy(el('div', 'box', 'src/Card.tsx:2:3'), null)).toMatchObject({ name: 'Card' });
});

it('says nothing of a part of a component, of one written in a page, or of one whose page does not say', async () => {
  const r = await reader();
  expect(await r.madeBy(el('button', 'go', 'src/Card.tsx:3:5'), 'src/Card.tsx:2:3')).toBeNull();
  expect(await r.madeBy(el('div', 'box', 'src/App.tsx:5:5'), 'src/App.tsx:3:3')).toBeNull();
  expect(await r.madeBy(el('div', 'box', null), null)).toBeNull();
  // The file has changed since the page was drawn.
  expect(await r.madeBy(el('div', 'old', 'src/Card.tsx:2:3'), null)).toBeNull();
});
