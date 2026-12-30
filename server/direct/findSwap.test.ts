import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Edit } from '../../src/shared/edit.ts';
import { planFor } from './findSwap.ts';

// What the page's own word of where an element is written may decide (SPEC.md section 6b): which of several lists found
// without it, each on a tag with exactly the element's classes. Nothing else.

let root: string;
const put = async (rel: string, text: string) => {
  await fs.mkdir(path.dirname(path.join(root, rel)), { recursive: true });
  await fs.writeFile(path.join(root, rel), text);
};
const edit = (source: string | null, element: object = {}): Edit => ({
  id: 'e1',
  framework: 'react',
  css: 'tailwind',
  status: 'pending',
  element: {
    source,
    page: '/',
    selector: 'p',
    classes: 'card p-4',
    text: '3',
    html: '<p class="card p-4">',
    ...element,
  },
  changes: [{ prop: 'padding-top', from: 'p-4', to: 'p-6' }],
});
/** Where it would be written, `file:line`, or why nowhere. */
const placed = async (source: string | null, element?: object) => {
  const answer = await planFor(root, edit(source, element));
  return 'refused' in answer ? answer.refused.reason : `${answer.plan.file}:${answer.plan.line}`;
};

const LIST = 'const A = () => (\n  <p className="p-4 card">{n}</p>\n);\n';
beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-find-')));
  await put('package.json', '{}');
  await put('src/A.tsx', LIST);
  await put('src/B.tsx', LIST);
});
afterEach(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));

describe('where the page says an element is written', () => {
  it('tells one of several lists that read alike', async () => {
    expect(await placed(null)).toBe('several');
    expect(await placed('src/A.tsx:2:3')).toBe('src/A.tsx:2');
    expect(await placed('src/B.tsx:2:3')).toBe('src/B.tsx:2');
  });

  it('tells one of two in one file, on one line', async () => {
    await fs.rm(path.join(root, 'src/B.tsx'));
    await put('src/A.tsx', 'const a = <><p className="p-4 card" /><p id="b" className="p-4 card" /></>;');
    const second = (await fs.readFile(path.join(root, 'src/A.tsx'), 'utf8')).lastIndexOf('p-4');
    const answer = await planFor(root, edit('src/A.tsx:1:39'));
    expect(answer).toMatchObject({ plan: { swaps: [{ offset: second }] } });
    expect(await placed('src/A.tsx:1:40')).toBe('several');
  });

  it.each([
    ['a file with no such list', 'src/C.tsx:2:3'],
    ['a file that is not there', 'src/none.tsx:2:3'],
    ['another line', 'src/A.tsx:1:3'],
    ['another column', 'src/A.tsx:2:4'],
    ['a path out of the project', '../A.tsx:2:3'],
    ['the same file written another way', 'src/../src/A.tsx:2:3'],
  ])('tells nothing when it names %s', async (_name, source) => {
    await put('src/C.tsx', 'const c = 1;\n  <p className="flex">');
    expect(await placed(source)).toBe('several');
  });

  it('tells nothing when it is only the place of what is around the element', async () => {
    expect(await placed(null, { sourceWithin: 'src/A.tsx:2:3' })).toBe('several');
  });

  it('does not pick a helper’s string, whose other arguments may be what sets the class', async () => {
    await put('src/A.tsx', "const A = (p) => (\n  <p className={cn('p-4 card', p.className)} />\n);\n");
    expect(await placed('src/A.tsx:2:3')).toBe('several');
  });

  it('does not outweigh a condition, a search that missed something or a list on another kind of tag', async () => {
    await put('src/B.tsx', LIST.replace('<p ', '<span ').replace('</p>', '</span>'));
    expect(await placed('src/B.tsx:2:3')).toBe('tag');
    await put('src/C.tsx', "const c = cn('card', on && 'p-4');");
    expect(await placed('src/A.tsx:2:3')).toBe('conditional');
    await fs.rm(path.join(root, 'src/C.tsx'));
    const away = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-away-'));
    await fs.symlink(away, path.join(root, 'src/away'));
    expect(await placed('src/A.tsx:2:3')).toBe('link');
    await fs.rm(away, { recursive: true });
  });

  it('reaches no list in a build’s output, in packages or in a comment', async () => {
    await put('dist/D.jsx', LIST);
    await put('node_modules/x/D.jsx', LIST);
    expect(await placed('dist/D.jsx:2:3')).toBe('several');
    expect(await placed('node_modules/x/D.jsx:2:3')).toBe('several');
    await put('src/B.tsx', `/*\n  <p className="p-4 card">\n*/`);
    expect(await placed('src/B.tsx:2:3')).toBe('comment');
  });

  it('never makes less certain what was certain, nor picks against the element’s text', async () => {
    const text = 'Pick the plan that suits you';
    await put('src/B.tsx', LIST.replace('{n}', text));
    expect(await placed(null, { text })).toBe('src/B.tsx:2');
    expect(await placed('src/B.tsx:2:3', { text })).toBe('src/B.tsx:2');
    expect(await placed('src/A.tsx:2:3', { text })).toBe('several');
    await fs.rm(path.join(root, 'src/A.tsx'));
    expect(await placed('src/none.tsx:9:9')).toBe('src/B.tsx:2');
  });
});

describe('a change for every use of a component', () => {
  const BUTTON =
    'export function Button({className,children}) {\n  return <button className={className}>{children}</button>;\n}\n';
  const every = (more: object = {}): Edit => {
    const base = edit('src/Button.tsx:2:10', {
      selector: 'button',
      classes: 'btn p-4',
      text: 'Save',
      html: '<button class="btn p-4">',
    });
    const componentReach = { name: 'Button', file: 'src/Button.tsx', line: 1, reach: 'every' as const, ...more };
    return { ...base, componentReach } as Edit;
  };
  const said = async (e: Edit) => {
    const answer = await planFor(root, e);
    return 'refused' in answer ? answer.refused : `${answer.plan.file}:${answer.plan.line}`;
  };
  beforeEach(async () => {
    await put('src/Button.tsx', BUTTON);
    await put('src/Home.tsx', 'const Home = () => (\n <Button className="btn p-4">Save</Button>\n);\n');
  });

  it('is never written at one of its uses, where a change with no reach still is', async () => {
    expect(await said(every())).toMatchObject({
      reason: 'everyElsewhere',
      why: expect.stringContaining('outside the component'),
    });
    const { componentReach: _, ...plain } = every() as Edit & { componentReach?: object };
    expect(await said(plain as Edit)).toBe('src/Home.tsx:2');
  });

  it('is written in the component’s own lines, and not in another’s in its file', async () => {
    await fs.rm(path.join(root, 'src/Home.tsx'));
    const list = BUTTON.replace('{className}>', '"btn p-4">').replace('({className,', '({');
    await put('src/Button.tsx', list);
    expect(await said(every())).toBe('src/Button.tsx:2');
    await put(
      'src/Button.tsx',
      `${BUTTON}export const Save = () => (\n  <Button className="btn p-4">Save</Button>\n);\n`,
    );
    expect(await said(every())).toMatchObject({ reason: 'everyElsewhere' });
    // Not where the component can't be found in its file any more, either.
    await put('src/Button.tsx', list.replace('Button(', 'Push('));
    expect(await said(every())).toMatchObject({ reason: 'everyElsewhere' });
  });
});
