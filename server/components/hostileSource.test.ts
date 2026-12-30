// A clone's files are untrusted, and reading them holds up the whole canvas: nothing in one may take long.

import { describe, expect, it, vi } from 'vitest';
import { cpuTime, NO_CLOCK_LIMIT } from '../../scripts/cpuTime.ts';
import { factsOf } from './fileFacts.ts';
import { importsIn, localExports } from './importsOf.ts';
import { entryScripts, routedIn } from './pageFiles.ts';
import { MAX_CODE, SourceCode } from './sourceCode.ts';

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

describe('SourceCode', () => {
  it('says where a place in it is in the file', () => {
    const text = "const a = 1;\n\n\n/* a\n b */   export   {  A  } from   './a b';\r\n\r\nexport const B = 2;\n";
    const source = new SourceCode(text);
    expect(source.line(source.code.indexOf('export {'))).toBe(5);
    expect(source.line(source.code.indexOf('export const'))).toBe(7);
    expect(source.string(source.code.indexOf("'"))).toBe('./a b');
  });
});
