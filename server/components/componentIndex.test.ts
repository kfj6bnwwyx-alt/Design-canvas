import { afterEach, describe, expect, it } from 'vitest';
import { BUDGET } from '../direct/sourceSearch.ts';
import { componentIndex } from './componentIndex.ts';
import { removeProject, writeProject } from './project.testing.ts';

const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map(removeProject));
});

async function index(files: Record<string, string>, budget = BUDGET) {
  const root = await writeProject(files);
  made.push(root);
  return componentIndex(root, budget);
}

const component = (name: string) => `export function ${name}() {\n  return <div />;\n}\n`;
const usesOf = async (files: Record<string, string>, id: string) =>
  (await index(files)).components.find((c) => c.id === id)?.uses;

describe('componentIndex: who uses what', () => {
  it('lists each component with its file, lines and the files that import it, each once', async () => {
    const found = await index({
      'src/ui/Button.tsx': component('Button'),
      'src/A.tsx': "import { Button } from './ui/Button';\nimport { Button as Again } from './ui/Button';\n",
    });
    expect(found.components).toEqual([
      {
        id: 'src/ui/Button.tsx#Button',
        name: 'Button',
        file: 'src/ui/Button.tsx',
        line: 1,
        end: 3,
        page: false,
        uses: ['src/A.tsx'],
      },
    ]);
    expect(found.complete).toBe(true);
  });

  it('follows an alias, a rename, a default under another name and two index files', async () => {
    const uses = await usesOf(
      {
        'tsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
        'src/ui/forms/Input.tsx': 'export default function Input() {\n  return <input />;\n}\n',
        'src/ui/forms/index.ts': "export { default as Field } from './Input';\n",
        'src/ui/index.ts': "export * from './forms';\n",
        'src/A.tsx': "import { Field as F } from '@/ui';\n",
        'src/B.tsx': "import Whatever from './ui/forms/Input';\n",
        'src/C.tsx': "import { Field } from './ui/forms';\nimport Input from './ui/forms/Input';\n",
      },
      'src/ui/forms/Input.tsx#Input',
    );
    expect(uses).toEqual(['src/A.tsx', 'src/B.tsx', 'src/C.tsx']);
  });

  it('follows what a file imports and then exports', async () => {
    const uses = await usesOf(
      {
        'src/Card.tsx': component('Card'),
        'src/index.ts': "import { Card } from './Card';\nexport { Card as Panel };\n",
        'src/A.tsx': "import { Panel } from './index';\n",
      },
      'src/Card.tsx#Card',
    );
    expect(uses).toContain('src/A.tsx');
  });

  it('counts a namespace import for those it writes', async () => {
    const found = await index({
      'src/ui/Button.tsx': component('Button'),
      'src/ui/Card.tsx': component('Card'),
      'src/ui/index.ts': "export * from './Button';\nexport * from './Card';\n",
      'src/A.tsx': "import * as UI from './ui';\nexport default function A() {\n  return <UI.Button />;\n}\n",
    });
    const uses = Object.fromEntries(found.components.map((c) => [c.name, c.uses]));
    expect(uses.Button).toEqual(['src/A.tsx']);
    expect(uses.Card).toEqual([]);
  });

  it('counts no test or story as a use, and ends a circle of export *', async () => {
    const uses = await usesOf(
      {
        'src/Card.tsx': component('Card'),
        'src/a.ts': "export * from './b';\nexport * from './Card';\n",
        'src/b.ts': "export * from './a';\n",
        'src/Card.test.tsx': "import { Card } from './Card';\n",
        'src/Card.stories.tsx': "import { Card } from './Card';\n",
        'src/A.tsx': "import { Card, Missing } from './b';\nimport { Button } from 'some-package';\n",
      },
      'src/Card.tsx#Card',
    );
    expect(uses).toEqual(['src/A.tsx']);
  });

  it('keeps at most 500, the most used first', async () => {
    const many = Array.from({ length: 510 }, (_, i) => component(`Part${i}x`)).join('');
    const found = await index({ 'src/many.tsx': many, 'src/A.tsx': "import { Part509x } from './many';\n" });
    expect(found.components).toHaveLength(500);
    expect(found.components[0]?.name).toBe('Part509x');
  });

  it('says it is not complete when it ran out of budget', async () => {
    const found = await index(
      { 'src/A.tsx': component('Alpha'), 'src/B.tsx': component('Beta') },
      { ...BUDGET, files: 1 },
    );
    expect(found.complete).toBe(false);
    expect(found.components).toHaveLength(1);
  });
});

describe('componentIndex: which files are pages', () => {
  const pagesOf = async (files: Record<string, string>) => {
    const found = await index(files);
    return { pages: found.pages, flagged: found.components.filter((c) => c.page).map((c) => c.name) };
  };

  it('takes a route file', async () => {
    expect(
      await pagesOf({
        'package.json': '{ "dependencies": { "next": "1" } }',
        'app/orders/[id]/page.tsx': 'export default function Order() {\n  return <div />;\n}\n',
        'app/Card.tsx': component('Card'),
      }),
    ).toEqual({ pages: ['app/orders/[id]/page.tsx'], flagged: ['Order'] });
  });

  it('takes the component a router names, lazily loaded or not', async () => {
    expect(
      await pagesOf({
        'src/Home.tsx': component('Home'),
        'src/About.tsx': 'export default function About() {\n  return <div />;\n}\n',
        'src/Late.tsx': 'export default function Late() {\n  return <div />;\n}\n',
        'src/Lazy.tsx': 'export default function Lazy() {\n  return <div />;\n}\n',
        'src/Card.tsx': component('Card'),
        'src/routes.tsx': [
          "import { Home } from './Home';",
          "const Slow = lazy(() => import('./Lazy'));",
          "import About from './About';",
          "import { Card } from './Card';",
          'export const router = createBrowserRouter([',
          "  { path: '/', Component: Home },",
          "  { path: '/about', element: <About /> },",
          "  { path: '/late', lazy: () => import('./Late') },",
          "  { path: '/slow', element: <Slow /> },",
          ']);',
        ].join('\n'),
      }),
    ).toEqual({
      pages: ['src/About.tsx', 'src/Home.tsx', 'src/Late.tsx', 'src/Lazy.tsx'],
      flagged: ['About', 'Home', 'Late', 'Lazy'],
    });
  });

  it('takes the entry index.html loads, with the one component it renders', async () => {
    expect(
      await pagesOf({
        'index.html': '<script type="module" src="/src/main.tsx"></script>',
        'src/main.tsx': "import { App } from './App';\ncreateRoot(el).render(<StrictMode><App /></StrictMode>);\n",
        'src/App.tsx': component('App'),
      }),
    ).toEqual({ pages: ['src/App.tsx', 'src/main.tsx'], flagged: ['App'] });
  });

  it('takes no component of an entry that renders two', async () => {
    expect(
      await pagesOf({
        'index.html': '<script type="module" src="/src/main.tsx"></script>',
        'src/main.tsx': [
          "import { App } from './App';",
          "import { Theme } from './Theme';",
          'createRoot(el).render(<Theme><App /></Theme>);',
        ].join('\n'),
        'src/App.tsx': component('App'),
        'src/Theme.tsx': component('Theme'),
      }),
    ).toEqual({ pages: ['src/main.tsx'], flagged: [] });
  });
});
