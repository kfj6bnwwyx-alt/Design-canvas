// A clone's files are untrusted, and reading them holds up the whole canvas: nothing in one may take long.

import { describe, expect, it, vi } from 'vitest';
import { cpuTime, NO_CLOCK_LIMIT } from '../../scripts/cpuTime.ts';
import { BUDGET } from '../direct/sourceSearch.ts';
import { ReadBudget } from '../readBudget.ts';
import { aboutOf } from './aboutOf.ts';
import { countableIn } from './countable.ts';
import { factsOf } from './fileFacts.ts';
import { importsIn, localExports } from './importsOf.ts';
import { listedParts } from './listedParts.ts';
import { entryScripts, routedIn } from './pageFiles.ts';
import { searchedPlace } from './placeOf.ts';
import { removeProject, writeProject } from './project.testing.ts';
import { readProject } from './projectRead.ts';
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
    } catch (e) {
      // Counts as a file not read; anything else thrown is a fault.
      if (!/too tangled/.test(String(e))) throw e;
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

  // The cap alone stops the first; of the others every list is one of the places the element may be.
  it.each([
    ['one file just under the cap', { 'a.js': list.repeat(37_000) }],
    ['four of them', Object.fromEntries([1, 2, 3, 4].map((n) => [`a${n}.js`, list.repeat(37_000)]))],
    ['calls of a helper on tags that look long', { 'a.jsx': `<a ${"class={cn('btn a')} ".repeat(24_000)}` }],
    ['bound lists', { 'a.vue': `<a ${':class="[a, \'btn\']" '.repeat(24_000)}` }],
  ])('gives up on %s before it holds up the canvas', async (_, files) => {
    const root = await writeProject({ 'package.json': '{}', ...files });
    const before = process.cpuUsage().user;
    const place = await searchedPlace(root, button);
    expect((process.cpuUsage().user - before) / 1000).toBeLessThan(2000);
    expect('why' in place).toBe(true);
    await removeProject(root);
  });

  it('does not read through a file far past the size cap', async () => {
    const root = await writeProject({ 'package.json': '{}', 'a.js': list.repeat(150_000) });
    const before = process.cpuUsage().user;
    expect(await searchedPlace(root, button)).toEqual({ why: 'incomplete' });
    expect((process.cpuUsage().user - before) / 1000).toBeLessThan(1000);
    await removeProject(root);
  });
});

/** As much of it as a file that has a component's own few lines too may hold. */
const nearly = (part: string): string => part.repeat(Math.floor((MAX_CODE - 12_000) / part.length));
const members = (type: (i: number) => string): string =>
  Array.from({ length: 300 }, (_, i) => `a${i}: ${type(i)}`).join(';');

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
  'props of a type with a long alias': `export function A(p: {${members(() => 'T0')}}) {}\ntype T0 = ${nearly('| x ')}`,
  'props of types the file does not have': `export function A(p: {${members((i) => `T${i}`)}}) {}\n${nearly('interface X {} ')}`,
  'a long alias many times over': `type Q = { ${nearly('a: b; ')} };\nexport function A(p: ${'Q & '.repeat(300)}Q) {}`,
  'variants of a call many times over': `export function A(p: ${'VariantProps<typeof v> & '.repeat(300)}P) {}\n${nearly('const w = cva(1) ')}`,
  'tags of itself in each other': full('<A>'.repeat(1100) + '</A>'.repeat(1100)),
  'tags of itself in each other’s values': full(`<A>${'<A a={'.repeat(1000)}</A>`),
  'opened under one name and closed under another': `${'<A>'.repeat(60_000)}${'</B>'.repeat(60_000)}`,
  'export let with no semicolon': `<script>${full('export let a: T = 1\n')}`,
  'export let on one line': `<script>${full('export let a: T = 1 ')}`,
  'constants that open and never close': full('const { '),
  'slots that never close': full('<slot '),
  'a line for each letter': `export function A(p: {${full('a\n')}}) {}`,
  'elements in elements': `export function A() { return (${full('<a>')}`,
  'brackets in brackets': `export function A() { return ${full('(')}`,
  'choices without end': `export function A() { return ${full('a ? ')}`,
  'returns of returns': `export function A() { ${full('return a; ')}`,
  'interfaces that extend each other': `export function A(p: I0) {}\n${Array.from({ length: 5000 }, (_, i) => `interface I${i} extends I${i + 1} { a${i}: string }`).join('\n')}`,
  'names that come to nothing': `export function A() { return ${full('A<A |')}`,
  'imports before anything': full('import a '),
  'returns in each other': `export function A() { ${full('return { a: (')}`,
};

/**
 * The slowest of these takes 0.6 s on a laptop and 1.05 s on the runner that checks a pull request, and twice as long
 * for a file twice as big. One that grew faster would be far past this at the most a file may hold.
 */
const PAGE_LIMIT = 2500;

describe('reading a hostile file for a component’s page', () => {
  const component = { name: 'A', line: 1, end: 1_000_000, isDefault: false };

  it.each(Object.entries(PAGE_FILES))('%s', (_, text) => {
    expect(timeOf(() => usesIn('a.tsx', text, (name) => name === 'A' || name === 'B'))).toBeLessThan(PAGE_LIMIT);
    for (const file of ['a.tsx', 'a.vue', 'a.svelte', 'a.astro']) {
      expect(timeOf(() => propsOf(file, text, component))).toBeLessThan(PAGE_LIMIT);
    }
    const budget = new ReadBudget();
    budget.file(text.length);
    expect(timeOf(() => countableIn('a.tsx', new SourceCode(text), component, budget))).toBeLessThan(PAGE_LIMIT);
    expect(timeOf(() => aboutOf(text, 1_000_000))).toBeLessThan(PAGE_LIMIT);
  });
});

describe('the list of a hostile project’s components', () => {
  it('stops at its time, and says what it did not read', async () => {
    const files: Record<string, string> = {};
    let imports = '';
    for (let i = 0; i < 50; i++) {
      files[`c${i}.tsx`] = `export function C${i}(p: {${members((j) => `T${j}`)}}) {}\n${nearly('interface X {} ')}`;
      imports += `import {C${i}} from './c${i}'\n`;
    }
    const root = await writeProject({ ...files, 'u.tsx': `${imports}export function U(){return <C1/>}\n` });
    // Its own clock isn't what is measured, and a busy machine would leave nothing to list.
    const project = await readProject(root, { ...BUDGET, ms: 600_000 });
    const before = process.cpuUsage().user;
    const { components } = await listedParts(root, project, '', 50);
    expect((process.cpuUsage().user - before) / 1000).toBeLessThan(4000);
    expect(components).toHaveLength(50);
    expect(components.every((c) => c.partsUnread)).toBe(true);
    await removeProject(root);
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
