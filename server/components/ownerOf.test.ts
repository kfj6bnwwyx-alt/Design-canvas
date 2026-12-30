import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SHEET_MARK } from '../../src/shared/componentSheet.ts';
import { ownerOf } from './ownerOf.ts';
import { removeProject, writeProject } from './project.testing.ts';
import { readProject } from './projectRead.ts';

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
    '        <p className="lead-text">Some words from the page</p>',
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
    '  return <div className="card-box">The words of a card {children}</div>;',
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
  const project = await readProject(root);
  const ask = (el: { classes?: string; html?: string; text?: string; source?: string | null }) =>
    ownerOf(root, project, { classes: '', html: '<div>', text: '', source: null, ...el });
  return { root, project, ask };
}

describe('ownerOf: where an element is written', () => {
  const h2 = { html: '<h2 class="card-title">', classes: 'card-title' };
  const card = { html: '<div class="card-box">', classes: 'card-box' };
  const lead = { html: '<p class="lead-text">', classes: 'lead-text' };
  const unknown = (why: string) => ({ kind: 'unknown', why });

  it('takes the component a source place is in', async () => {
    const { ask } = await setup();
    expect(await ask({ ...card, source: 'src/Card.tsx:2:10' })).toEqual({
      kind: 'component',
      id: 'src/Card.tsx#Card',
      name: 'Card',
      file: 'src/Card.tsx',
      line: 2,
      declaredAt: 1,
      uses: 1,
    });
    // Nothing imports it, so it may as well be a page of a router that isn't read.
    expect(await ask({ ...h2, source: 'src/Card.tsx:8:10' })).toEqual(unknown('mayBePage'));
  });

  it('takes a page file for a page, its component included', async () => {
    const { ask } = await setup();
    expect(await ask({ ...lead, source: 'src/App.tsx:7:9' })).toEqual({ kind: 'page', file: 'src/App.tsx', line: 7 });
  });

  it('believes no source place the file does not bear out', async () => {
    const { ask, root } = await setup();
    // Another tag, another column, a class the element hasn't, a line the file hasn't, and a file changed since.
    expect(await ask({ ...card, source: 'src/Card.tsx:8:10' })).toEqual(unknown('stale'));
    expect(await ask({ ...h2, source: 'src/Card.tsx:8:9' })).toEqual(unknown('stale'));
    expect(await ask({ ...h2, classes: 'other', source: 'src/Card.tsx:8:10' })).toEqual(unknown('stale'));
    expect(await ask({ ...h2, source: 'src/Card.tsx:80:10' })).toEqual(unknown('stale'));
    await writeProject({ 'src/Card.tsx': `// Moved.\n${FILES['src/Card.tsx']}` }, root);
    expect(await ask({ ...h2, source: 'src/Card.tsx:8:10' })).toEqual(unknown('stale'));
  });

  it("can't tell for a line in no component", async () => {
    const { ask } = await setup({ 'src/a.tsx': 'const outside = <hr />;\nexport function A() {}\n' });
    expect(await ask({ html: '<hr>', source: 'src/a.tsx:1:17' })).toEqual(unknown('notFound'));
  });

  it('searches by the classes and the text when there is no source place', async () => {
    const { ask } = await setup();
    expect(await ask({ ...lead, text: 'Some words from the page' })).toEqual({
      kind: 'page',
      file: 'src/App.tsx',
      line: 7,
    });
    // The words of a tag with more than words in it aren't all there.
    expect(await ask({ ...card, text: 'The words of a card and more' })).toEqual(unknown('onlyClasses'));
  });

  it('says why it cannot tell', async () => {
    const { ask } = await setup();
    const twice = { classes: 'said-twice', html: '<p class="said-twice">' };
    expect(await ask({ ...twice, text: 'Words in neither place' })).toEqual(unknown('several'));
    expect(await ask({ html: '<div>' })).toEqual(unknown('noSource'));
    expect(await ask(lead)).toEqual(unknown('onlyClasses'));
    expect(await ask({ ...lead, text: 'Words that are elsewhere' })).toEqual(unknown('onlyClasses'));
    const nowhere = { classes: 'nowhere', html: '<p class="nowhere">' };
    expect(await ask({ ...nowhere, text: 'Words that are nowhere' })).toEqual(unknown('notFound'));
  });

  it('never calls what a package renders a part of the page', async () => {
    const { ask } = await setup();
    const owner = await ask({
      classes: 'given-to-a-package',
      html: '<div class="given-to-a-package">',
      text: 'Words of a package',
    });
    expect(owner).toEqual(unknown('notFound'));
  });

  it('is unsure when the search may have missed something', async () => {
    const { root, ask } = await setup();
    const away = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-away-'));
    made.push(away);
    await fs.symlink(away, path.join(root, 'src/linked'));
    expect(await ask({ ...lead, text: 'Some words from the page' })).toEqual(unknown('incomplete'));
  });

  it('goes by the classes for a source that is no place, or names no file of the project', async () => {
    const { ask } = await setup();
    const known = { ...lead, text: 'Some words from the page' };
    for (const source of ['../out/Card.tsx:1:1', '/etc/passwd:1:1', 'src/Gone.tsx:1:1', 'nonsense']) {
      expect(await ask({ ...known, source })).toMatchObject({ kind: 'page', line: 7 });
    }
  });

  it('says nothing of a project that could not all be read, a page included', async () => {
    const { root, project } = await setup();
    const index = { ...project.index, complete: false };
    const ask = (el: object) =>
      ownerOf(root, { ...project, index }, { classes: '', html: '', text: '', source: null, ...el });
    expect(await ask({ ...card, source: 'src/Card.tsx:2:10' })).toEqual(unknown('incomplete'));
    expect(await ask({ ...lead, source: 'src/App.tsx:7:9' })).toEqual(unknown('incomplete'));
  });
});

