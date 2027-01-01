import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { build, createServer, type InlineConfig, parseAst, type ViteDevServer } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SOURCE_ATTRIBUTE } from '../src/shared/sourcePlace.ts';
import type { Parse } from './adapter.ts';
import { jsx } from './jsx.ts';
import { marked } from './mark.ts';
import { canvasSource, ownFile, projectOf } from './vite.ts';

const parse: Parse = (code, lang) => parseAst(code, { lang });
const mark = (code: string, file = 'src/a.tsx') => marked(code, file, jsx, parse)?.code ?? null;
const at = (place: string) => ` ${SOURCE_ATTRIBUTE}={"${place}"}`;

describe('JSX', () => {
  it('has each host element say its own line and column, before what it was given', () => {
    const code = ['const x = (', '  <main className="p-4" {...rest}>', '    <p>Hi</p><br />', '  </main>', ');'].join(
      '\n',
    );
    expect(mark(code)).toBe(
      [
        'const x = (',
        `  <main${at('src/a.tsx:2:3')} className="p-4" {...rest}>`,
        `    <p${at('src/a.tsx:3:5')}>Hi</p><br${at('src/a.tsx:3:14')} />`,
        '  </main>',
        ');',
      ].join('\n'),
    );
  });

  it('is exact after characters of more than one unit, and in a file with CR LF', () => {
    expect(mark('const é = "😀"; const x = <b />;')).toContain(`<b${at('src/a.tsx:1:27')} />`);
    expect(mark('// 😀\r\nconst x =\r\n  <b />;')).toContain(`<b${at('src/a.tsx:3:3')} />`);
  });

  it('leaves components, fragments and members alone, and marks what is in them', () => {
    expect(mark('const x = <><Card><motion.div /><i /></Card></>;')).toBe(
      `const x = <><Card><motion.div /><i${at('src/a.tsx:1:33')} /></Card></>;`,
    );
    expect(mark('const x = <><Card /><this.part /></>;')).toBeNull();
  });

  it('marks a custom element, and an element in an attribute or a condition', () => {
    expect(mark('const x = <my-tag icon={on && <b />} />;')).toBe(
      `const x = <my-tag${at('src/a.tsx:1:11')} icon={on && <b${at('src/a.tsx:1:31')} />} />;`,
    );
  });

  it('leaves an element that says its place already', () => {
    expect(mark(`const x = <b ${SOURCE_ATTRIBUTE}="theirs" />;`)).toBeNull();
  });

  it('reads types, and is not taken in by a comparison or a string', () => {
    expect(mark('const f = <T,>(a: T) => a as unknown as Array<b>; const y = "<i>"; const z = 1 < b;')).toBeNull();
  });

  it('writes a path with an ampersand as it is, and none it could not read back', () => {
    expect(mark('const x = <b />;', 'R&D/a.tsx')).toContain(at('R&D/a.tsx:1:11'));
    expect(mark('const x = <b />;', 'a:b.tsx')).toBeNull();
  });

  it('keeps every line, and maps the columns back', () => {
    const map = marked('const x = <b title="a" />;', 'src/a.tsx', jsx, parse)?.map;
    expect(map?.sources).toEqual(['a.tsx']);
    expect(map?.mappings).not.toContain(';');
  });
});

describe('the components of a file', () => {
  const named = (code: string) => jsx.read(code, 'src/a.tsx', parse).components;

  it('are what it has under a capital at its top, exported or not', () => {
    const code = [
      'export function Card() { return <b />; }',
      'const Row = () => <i />, size = 2;',
      'export const Quiet = memo(() => <i />);',
      'export class Old extends Component {}',
      'export default function Page() { const Inner = () => <u />; return <Inner />; }',
    ].join('\n');
    expect(named(code)).toEqual(['Card', 'Row', 'Quiet', 'Old', 'Page']);
    expect(named('function Card() { return <b />; }\nexport default memo(Card);')).toEqual(['Card']);
  });

  it('are none that only types have, whose names nothing holds as it runs', () => {
    const code =
      'declare const Gone: string; declare function Also(): void; interface Props {} type Kind = 1;\nfunction Over(a: 1): void;\nfunction Over(a: 2) {}\nenum Size { S }';
    expect(named(code)).toEqual(['Over']);
  });

  it('are none where the file’s default has no name, which the canvas would call by the file’s', () => {
    for (const unnamed of ['() => <b />', 'function () { return <b />; }', 'memo(forwardRef(() => <b />))', 'class {}'])
      expect(named(`const A = styled.b;\nexport default ${unnamed};`), unnamed).toEqual([]);
    expect(named('const A = () => <b />;\nexport default { title: 1 };')).toEqual(['A']);
  });

  it('are said after the last line, where nothing above moves, and only to a page that is asked of', () => {
    const code = 'export const Card = () => <Other />; // the end';
    expect(marked(code, 'src/a.tsx', jsx, parse)).toBeNull();
    expect(marked(code, 'src/a.tsx', jsx, parse, 'virtual:x')?.code).toBe(
      `${code}\nimport { register as __canvasComponents } from "virtual:x";\n__canvasComponents("src/a.tsx", { Card });\n`,
    );
    expect(marked('export const x = 1;', 'src/a.tsx', jsx, parse, 'virtual:x')).toBeNull();
    expect(marked(code, 'a:b.tsx', jsx, parse, 'virtual:x')).toBeNull();
    expect(marked(`${code}\nconst __canvasComponents = 1;`, 'src/a.tsx', jsx, parse, 'virtual:x')).toBeNull();
  });
});

