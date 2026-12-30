import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NEEDS_STORYBOOK, SHEET_HTML, SHEET_MARK, SHEET_SCRIPT } from '../../src/shared/componentSheet.ts';
import type { Story } from '../../src/shared/stories.ts';
import { ComponentReader } from './componentReader.ts';
import { removeProject, writeProject } from './project.testing.ts';
import { ComponentSheets } from './sheets.ts';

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

async function sheets(files: Record<string, string> = {}, { stories = [] as Story[], local = true } = {}) {
  const root = await writeProject({ ...APP, ...files });
  made.push(root);
  return { root, on: new ComponentSheets(root, new ComponentReader(root, () => null), async () => stories, local) };
}
const page = (cells: string[]) => ({
  [SHEET_HTML]: `<!-- ${SHEET_MARK} -->`,
  [SHEET_SCRIPT]: `// ${SHEET_MARK}\nconst CELLS = [${cells.map((name) => `{ name: '${name}' }`)}];\n`,
});

describe('how a sheet can be shown', () => {
  it('is as stories with Storybook, on a page in a Vite app on this machine, or not at all', async () => {
    const story = { id: 'a--b', title: 'A', name: 'B' };
    expect(await (await sheets({}, { stories: [story] })).on.way()).toEqual({ way: 'stories', why: null });
    expect(await (await sheets()).on.way()).toEqual({ way: 'page', why: null });
    expect(await (await sheets({}, { local: false })).on.way()).toEqual({ way: 'none', why: null });
    expect(await (await sheets({ 'vite.config.ts': '', 'index.html': '' })).on.way()).toEqual({
      way: 'none',
      why: null,
    });
  });

  it('is not at all, and says why, where the build may take the page', async () => {
    const input =
      "import { globSync } from 'node:fs';\nexport default { build: { rollupOptions: { input: globSync('*.html') } } };";
    const { way, why } = await (await sheets({ 'vite.config.ts': input })).on.way();
    expect([way, why]).toEqual(['none', expect.stringContaining('every HTML file')]);
    const globs = await sheets({ 'src/all.ts': "export const all = import.meta.glob('./**/*.tsx');\n" });
    expect(await globs.on.way()).toEqual({ way: 'none', why: expect.stringContaining('src/all.ts') });
  });

  it('is not at all where a file of the page’s name is someone’s own, or a link', async () => {
    const own = await sheets({ [SHEET_SCRIPT]: 'export const mine = 1;\n' });
    const left = 'is already in the project and isn’t the canvas’s, so it is left alone.';
    expect(await own.on.way()).toEqual({ way: 'none', why: `${SHEET_SCRIPT} ${left}` });
    const { root, on } = await sheets();
    await fs.symlink(path.join(root, 'index.html'), path.join(root, SHEET_HTML));
    expect(await on.way()).toEqual({ way: 'none', why: `${SHEET_HTML} ${left}` });
  });
});

describe('what a sheet has', () => {
  it('is a component’s examples, and which of them its page hasn’t yet', async () => {
    const { on } = await sheets();
    const plan = { title: 'Button sheet', path: '/shop/canvas-sheet.html?show=Button', cells: 4, left: 0, missing: 4 };
    expect(await on.plan(ID)).toEqual({ ...plan, why: null });
    const some = await sheets(page(['Button/calm/default', 'Button/calm/busy', 'Button/loud/default']));
    expect(await some.on.plan(ID)).toEqual({ ...plan, missing: 1, why: null });
  });

  it('is one of each on the sheet of them all', async () => {
    const { on } = await sheets(page(['Button/calm/default']));
    expect(await on.plan(null)).toEqual({
      title: 'Component sheet',
      path: '/shop/canvas-sheet.html',
      cells: 2,
      left: 0,
      missing: 1,
      why: null,
    });
  });

  it('is nothing for a component that isn’t there', async () => {
    expect(await (await sheets()).on.plan('src/Gone.tsx#Gone')).toBeNull();
  });
});

describe('what Claude is asked for', () => {
  const ask = { key: 'k', component: ID };

  it('is the examples that aren’t there, by the project as it is now', async () => {
    const { on } = await sheets(page(['Button/calm/default', 'Button/calm/busy', 'Button/loud/default']));
    expect(await on.request(ask)).toEqual({
      ...ask,
      title: 'Button sheet',
      exists: true,
      cells: [{ id: ID, component: 'Button', row: 'loud', column: 'busy', props: { tone: 'loud', busy: true } }],
    });
    expect(await (await sheets()).on.request({ key: 'k', component: null })).toMatchObject({
      title: 'Component sheet',
      exists: false,
      cells: [{ component: 'Badge' }, { component: 'Button', each: true }],
    });
  });

  it('is a page made whole again where one of its files is gone', async () => {
    const [, script] = Object.entries(page(['Button/calm/default']));
    const { on } = await sheets(Object.fromEntries([script]));
    expect(await on.request(ask)).toMatchObject({ exists: false, cells: { length: 4 } });
  });

  it('is nothing, and why, where there is no way, no such component, or nothing left to add', async () => {
    expect(await (await sheets({}, { local: false })).on.request(ask)).toBe(NEEDS_STORYBOOK);
    expect(await (await sheets({ [SHEET_HTML]: '<p>mine' })).on.request(ask)).toContain('left alone');
    const all = page(['Button/calm/default', 'Button/calm/busy', 'Button/loud/default', 'Button/loud/busy']);
    expect(await (await sheets(all)).on.request(ask)).toBe('The sheet already has all of these.');
    expect(await (await sheets()).on.request({ key: 'k', component: 'x#X' })).toBe(
      'That component isn’t in the project.',
    );
  });
});