const main = {
  'index.html': '<script type="module" src="/src/main.tsx"></script>',
  'src/main.tsx': "import { App } from './App';\ncreateRoot(el).render(<App />);\n",
};
const button = 'export function Button({variant}){\n return <button className={`btn btn-$' + '{variant}`}/>\n}\n';
const primary = { classes: 'btn btn-primary', html: '<button class="btn btn-primary">', text: 'Save all the changes' };

describe('ownerOf: a class list that is not the element’s', () => {
  it('takes no list on another tag', async () => {
    const react = await setup({
      ...main,
      'src/App.tsx': `import {Button} from './Button';\nexport function App(){\n return <main><Button variant="primary"/><a className="btn btn-primary">${primary.text}</a></main>\n}\n`,
      'src/Button.tsx': button,
    });
    expect(await react.ask(primary)).toMatchObject({ kind: 'unknown' });
    const vue = await setup({
      'index.html': '<script type="module" src="/src/main.js"></script>',
      'src/main.js': "import App from './App.vue'\ncreateApp(App).mount('#app')\n",
      'src/App.vue': `<template>\n <base-button class="mt-4">${primary.text}</base-button>\n</template>`,
      'src/BaseButton.vue': '<template><button><slot/></button></template>',
    });
    const own = { classes: 'mt-4', html: '<button class="mt-4">', text: primary.text };
    expect(await vue.ask(own)).toMatchObject({ kind: 'unknown' });
  });

  it('takes no list whose tag does not hold the element’s own words', async () => {
    const { ask } = await setup({
      ...main,
      'src/App.tsx': 'export function App(){\n return <main><div className="container">x</div></main>\n}\n',
    });
    const el = { classes: 'container', html: '<div class="container">' };
    expect(await ask({ ...el, text: 'from a package' })).toEqual({ kind: 'unknown', why: 'onlyClasses' });
  });

  it.each([
    ['a template', button],
    ['strings put together', "export function B({v}){\n return <button className={'btn ' + kinds[v]}/>\n}\n"],
    ['a helper', "export function B({v}){\n return <button className={cn('btn', kinds[v])}/>\n}\n"],
  ])('takes no list when %s may give the same classes to the same tag', async (_, other) => {
    const app = {
      ...main,
      'src/App.tsx': `export function App(){\n return <main><button className="btn btn-primary">${primary.text}</button></main>\n}\n`,
    };
    expect(await (await setup(app)).ask(primary)).toMatchObject({ kind: 'page' });
    expect(await (await setup({ ...app, 'src/B.tsx': other })).ask(primary)).toMatchObject({ kind: 'unknown' });
  });
});

