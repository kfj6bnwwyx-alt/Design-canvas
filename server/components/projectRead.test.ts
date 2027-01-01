import { afterEach, describe, expect, it } from 'vitest';
import { BUDGET } from '../direct/sourceSearch.ts';
import { listOf } from './listOf.ts';
import { removeProject, writeProject } from './project.testing.ts';
import { readProject } from './projectRead.ts';
import { MAX_CODE } from './sourceCode.ts';

const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map(removeProject));
});

async function index(files: Record<string, string>, budget = BUDGET) {
  const root = await writeProject(files);
  made.push(root);
  return (await readProject(root, budget)).index;
}

const component = (name: string) => `export function ${name}() {\n  return <div />;\n}\n`;
const usesOf = async (files: Record<string, string>, id: string) =>
  (await index(files)).components.find((c) => c.id === id)?.uses;

describe('readProject: who uses what', () => {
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
        maybePage: false,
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
    expect(uses).toEqual(['src/A.tsx']);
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

  it('keeps every component, the most used first', async () => {
    const many = Array.from({ length: 510 }, (_, i) => component(`Part${i}x`)).join('');
    const found = await index({ 'src/many.tsx': many, 'src/A.tsx': "import { Part509x } from './many';\n" });
    expect(found.components).toHaveLength(510);
    expect(found.components[0]?.name).toBe('Part509x');
  });

  it('reads past a large file only when it uses nothing', async () => {
    const files = { 'src/A.tsx': component('Alpha'), 'src/lib.js': 'x();'.repeat(MAX_CODE / 4 + 1) };
    expect((await index(files)).complete).toBe(true);
    const using = { ...files, 'src/lib.js': `import { Alpha } from './A';\n${files['src/lib.js']}` };
    expect((await index(using)).complete).toBe(false);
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

describe('readProject: which files are pages', () => {
  const pagesOf = async (files: Record<string, string>) => {
    const found = await index(files);
    const named = (which: 'page' | 'maybePage') => found.components.filter((c) => c[which]).map((c) => c.name);
    return {
      pages: found.pages,
      flagged: named('page'),
      maybe: [found.maybePages, named('maybePage').sort()],
      routes: found.routes,
    };
  };

  it('takes a route file', async () => {
    expect(
      await pagesOf({
        'package.json': '{ "dependencies": { "next": "1" } }',
        'app/orders/[id]/page.tsx': 'export default function Order() {\n  return <div />;\n}\n',
        'app/Card.tsx': component('Card'),
      }),
    ).toEqual({
      pages: ['app/orders/[id]/page.tsx'],
      flagged: ['Order'],
      maybe: [[], []],
      routes: { 'app/orders/[id]/page.tsx': ['/orders/:id'] },
    });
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
      maybe: [[], []],
      routes: {
        'src/About.tsx': ['/about'],
        'src/Home.tsx': ['/'],
        'src/Late.tsx': ['/late'],
        'src/Lazy.tsx': ['/slow'],
      },
    });
  });

  it('takes the entry index.html loads, with the one component it renders', async () => {
    expect(
      await pagesOf({
        'index.html': '<script type="module" src="/src/main.tsx"></script>',
        'src/main.tsx': "import { App } from './App';\ncreateRoot(el).render(<StrictMode><App /></StrictMode>);\n",
        'src/App.tsx': component('App'),
      }),
    ).toEqual({ pages: ['src/App.tsx', 'src/main.tsx'], flagged: ['App'], maybe: [[], []], routes: {} });
  });

  it('says that each of two an entry renders may be the page', async () => {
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
    ).toEqual({
      pages: ['src/main.tsx'],
      flagged: [],
      maybe: [
        ['src/App.tsx', 'src/Theme.tsx'],
        ['App', 'Theme'],
      ],
      routes: {},
    });
  });

  const routed = (routes: string) => ({
    'src/App.tsx': `import { Dash } from './Dash';\nimport { Around } from './Around';\nexport const App = () => (\n  <Routes>${routes}</Routes>\n);\n`,
    'src/Dash.tsx': component('Dash'),
    'src/Around.tsx': component('Around'),
  });

  it('says of a layout the same whichever router has it', async () => {
    const layout = await pagesOf(routed('<Route element={<Around />}><Route path="/" element={<Dash />} /></Route>'));
    expect(layout).toMatchObject({ flagged: ['Dash'], maybe: [['src/Around.tsx'], ['Around']] });
    const next = await pagesOf({
      'package.json': '{ "dependencies": { "next": "1" } }',
      'app/page.tsx': 'export default function Page() {}\n',
      'app/layout.tsx': 'export default function Around() {}\n',
    });
    expect(next).toMatchObject({ flagged: ['Page'], maybe: [['app/layout.tsx'], ['Around']] });
  });

  it('says that both a guard and the page it is round may be the page', async () => {
    const found = await pagesOf(routed('<Route path="/" element={<Around><Dash /></Around>} />'));
    expect(found).toMatchObject({
      flagged: [],
      maybe: [
        ['src/Around.tsx', 'src/Dash.tsx'],
        ['Around', 'Dash'],
      ],
    });
  });

  it('says that a page another file uses as well may be a part', async () => {
    const found = await pagesOf({
      ...routed('<Route path="/" element={<Dash />} />'),
      'src/Other.tsx': "import { Dash } from './Dash';\nexport const Other = () => <Dash />;\n",
    });
    expect(found.maybe[1]).toEqual(['Dash']);
  });

  const layoutsOf = async (files: Record<string, string>) =>
    (await index(files)).components
      .filter((c) => c.layout)
      .map((c) => c.name)
      .sort();

  it('knows a wrapper round a route, and what holds other routes, as layouts', async () => {
    expect(await layoutsOf(routed('<Route path="/" element={<Around><Dash /></Around>} />'))).toEqual(['Around']);
    const nested = '<Route element={<Around />}><Route path="/" element={<Dash />} /></Route>';
    expect(await layoutsOf(routed(nested))).toEqual(['Around']);
    // Still one that may be a page, so it is in no list of the components.
    const found = await index(routed(nested));
    expect(listOf(found).components.map((c) => c.name)).not.toContain('Around');
  });

  it('knows no layout in what could be a page or a part', async () => {
    const wrapper = '<Route path="/" element={<Around><Dash /></Around>} />';
    const other = "import { Around } from './Around';\nexport const Other = () => <Around />;\n";
    expect(await layoutsOf({ ...routed(wrapper), 'src/Other.tsx': other })).toEqual([]);
    const both = `${wrapper}<Route path="/a" element={<Around />} />`;
    expect(await layoutsOf(routed(both))).toEqual([]);
    expect(await layoutsOf(routed('<Route path="/" element={ok ? <Around /> : <Dash />} />'))).toEqual([]);
  });

  it('knows the layouts a framework names, not what it shows in place of a page', async () => {
    const part = (name: string) => `export default function ${name}() {}\n`;
    expect(
      await layoutsOf({
        'package.json': '{ "dependencies": { "next": "1" } }',
        'app/page.tsx': part('Page'),
        'app/layout.tsx': `${part('Root')}export function Aside() {}\n`,
        'app/template.tsx': part('Template'),
        'app/loading.tsx': part('Loading'),
        'app/error.tsx': part('Oops'),
        'app/_old/layout.tsx': part('Old'),
        'pages/_app.tsx': part('MyApp'),
        'pages/_document.tsx': part('Doc'),
      }),
    ).toEqual(['MyApp', 'Root', 'Template']);
  });

  it('knows React Router’s root and what its routes.ts names as a layout', async () => {
    expect(
      await layoutsOf({
        'app/routes.ts': [
          "import { layout, index } from '@react-router/dev/routes';",
          "export default [layout('routes/shell.tsx', [index('routes/home.tsx')])];",
        ].join('\n'),
        'app/root.tsx':
          'export function Layout() {}\nexport function ErrorBoundary() {}\nexport default function Root() {}\n',
        'app/routes/shell.tsx': 'export default function Shell() {}\n',
        'app/routes/home.tsx': 'export default function Home() {}\n',
      }),
    ).toEqual(['Layout', 'Root', 'Shell']);
  });

  it('knows no layout among the files of a folder of routes read by its names', async () => {
    expect(
      await layoutsOf({
        'app/routes.ts': "import { flatRoutes } from '@react-router/fs-routes';\nexport default flatRoutes();\n",
        'app/routes/_shell.tsx': 'export default function Shell() {}\n',
      }),
    ).toEqual([]);
  });

  it("reads React Router's routes.ts, with the root round them all", async () => {
    const found = await pagesOf({
      'app/routes.ts':
        "import { index } from '@react-router/dev/routes';\nexport default [index('routes/home.tsx')];\n",
      'app/root.tsx': 'export default function Root() {}\n',
      'app/routes/home.tsx': 'export default function Home() {}\n',
    });
    expect(found).toEqual({
      pages: ['app/routes/home.tsx'],
      flagged: ['Home'],
      maybe: [['app/root.tsx'], ['Root']],
      routes: { 'app/routes/home.tsx': ['/'] },
    });
  });

  it('says that any file of a folder of routes read by its names may be a page', async () => {
    const found = await pagesOf({
      'app/routes.ts': "import { flatRoutes } from '@react-router/fs-routes';\nexport default flatRoutes();\n",
      'app/routes/home.tsx': 'export default function Home() {}\n',
    });
    expect(found.maybe[1]).toEqual(['Home']);
  });

  it('says that what a file with an entry of its own shows may be the page, or a pop-up', async () => {
    const found = await pagesOf({
      'src/index.tsx': "import { App } from './App';\ncreateRoot(el).render(<App />);\n",
      'src/App.tsx': component('App'),
    });
    expect(found).toMatchObject({ pages: [], maybe: [['src/App.tsx', 'src/index.tsx'], ['App']] });
  });
});

it('says which files take a component sheet’s folder in, which would have it ship', async () => {
  const root = await writeProject({ 'src/all.ts': "export const all = import.meta.glob('/.*/*.tsx');\n" });
  made.push(root);
  expect((await readProject(root, BUDGET)).takesSheet).toEqual(['src/all.ts']);
});
