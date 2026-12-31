import { afterEach, expect, it } from 'vitest';
import type { Edit } from '../../src/shared/edit.ts';
import { CELLS_HERE, SHEET_CODE, SHEET_PAGE } from '../claude/sheetPage.ts';
import { contextCache } from '../context.ts';
import { declaredTokens } from '../declaredTokens.ts';
import { detectProject } from '../detect.ts';
import { planFor } from '../direct/findSwap.ts';
import { ownRoutes, routeKnowledge } from '../pageSuggestions.ts';
import { ownerOf } from './ownerOf.ts';
import { removeProject, writeProject } from './project.testing.ts';
import { readProject } from './projectRead.ts';

const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map(removeProject));
});

const APP = {
  'package.json': '{"dependencies":{"react":"19","react-dom":"19","react-router":"7","tailwindcss":"3"}}',
  'index.html': '<div id="root"></div><script type="module" src="/src/main.tsx"></script>',
  'src/main.tsx': [
    "import { BrowserRouter, Route, Routes } from 'react-router';",
    "import { createRoot } from 'react-dom/client';",
    "import { Orders } from './Orders';",
    'createRoot(document.body).render(',
    '  <BrowserRouter><Routes><Route path="/orders" element={<Orders />} /></Routes></BrowserRouter>,',
    ');',
  ].join('\n'),
  'src/Orders.tsx':
    "import { Button } from './Button';\nexport function Orders() {\n  return <main><Button /></main>;\n}\n",
  'src/Button.tsx': 'export function Button() {\n  return <b className="p-2 m-1">Save the whole order now</b>;\n}\n',
};
const ENTRIES = `  { name: 'Button/default', component: 'Button', page: 'Button', load: () => import('../src/Button.tsx'), draw: ({ Button }) => (
      <HashRouter basename="/example"><Routes><Route path="/orders/:id" element={<Button />} /></Routes></HashRouter>) },
  { name: 'Orders/default', component: 'Orders', page: 'Orders', load: () => import('../src/Orders.tsx'), draw: () =>
      <b className="p-2 m-1">Save the whole order now</b> },
`;
const SHEET = {
  '.canvas-sheet/sheet.tsx': SHEET_CODE.replace(CELLS_HERE, ENTRIES),
  '.canvas-sheet/index.html': SHEET_PAGE,
  '.canvas-sheet/Button.html': SHEET_PAGE,
  '.canvas-sheet/sheet.css': ':root { --clay: #c96442 }',
};

/** Everything the canvas says of a project that it reads the source for. */
async function said(files: Record<string, string>) {
  const root = await writeProject(files);
  made.push(root);
  const project = () => detectProject(root);
  const element = { source: null, page: '/', selector: 'b', classes: 'p-2 m-1', html: '<b class="p-2 m-1">' };
  const words = { ...element, text: 'Save the whole order now' };
  const changes = [{ prop: 'padding', from: 'p-2', to: 'p-4' }];
  const edit: Edit = { id: 'e', framework: 'react', css: 'tailwind', status: 'pending', element: words, changes };
  const read = await readProject(root);
  return {
    context: await contextCache(root)(),
    routes: await ownRoutes(project)(),
    known: await routeKnowledge({ project, app: () => null, fetchApp: async () => ({ why: 'none' }) })(),
    declared: await declaredTokens(root, '--clay'),
    index: read.index,
    owner: await ownerOf(root, read, words),
    swap: await planFor(root, edit),
  };
}

it('leaves a component sheet out of everything the canvas reads of a project', async () => {
  const without = await said(APP);
  expect(without.routes).toMatchObject({ read: true });
  expect(without.owner).toMatchObject({ kind: 'component', name: 'Button' });
  expect(without.swap).toMatchObject({ plan: { file: 'src/Button.tsx' } });
  expect(await said({ ...APP, ...SHEET })).toEqual(without);
});