describe('ownerOf: a page or a part', () => {
  const h1 = { html: '<h1 class="h">', classes: 'h' };
  const app = (body: string) =>
    `import {Dash} from './Dash';\nimport {Guard} from './Guard';\nexport function App(){\n return ${body}\n}\n`;

  it('is unsure behind a guard, and in what an entry puts round the app', async () => {
    const dash = {
      'src/Dash.tsx': "export function Dash(){\n return <h1 className='h'>x</h1>\n}\n",
      'src/Guard.tsx': 'export function Guard({children}){\n return children\n}\n',
    };
    const guarded = await setup({
      ...main,
      ...dash,
      'src/App.tsx': app("<Routes><Route path='/' element={<Guard><Dash/></Guard>}/></Routes>"),
    });
    expect(await guarded.ask({ ...h1, source: 'src/Dash.tsx:2:9' })).toEqual({ kind: 'unknown', why: 'mayBePage' });
    const wrapped = await setup({
      ...main,
      ...dash,
      'src/main.tsx':
        "import { Dash } from './Dash';\nimport {Guard} from './Guard';\ncreateRoot(el).render(<Guard><Dash /></Guard>);\n",
    });
    expect(await wrapped.ask({ ...h1, source: 'src/Dash.tsx:2:9' })).toEqual({ kind: 'unknown', why: 'mayBePage' });
  });

  it('knows a page React Router’s routes.ts names', async () => {
    const { ask } = await setup({
      'app/routes.ts':
        "import {route,index} from '@react-router/dev/routes';\nexport default [index('routes/home.tsx')]\n",
      'app/routes/home.tsx': "export default function Home(){\n return <h1 className='h'>x</h1>\n}\n",
    });
    expect(await ask({ ...h1, source: 'app/routes/home.tsx:2:9' })).toMatchObject({ kind: 'page' });
  });

  it('takes nothing for a page that is only given to something in a file with routes', async () => {
    const { ask } = await setup({
      ...main,
      'src/App.tsx': `import {Card} from './Card';\n${app("<><Box component={Card}/><Routes><Route path='/' element={<Dash/>}/></Routes></>")}`,
      'src/Card.tsx': "export function Card(){\n return <div className='card'/>\n}\n",
      'src/Dash.tsx': "import {Card} from './Card';\nexport function Dash(){\n return <Card/>\n}\n",
    });
    const card = { html: '<div class="card">', classes: 'card', source: 'src/Card.tsx:2:9' };
    expect(await ask(card)).toMatchObject({ kind: 'component', name: 'Card', uses: 2 });
  });

  it('is unsure of what a page’s file keeps to itself', async () => {
    const { ask } = await setup({
      ...main,
      'src/App.tsx':
        "function Pill({t}){\n return <span className='pill'>{t}</span>\n}\nexport function App(){\n return <main><Pill/><Pill/></main>\n}\n",
    });
    const pill = { html: '<span class="pill">', classes: 'pill', source: 'src/App.tsx:2:9' };
    expect(await ask(pill)).toEqual({ kind: 'unknown', why: 'notExported' });
    expect(await ask({ html: '<main>', source: 'src/App.tsx:5:9' })).toMatchObject({ kind: 'page', line: 5 });
  });

  it('is unsure of lines a lone backtick may have hidden', async () => {
    const { ask } = await setup({
      'src/X.tsx':
        "export function Alpha() {\n  return <p>Tom's {a} `tick</p>;\n}\n\nexport function Beta() {\n  return <p>x</p>;\n}\nexport function Gamma() {\n  return <p>`</p>;\n}\nconst re = /['\"`]/;\nexport function Delta() {\n  return <p>x</p>;\n}\n",
    });
    expect(await ask({ html: '<p>', source: 'src/X.tsx:6:10' })).toEqual({ kind: 'unknown', why: 'notFound' });
  });
});

const PAGE = "export default function Index(){\n return <h1 className='h'>x</h1>\n}\n";
const H1 = { html: '<h1 class="h">', classes: 'h' };