describe('the Vite plugin', () => {
  let root: string;
  let server: ViteDevServer | undefined;
  const put = async (rel: string, text: string) => {
    await fs.mkdir(path.dirname(path.join(root, rel)), { recursive: true });
    await fs.writeFile(path.join(root, rel), text);
  };
  const config = (more: InlineConfig = {}): InlineConfig => ({
    root,
    configFile: false,
    logLevel: 'silent',
    cacheDir: path.join(root, 'node_modules/.vite'),
    // The JSX is left to call `h`, so nothing has to be installed.
    oxc: { jsx: { runtime: 'classic', pragma: 'h' } },
    plugins: [canvasSource()],
    ...more,
  });
  const serve = async (more: InlineConfig = {}) => {
    server = await createServer(
      config({
        server: { middlewareMode: true, ws: false, watch: null },
        optimizeDeps: { noDiscovery: true },
        ...more,
      }),
    );
    return async (url: string) => (await server!.transformRequest(url))?.code ?? '';
  };
  const CARD = "const h = (...a) => a;\nexport const Card = () => <div className='card' />;\n";

  beforeEach(async () => {
    // The plugin does nothing in someone's Vitest, which this is.
    vi.stubEnv('VITEST', '');
    root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-source-')));
    await put('package.json', '{"type":"module"}');
    await put('src/Card.jsx', CARD);
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await server?.close();
    server = undefined;
    await fs.rm(root, { recursive: true, force: true });
  });

  it('marks what the dev server gives', async () => {
    const get = await serve();
    expect(await get('/src/Card.jsx')).toContain(`"${SOURCE_ATTRIBUTE}": "src/Card.jsx:2:27"`);
  });

  it('has a file say its components to the part that answers in the page, and to no server', async () => {
    const get = await serve();
    const code = await get('/src/Card.jsx');
    expect(code).toContain('__canvasComponents("src/Card.jsx", { Card });');
    const from = /from "([^"]*canvas-components[^"]*)"/.exec(code)?.[1] ?? '';
    expect(await get(from.replace('/@id/__x00__', '\0'))).toContain('canvas-components-asked');
    const ssr = (await server?.transformRequest('/src/Card.jsx', { ssr: true }))?.code ?? '';
    expect(ssr).toContain(SOURCE_ATTRIBUTE);
    expect(ssr).not.toContain('canvasComponents');
  });

  it('goes by the folder of the package.json above Vite’s root, or the one it is given', async () => {
    let get = await serve({ root: path.join(root, 'src') });
    expect(await get('/Card.jsx')).toContain('src/Card.jsx:2:27');
    await server?.close();
    get = await serve({ plugins: [canvasSource({ root: 'src' })] });
    expect(await get('/src/Card.jsx')).toContain('"Card.jsx:2:27"');
    expect(projectOf(path.join(root, 'src'))).toBe(root);
  });

  it('leaves out what it is told to, and a file another plugin changed first', async () => {
    let get = await serve({ plugins: [canvasSource({ exclude: /^src\//g })] });
    expect(await get('/src/Card.jsx')).not.toContain(SOURCE_ATTRIBUTE);
    await server?.close();
    const first = { name: 'first', enforce: 'pre' as const, transform: (code: string) => `const more = 1;\n${code}` };
    get = await serve({ plugins: [first, canvasSource()] });
    expect(await get('/src/Card.jsx')).not.toContain(SOURCE_ATTRIBUTE);
  });

  it('adds nothing to a build, nor in a project’s Vitest', async () => {
    const lib = { entry: 'src/Card.jsx', formats: ['es' as const], fileName: 'card' };
    await build(config({ build: { lib, outDir: 'out', minify: false } }));
    const [out] = await fs.readdir(path.join(root, 'out'));
    const text = await fs.readFile(path.join(root, 'out', out), 'utf8');
    expect(text).toContain('card');
    expect(text).not.toContain(SOURCE_ATTRIBUTE);
    expect(text).not.toContain('canvas-components');
    vi.stubEnv('VITEST', 'true');
    const get = await serve();
    expect(await get('/src/Card.jsx')).not.toContain(SOURCE_ATTRIBUTE);
  });

  it('takes only the project’s own source for its own', async () => {
    await put('node_modules/lib/x.jsx', CARD);
    expect(ownFile(root, path.join(root, 'src/Card.jsx?v=1'))).toBe('src/Card.jsx');
    for (const id of [
      path.join(root, 'node_modules/lib/x.jsx'),
      path.join(root, 'src/Card.jsx?raw'),
      path.join(root, 'src/none.jsx'),
      path.resolve('adapters/vite.test.ts'),
      '\0virtual.jsx',
      'virtual:x.jsx',
    ])
      expect(ownFile(root, id)).toBeNull();
    // One linked into the project is where it really is.
    await fs.symlink(path.join(root, 'node_modules/lib'), path.join(root, 'src/lib'));
    expect(ownFile(root, path.join(root, 'src/lib/x.jsx'))).toBeNull();
  });
});
