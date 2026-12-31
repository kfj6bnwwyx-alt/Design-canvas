import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NEEDS_STORYBOOK, SHEET_MARK, SHEET_SCRIPT } from '../../src/shared/componentSheet.ts';
import type { StoryRead } from '../stories.ts';
import { ComponentReader } from './componentReader.ts';
import { removeProject, writeProject } from './project.testing.ts';
import { ComponentSheets, type SheetHost } from './sheets.ts';

const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map(removeProject));
});

const BUTTON = `type Props = { tone?: 'calm' | 'loud'; busy?: boolean };
export function Button({ tone = 'calm', busy }: Props) {
  return <button className={tone} disabled={busy} />;
}
`;
const APP = {
  'package.json': JSON.stringify({
    scripts: { build: 'vite build' },
    dependencies: { react: '19', 'react-dom': '19' },
  }),
  'index.html': '<div id="root"></div><script type="module" src="/src/main.tsx"></script>',
  'vite.config.ts': "import { defineConfig } from 'vite';\nexport default defineConfig({ base: '/shop/' });\n",
  'src/main.tsx':
    "import { createRoot } from 'react-dom/client';\nimport { App } from './App';\ncreateRoot(document.body).render(<App />);\n",
  'src/App.tsx':
    "import { Badge } from './Badge';\nimport { Button } from './Button';\nexport function App() {\n  return <><Button /><Badge /></>;\n}\n",
  'src/Button.tsx': BUTTON,
  'src/Badge.tsx': 'export function Badge() {\n  return <b>1</b>;\n}\n',
};
const ID = 'src/Button.tsx#Button';
const PAGE = '.canvas-sheet/Button.html';
const NO_STORYBOOK: StoryRead = { stories: [], storybook: false };

async function sheets(files: Record<string, string> = {}, host: Partial<SheetHost> = {}) {
  const root = await writeProject({ ...APP, ...files });
  made.push(root);
  const app = { stories: async () => NO_STORYBOOK, whyNotServed: async () => null, ...host };
  return { root, on: new ComponentSheets(root, new ComponentReader(root, () => null), app) };
}

/** An entry as Claude is told to write it. */
const entry = (name: string, file = 'Button', more = '') => {
  const component = name.split('/')[0];
  return `  { name: '${name}', component: '${component}', page: '${component}', ${more}load: () => import('../src/${file}.tsx'), draw: () => null },\n`;
};
const ALL = ['Button/calm/default', 'Button/calm/busy', 'Button/loud/default', 'Button/loud/busy'];
const page = (entries: string[]) => ({
  '.canvas-sheet/index.html': `<!-- ${SHEET_MARK} -->`,
  [PAGE]: `<!-- ${SHEET_MARK} -->`,
  [SHEET_SCRIPT]: `// ${SHEET_MARK}\nconst CELLS = [\n${entries.join('')}];\n`,
});
const written = (names: string[]) => page(names.map((name) => entry(name)));

describe('how a sheet can be shown', () => {
  it('is as stories with Storybook, on a page in a Vite app on this machine, or not at all', async () => {
    const storybook = async () => ({ stories: [{ id: 'a--b', title: 'A', name: 'B' }], storybook: true });
    expect(await (await sheets({}, { stories: storybook })).on.way()).toEqual({ way: 'stories', why: null });
    // One with no story yet is a Storybook all the same.
    const empty = async () => ({ stories: [], storybook: true });
    expect(await (await sheets({}, { stories: empty })).on.way()).toEqual({ way: 'stories', why: null });
    expect(await (await sheets()).on.way()).toEqual({ way: 'page', why: null });
    const elsewhere = { whyNotServed: async () => ({ why: null }) };
    expect(await (await sheets({}, elsewhere)).on.way()).toEqual({ way: 'none', why: null });
    expect(await (await sheets({ 'vite.config.ts': '', 'index.html': '' })).on.way()).toEqual({
      way: 'none',
      why: null,
    });
  });

  it('isn’t known while the app’s stories couldn’t be read: that is not the same as none', async () => {
    const stories = async () => ({ stories: [], storybook: null, why: 'the app answered 500' });
    expect(await (await sheets({}, { stories })).on.way()).toEqual({
      way: 'none',
      why: 'The canvas couldn’t read the app’s stories: the app answered 500.',
      again: true,
    });
  });

  it('is not at all where the app isn’t the project’s own server, asked under its base', async () => {
    const asked: string[] = [];
    const whyNotServed = async (base: string) => {
      asked.push(base);
      return { why: 'Another server.' };
    };
    expect(await (await sheets({}, { whyNotServed })).on.way()).toEqual({ way: 'none', why: 'Another server.' });
    expect(asked).toEqual(['/shop/']);
  });

  it('is not at all, and says why, where the build may take the page', async () => {
    const input =
      "import { globSync } from 'node:fs';\nexport default { build: { rollupOptions: { input: globSync('*.html') } } };";
    const { way, why } = await (await sheets({ 'vite.config.ts': input })).on.way();
    expect([way, why]).toEqual(['none', expect.stringContaining('every HTML file')]);
    const globs = await sheets({ 'src/all.ts': "export const all = import.meta.glob('/.*/*.tsx');\n" });
    expect(await globs.on.way()).toEqual({ way: 'none', why: expect.stringContaining('src/all.ts') });
    // What takes in the source doesn't reach it.
    const source = await sheets({ 'src/all.ts': "export const all = import.meta.glob('./**/*.tsx');\n" });
    expect(await source.on.way()).toEqual({ way: 'page', why: null });
  });

  it('is not at all where a file of the page’s name is someone’s own, or a link', async () => {
    const own = await sheets({ [SHEET_SCRIPT]: 'export const mine = 1;\n' });
    const left = 'is already in the project and isn’t the canvas’s, so it is left alone.';
    expect(await own.on.way()).toEqual({ way: 'none', why: `${SHEET_SCRIPT} ${left}` });
    const html = await sheets({ [PAGE]: '<p>mine' });
    expect(await html.on.request({ key: 'k', component: ID })).toBe(`${PAGE} ${left}`);
    const { root, on } = await sheets();
    await fs.symlink(path.join(root, 'src'), path.join(root, '.canvas-sheet'));
    expect(await on.way()).toEqual({ way: 'none', why: `.canvas-sheet ${left}` });
  });
});