describe('ownerOf: a page whose router is not read', () => {
  it.each([
    ['Remix’s own routes folder', '{"dependencies":{"@remix-run/react":"2"}}', 'app/routes/_index.tsx'],
    ['Gatsby’s pages', '{"dependencies":{"gatsby":"5"}}', 'src/pages/index.tsx'],
    ['an app under apps/web', '{"workspaces":["apps/*"]}', 'apps/web/app/page.tsx'],
  ])('is not called a component: %s', async (_, pkg, file) => {
    const { ask } = await setup({
      'package.json': pkg,
      'apps/web/package.json': '{"dependencies":{"next":"1"}}',
      [file]: PAGE,
    });
    expect(await ask({ ...H1, source: `${file}:2:9` })).toMatchObject({ kind: 'unknown' });
  });

  it('is not called a component when loaded by import.meta.glob', async () => {
    const { ask } = await setup({
      'src/app.tsx':
        'createInertiaApp({resolve: name => import.meta.glob("./Pages/**/*.tsx")[`./Pages/$' + '{name}.tsx`]()})\n',
      'src/Pages/Home.tsx': PAGE,
    });
    expect(await ask({ ...H1, source: 'src/Pages/Home.tsx:2:9' })).toMatchObject({ kind: 'unknown' });
  });
});

describe('ownerOf: a declaration hidden by a comment that is not one', () => {
  it('gives no line after it to the component before', async () => {
    const { ask } = await setup({
      ...main,
      'src/App.tsx': "import { Alpha } from './X';\nexport function App(){\n return <main><Alpha/></main>\n}\n",
      'src/X.tsx':
        "export function Alpha({ href }) {\n  const to = href.replace(/\\/*$/, '');\n  return <a href={to}>one</a>;\n}\n\nexport function Gamma() {\n  return (\n    <section>\n      {/* the title */}\n      <h2>x</h2>\n    </section>\n  );\n}\n",
    });
    expect(await ask({ html: '<h2>', source: 'src/X.tsx:10:7' })).toEqual({ kind: 'unknown', why: 'notFound' });
  });
});

describe('ownerOf: a source mark that is out of date', () => {
  const app = (x: string) => ({
    ...main,
    'src/App.tsx':
      "import { Card, Badge } from './X';\nexport function App(){\n return <main><Card/><Badge/></main>\n}\n",
    'src/X.tsx': x,
  });
  const card = { html: '<div class="card">', classes: 'card' };

  it('is refused on a tag with no class for an element with one', async () => {
    const { ask } = await setup(
      app(
        'export function Card() {\n  return <div className="card">a</div>;\n}\nexport function Badge() {\n  return <div>b</div>;\n}\n',
      ),
    );
    expect(await ask({ ...card, source: 'src/X.tsx:5:10' })).toEqual({ kind: 'unknown', why: 'stale' });
  });

  it('is refused where classes are worked out and the tag’s own words differ', async () => {
    const { ask } = await setup(
      app(
        'export function Card({ c }) {\n  return <div className={c}>apple</div>;\n}\nexport function Badge({ c }) {\n  return <div className={c}>pear</div>;\n}\n',
      ),
    );
    expect(await ask({ ...card, text: 'apple', source: 'src/X.tsx:5:10' })).toEqual({ kind: 'unknown', why: 'stale' });
    expect(await ask({ ...card, text: 'pear', source: 'src/X.tsx:5:10' })).toMatchObject({ name: 'Badge' });
  });

  it('is taken on a tag that may be given its classes', async () => {
    const { ask } = await setup(
      app(
        'export function Card(p) {\n  return <div {...p}>a</div>;\n}\nexport function Badge() {\n  return <div>b</div>;\n}\n',
      ),
    );
    expect(await ask({ ...card, source: 'src/X.tsx:2:10' })).toMatchObject({ name: 'Card' });
  });
});

it('leaves the canvas’s own sheet out of where an element may be written', async () => {
  const lead = { html: '<p class="lead-text">', classes: 'lead-text', text: 'Some words from the page' };
  const cell = 'export const cell = <p className="lead-text">Some words from the page</p>;\n';
  const own = await setup({ ...FILES, 'src/canvas-sheet.tsx': `// ${SHEET_MARK}: more.\n${cell}` });
  expect(await own.ask(lead)).toEqual(await (await setup()).ask(lead));
  const other = await setup({ ...FILES, 'src/canvas-sheet.tsx': cell });
  expect(await other.ask(lead)).toEqual({ kind: 'unknown', why: 'several' });
});
