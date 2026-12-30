import { afterEach, describe, expect, it } from 'vitest';
import { detailOf } from './partsOf.ts';
import { removeProject, writeProject } from './project.testing.ts';
import { readProject } from './projectRead.ts';

let root = '';
afterEach(() => removeProject(root));

const detail = async (files: Record<string, string>, id: string) => {
  root = await writeProject(files);
  return detailOf(root, await readProject(root), id);
};

const BUTTON = `/**
 * The main action on a page.
 * @param size how big
 */
export function Button({ size = 'md', disabled, children }: { size?: 'sm' | 'md'; disabled?: boolean; children: React.ReactNode }) {
  return <button style={{ borderRadius: 'var(--radius-control)' }} className="bg-(--accent)">{children}</button>;
}
`;

const files = {
  'index.html': '<script type="module" src="/src/main.tsx"></script>',
  'src/main.tsx': "import { App } from './App';\ncreateRoot(el).render(<App />);\n",
  'src/App.tsx': `import { Button as Go } from './ui/Button';
export function App() {
  return (
    <main>
      <Go size="sm">Save</Go>
      <Go disabled>Cancel</Go>
      <Go size={big} {...rest} />
    </main>
  );
}
`,
  'src/ui/Card.tsx': `import * as UI from './index';
export function Card() {
  return <UI.Button size="sm">Open</UI.Button>;
}
`,
  'src/ui/index.ts': "export * from './Button';\n",
  'src/ui/Button.tsx': BUTTON,
};

describe('detailOf', () => {
  it('counts the values written where it is used, whatever it is called there', async () => {
    const found = await detail(files, 'src/ui/Button.tsx#Button');
    expect(found?.parts.map((p) => [p.name, p.kind])).toEqual([
      ['size', 'variant'],
      ['disabled', 'state'],
      ['children', 'slot'],
    ]);
    const [size, disabled, children] = found?.parts ?? [];
    expect(size.fallback).toBe('md');
    expect(size.used).toEqual([{ value: 'sm', count: 2 }]);
    expect(size.inCode).toBe(1);
    expect(size.unset).toBe(1);
    expect(disabled.used).toEqual([{ value: 'true', count: 1 }]);
    expect(disabled.inCode).toBe(1);
    expect(disabled.unset).toBe(2);
    expect(children.used.map((u) => u.value).sort()).toEqual(['Cancel', 'Open', 'Save']);
    expect(children.inCode).toBe(1);
    expect(found?.usedIn).toEqual([
      { file: 'src/App.tsx', count: 3 },
      { file: 'src/ui/Card.tsx', count: 1 },
    ]);
    expect(found?.unread).toBe(false);
    expect(found?.partial).toBe(false);
  });

  it('has its description and the tokens its file names', async () => {
    const found = await detail(files, 'src/ui/Button.tsx#Button');
    expect(found?.about).toBe('The main action on a page.');
    expect(found?.tokens).toEqual(['--radius-control', '--accent']);
  });

  it('takes no licence or directive for a description', async () => {
    const found = await detail(
      {
        ...files,
        'src/ui/Button.tsx': '/* Copyright (c) Someone. MIT licence. */\nexport function Button() { return null; }\n',
      },
      'src/ui/Button.tsx#Button',
    );
    expect(found?.about).toBeNull();
  });

  it('gives a page’s address where the router says it whole', async () => {
    const found = await detail(
      {
        ...files,
        'src/App.tsx': `import { Home } from './Home';
export function App() {
  return <Routes><Route path="/home" element={<Home />} /></Routes>;
}
`,
        'src/Home.tsx': "import { Button } from './ui/Button';\nexport function Home() { return <Button />; }\n",
      },
      'src/ui/Button.tsx#Button',
    );
    expect(found?.usedIn.find((u) => u.file === 'src/Home.tsx')).toEqual({
      file: 'src/Home.tsx',
      count: 1,
      route: '/home',
    });
  });

  it('knows no component by an id it did not give, and reads no file by it', async () => {
    expect(await detail(files, '../../etc/passwd#x')).toBeNull();
  });

  it('takes no code that was commented out for a description', async () => {
    const about = (comment: string) =>
      detail(
        { 'a.tsx': `${comment}\nexport function A() { return <b/> }\n`, 'b.tsx': "import { A } from './a';\n<A />" },
        'a.tsx#A',
      ).then((d) => d?.about);
    expect(await about('// export function OldA() {}')).toBeNull();
    await removeProject(root);
    expect(await about('/*\n <Old size="sm">\n*/')).toBeNull();
    await removeProject(root);
    expect(await about('// For a class of things (see {@link B})')).toBe('For a class of things (see {@link B})');
  });

  it('says there may be more uses where a file that imports it writes no tag of it', async () => {
    const button = { 'a.tsx': 'export function A() { return <b/> }\n' };
    const found = await detail({ ...button, 'b.tsx': "import { A } from './a';\n<Link as={A} />" }, 'a.tsx#A');
    expect([found?.usedIn, found?.partial]).toEqual([[{ file: 'b.tsx', count: 0 }], true]);
  });

  it('says whether its instances can be told on a page', async () => {
    const card = {
      ...files,
      'src/ui/Primary.tsx': "import { Button } from './Button';\nexport function Primary() { return <Button /> }\n",
      'src/Use.tsx': "import { Primary } from './ui/Primary';\nexport function Use() { return <Primary /> }\n",
    };
    expect((await detail(card, 'src/ui/Primary.tsx#Primary'))?.countable).toBe('no');
    await removeProject(root);
    expect((await detail(card, 'src/ui/Button.tsx#Button'))?.countable).toBe('yes');
  });
});