const plan = {
  title: 'Button sheet',
  path: `/shop/${PAGE}`,
  cells: 4,
  names: ALL,
  left: 0,
  out: 0,
  broken: null,
  why: null,
  newFolder: false,
};

describe('the folder a first sheet makes', () => {
  const isNew = async (files: Record<string, string>) => (await (await sheets(files)).on.plan(ID))?.newFolder;

  it('is new where it isn’t there and .gitignore doesn’t ignore it', async () => {
    expect(await isNew({})).toBe(true);
    expect(await isNew({ '.gitignore': 'dist\nnode_modules/\n' })).toBe(true);
    expect(await isNew({ '.gitignore': 'dist\n.canvas-sheet/\n' })).toBe(false);
    expect(await isNew(written(ALL))).toBe(false);
  });
});

describe('what a sheet has', () => {
  it('is a component’s examples, and which of them its page hasn’t yet', async () => {
    expect(await (await sheets()).on.plan(ID)).toEqual({ ...plan, missing: 4, paged: false, newFolder: true });
    const some = await sheets(written(ALL.slice(0, 3)));
    expect(await some.on.plan(ID)).toEqual({ ...plan, missing: 1, paged: true });
  });

  it('is one of each on the sheet of them all', async () => {
    const { on } = await sheets(written(['Button/calm/default']));
    expect(await on.plan(null)).toEqual({
      ...plan,
      title: 'Component sheet',
      path: '/shop/.canvas-sheet/index.html',
      cells: 2,
      names: ['Badge/default', 'Button/calm/default'],
      missing: 1,
      paged: true,
    });
  });

  it('is nothing for a component that isn’t there', async () => {
    expect(await (await sheets()).on.plan('src/Gone.tsx#Gone')).toBeNull();
  });
});

describe('a page the project has moved on from', () => {
  const MOVED = {
    'src/Button.tsx': '',
    'src/ui/Button.tsx': BUTTON,
    'src/App.tsx': APP['src/App.tsx'].replace('./Button', './ui/Button'),
  };

  it('is broken where a component’s file has moved, and all of its examples are to be written again', async () => {
    const { root, on } = await sheets({ ...written(ALL), ...MOVED });
    await fs.rm(path.join(root, 'src/Button.tsx'));
    const id = 'src/ui/Button.tsx#Button';
    const broken = 'The sheet’s page can’t open: Button is no longer at src/Button.tsx.';
    expect(await on.plan(id)).toEqual({ ...plan, missing: 4, paged: true, broken });
    expect(await on.request({ key: 'k', component: id })).toMatchObject({
      cells: { length: 4 },
      out: [],
      exists: true,
    });
    // On the sheet of them all one of the four stands for it: the others go, or the page still wouldn't open.
    const all = await on.request({ key: 'k', component: null });
    expect(all).toMatchObject({ out: ALL.slice(1) });
  });

  it('is broken where any component on it is gone, whichever sheet is asked for, and is mended by taking it out', async () => {
    const names = [...ALL.map((name) => entry(name)), entry('Gone/default', 'Gone'), entry('Lost/default', 'Lost')];
    const { on } = await sheets(page(names));
    const broken = 'The sheet’s page can’t open: Gone is no longer at src/Gone.tsx, and 1 more of its files are gone.';
    expect(await on.plan(ID)).toEqual({ ...plan, missing: 0, out: 2, paged: true, broken });
    expect(await on.request({ key: 'k', component: ID })).toMatchObject({
      cells: [],
      out: ['Gone/default', 'Lost/default'],
    });
  });

  it('is broken by a stylesheet that is gone', async () => {
    const files = written(ALL);
    const styled = files[SHEET_SCRIPT].replace('\n', "\nimport '../src/old.css';\n");
    const { on } = await sheets({ ...files, [SHEET_SCRIPT]: styled });
    expect(await on.plan(ID)).toMatchObject({ broken: 'The sheet’s page can’t open: src/old.css is gone.' });
  });

  it('has an example of a variant that is gone taken out', async () => {
    const { on } = await sheets(written([...ALL, 'Button/quiet/default']));
    expect(await on.plan(ID)).toMatchObject({ missing: 0, out: 1, broken: null });
    expect(await on.request({ key: 'k', component: ID })).toMatchObject({ cells: [], out: ['Button/quiet/default'] });
  });

  it('has examples written again whose mark for props that couldn’t be read isn’t as it is now', async () => {
    const unread = `import type { More } from 'elsewhere';\n${BUTTON.replace('}: Props', ', ...rest }: Props & More')}`;
    const { on } = await sheets({ ...written(ALL), 'src/Button.tsx': unread });
    const asked = await on.request({ key: 'k', component: ID });
    expect(asked).toMatchObject({ cells: ALL.map((name) => ({ name, unread: true })) });
    const marked = page(ALL.map((name) => entry(name, 'Button', 'unread: true, ')));
    expect(await (await sheets({ ...marked, 'src/Button.tsx': unread })).on.plan(ID)).toMatchObject({ missing: 0 });
    // Read again, they say so no more.
    expect(await (await sheets(marked)).on.plan(ID)).toMatchObject({ missing: 4 });
  });

  it('has one written again that is under another component than its own', async () => {
    const wrong = entry(ALL[0]).replace("component: 'Button'", "component: 'Btn'");
    const { on } = await sheets(page([wrong, ...ALL.slice(1).map((name) => entry(name))]));
    expect(await on.request({ key: 'k', component: ID })).toMatchObject({ cells: [{ name: ALL[0] }], out: [] });
  });
});

