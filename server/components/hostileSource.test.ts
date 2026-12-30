// A clone's files are untrusted, and reading them holds up the whole canvas: nothing in one may take long.

import { describe, expect, it, vi } from 'vitest';
import { cpuTime, NO_CLOCK_LIMIT } from '../../scripts/cpuTime.ts';
import { aboutOf } from './aboutOf.ts';
import { factsOf } from './fileFacts.ts';
import { importsIn, localExports } from './importsOf.ts';
import { entryScripts, routedIn } from './pageFiles.ts';
import { searchedPlace } from './placeOf.ts';
import { removeProject, writeProject } from './project.testing.ts';
import { propsOf } from './propsOf.ts';
import { MAX_CODE, SourceCode } from './sourceCode.ts';
import { usesIn } from './usesOf.ts';

/** As much of it as a file may hold. */
const full = (part: string): string => part.repeat(Math.floor(MAX_CODE / part.length));

const FILES: Record<string, string> = {
  'spaces after export': `export ${full(' ')}(`,
  'a comment after export': `export /*${full('x')}*/ const a = 1`,
  'exports that never close': full('export{'),
  'exports that never close, a line each': full('export {\n'),
  'imports that never close': full('import {'),
  'imports with no quote': full('import a from '),
  'templates that never close': full('`${'),
  'templates that open and close': full(['`$', '{`a`}'].join('')),
  'quotes that never close': full(`"' `),
  'constants that never close': full('export const A = (\n'),
  'constants with long types': full('const A: B => C '),
  'functions that never close': full('export function A({\n'),
  'default exports that go on': `export default ${full('a(')}`,
  'members of members': full('<a.a'),
  'tags that never end': full('<A '),
  'routes that never end': full('<Route element={'),
  'routes in routes': full('<Route element={<A>'),
  'routes with long values': full('<Route path="/a" element={<A b={c} d={e}><B/></A>}>'),
  'route objects in each other': `createRouter(${full('{path:{element:')}`,
  'route objects that close': `createRouter(${full('[{path:')}${full('}]')}`,
  'calls of route': `import { route } from '@react-router/dev/routes';${full('route(')}`,
  'calls of route with a path': `import { route } from '@react-router/dev/routes';${full("route('a',")}`,
  'dynamic imports': full('lazy(() => import("./a").then('),
};

/** What it took, in milliseconds of the processor's; a file it won't read has taken no longer. */
function timeOf(read: () => unknown): number {
  return cpuTime(() => {
    try {
      read();
    } catch {
      // Too tangled to read, which counts as a file not read.
    }
  });
}

vi.setConfig({ testTimeout: NO_CLOCK_LIMIT });

describe('reading a hostile file', () => {
  it.each(Object.entries(FILES))('%s', (_, text) => {
    expect(timeOf(() => factsOf('a.tsx', text))).toBeLessThan(1000);
  });

  it('page scripts, and readers by themselves', () => {
    expect(timeOf(() => entryScripts(full('<script ')))).toBeLessThan(1000);
    expect(timeOf(() => importsIn(`export ${' '.repeat(10_000)}(`))).toBeLessThan(1000);
    expect(timeOf(() => localExports('export{'.repeat(40_000)))).toBeLessThan(1000);
    expect(timeOf(() => routedIn(full('<Route element={')))).toBeLessThan(1000);
  });
});

describe('a class search for the label', () => {
  const button = { classes: 'btn a', html: '<button class="btn a">', text: 'Save all changes', source: null };
  const list = 'class="btn a" ';

  it('does not read through a file far past the size cap', async () => {
    const root = await writeProject({ 'package.json': '{}', 'a.js': list.repeat(150_000) });
    const before = process.cpuUsage().user;
    expect(await searchedPlace(root, button)).toEqual({ why: 'incomplete' });
    expect((process.cpuUsage().user - before) / 1000).toBeLessThan(1000);
    await removeProject(root);
  });
});

/** What a component's page reads of a file, which is more than the index does. */
const PAGE_FILES: Record<string, string> = {
  'tags with attributes that never close': full('<A b={'),
  'tags with strings that never close': full('<A b="'),
  'tags never closed': full('<A>'),
  'closes with no tag': full('</A>'),
  'tags round long content': `${'<A>'.repeat(2000)}${full('x ')}${'</A>'.repeat(2000)}`,
  'types that never close': `type P = ${full('{ a: ')}\nexport function A(p: P) {}`,
  'types that are each other': `type P = Q;\ntype Q = P & Q & P;\nexport function A(p: P) {}`,
  'many types together': `export function A(p: ${full('B & ')}C) {}`,
  'many members': `export function A(p: {${full('a: b;')}}) {}`,
  'many unions': `export function A(p: { a: ${full("'x' | ")}'y' }) {}`,
  'many destructured': `export function A({ ${full('a = 1, ')} }) {}`,
  'generics that never close': `export function A<${full('<a')}>() {}`,
  'calls of cva': `export function A() {}\n${full('const x = cva(')}`,
  'defineProps that never closes': `<script>defineProps(${full('{a:')}</script>`,
  'comments above': `${full('// x\n')}export function A() {}`,
};

describe('reading a hostile file for a component’s page', () => {
  const component = { name: 'A', line: 1, end: 1_000_000, isDefault: false };

  it.each(Object.entries(PAGE_FILES))('%s', (_, text) => {
    expect(timeOf(() => usesIn('a.tsx', text, (name) => name === 'A'))).toBeLessThan(1000);
    for (const file of ['a.tsx', 'a.vue', 'a.svelte', 'a.astro']) {
      expect(timeOf(() => propsOf(file, text, component))).toBeLessThan(1000);
    }
    expect(timeOf(() => aboutOf(text, 1_000_000))).toBeLessThan(1000);
  });
});

describe('SourceCode', () => {
  it('says where a place in it is in the file', () => {
    const text = "const a = 1;\n\n\n/* a\n b */   export   {  A  } from   './a b';\r\n\r\nexport const B = 2;\n";
    const source = new SourceCode(text);
    expect(source.line(source.code.indexOf('export {'))).toBe(5);
    expect(source.line(source.code.indexOf('export const'))).toBe(7);
    expect(source.string(source.code.indexOf("'"))).toBe('./a b');
  });
});