describe('what Claude is asked for', () => {
  const ask = { key: 'k', component: ID };

  it('is the examples that aren’t there, by the project as it is now', async () => {
    const { on } = await sheets(written(ALL.slice(0, 3)));
    const cell = { id: ID, component: 'Button', row: 'loud', column: 'busy', props: { tone: 'loud', busy: true } };
    expect(await on.request(ask)).toEqual({
      ...ask,
      title: 'Button sheet',
      path: `/shop/${PAGE}`,
      page: 'Button',
      exists: true,
      paged: true,
      out: [],
      cells: [{ name: ALL[3], page: 'Button', ...cell }],
    });
    expect(await (await sheets()).on.request({ key: 'k', component: null })).toMatchObject({
      title: 'Component sheet',
      page: 'index',
      exists: false,
      cells: [{ component: 'Badge' }, { component: 'Button', each: true }],
    });
  });

  it('is only the page where the script has it all', async () => {
    const { [SHEET_SCRIPT]: script } = written(ALL);
    const { on } = await sheets({ [SHEET_SCRIPT]: script });
    expect(await on.request(ask)).toMatchObject({ exists: true, paged: false, cells: [] });
  });

  it('is no more than a request may hold, the rest being asked for next', async () => {
    const long = Array.from({ length: 30 }, (_, i) => `v${i}: '${'x'.repeat(95)}' | 'b'`).join('; ');
    const wide = `type Props = { tone?: 'calm' | 'loud' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h'; a?: boolean; b?: boolean; c?: boolean; d?: boolean; ${long} };\nexport function Button({ tone = 'calm' }: Props) {\n  return <b className={tone} />;\n}\n`;
    const { on } = await sheets({
      'src/Button.tsx': wide,
      'src/App.tsx': APP['src/App.tsx'].replace('<Button />', ''),
    });
    const asked = await on.request(ask);
    expect(JSON.stringify(asked).length).toBeLessThan(140_000);
    const { length } = (asked as { cells: unknown[] }).cells;
    expect(length).toBeGreaterThan(0);
    expect(length).toBeLessThan((await on.plan(ID))?.missing ?? 0);
  });

  it('is nothing, and why, where there is no way, no such component, or nothing left to add', async () => {
    const elsewhere = { whyNotServed: async () => ({ why: null }) };
    expect(await (await sheets({}, elsewhere)).on.request(ask)).toBe(NEEDS_STORYBOOK);
    expect(await (await sheets(written(ALL))).on.request(ask)).toBe('The sheet already has all of these.');
    expect(await (await sheets()).on.request({ key: 'k', component: 'x#X' })).toBe(
      'That component isn’t in the project.',
    );
  });
});

describe('the examples options are drawn of', () => {
  it('are all of one component’s, whatever its sheet has, by an id the index has', async () => {
    const { on } = await sheets(written(ALL));
    expect(await on.examples(ID)).toMatchObject({
      name: 'Button',
      file: 'src/Button.tsx',
      path: `/shop/${PAGE}`,
      cells: ALL.map((name) => ({ name, id: ID })),
    });
    expect((await on.plan(ID))?.names).toEqual(ALL);
    expect(await on.examples('../../secret.ts#Button')).toBeNull();
    expect(await on.componentOf('Button')).toBe(ID);
    expect(await on.componentOf('Nothing')).toBeNull();
  });
});
