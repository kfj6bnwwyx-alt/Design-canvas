import { describe, expect, it } from 'vitest';
import { importsIn, localExports } from './importsOf.ts';

const one = (text: string) => importsIn(text)[0];
const name = (imported: string, local = imported) => ({ imported, local });

describe('importsIn', () => {
  it('reads named, renamed, default and namespace imports', () => {
    expect(one("import { A } from './a';")).toEqual({ from: './a', names: [name('A')], passesOn: false });
    expect(one("import { A as B, C } from './a';")?.names).toEqual([name('A', 'B'), name('C')]);
    expect(one("import Card from './Card';")?.names).toEqual([name('default', 'Card')]);
    expect(one("import * as UI from './ui';")?.names).toEqual([name('*', 'UI')]);
    expect(one("import React, { useState } from 'react';")?.names).toEqual([
      name('default', 'React'),
      name('useState'),
    ]);
    expect(one("import X, * as Y from './a';")?.names).toEqual([name('default', 'X'), name('*', 'Y')]);
    expect(one("import './a.css';")).toEqual({ from: './a.css', names: [], passesOn: false });
  });

  it('reads an import over several lines, and leaves types out', () => {
    expect(one("import {\n  A,\n  type T,\n  B as C,\n} from '../a';")?.names).toEqual([name('A'), name('B', 'C')]);
    expect(importsIn("import type { A } from './a';\nexport type { B } from './b';")).toEqual([]);
  });

  it('reads a dynamic import, named for the constant lazy gives it', () => {
    expect(one("const x = () => import('./Page');")).toEqual({
      from: './Page',
      names: [name('default', '')],
      passesOn: false,
    });
    expect(one("const Page = React.lazy(() => import('./Page'));")?.names).toEqual([name('default', 'Page')]);
    expect(one("const P = lazy(() => import('./x').then((m) => ({ default: m.Page })));")?.names).toEqual([
      name('Page', 'P'),
    ]);
  });

  it('reads what is passed on', () => {
    expect(one("export { A, default as B } from './a';")).toEqual({
      from: './a',
      names: [name('A'), name('default', 'B')],
      passesOn: true,
    });
    expect(one("export * from './a';")).toEqual({ from: './a', names: [name('*')], passesOn: true });
    expect(one("export * as UI from './ui';")?.names).toEqual([name('*', 'UI')]);
  });

  it('takes nothing from comments and strings', () => {
    expect(importsIn("// import A from './a';\nconst s = \"import B from './b'\";\n/* export * from './c' */")).toEqual(
      [],
    );
  });

  it('is not put off by an apostrophe in markup', () => {
    expect(importsIn("<p>it's</p>\nimport A from './a';\n")).toHaveLength(1);
  });
});

describe('localExports', () => {
  it('reads a name made the default', () => {
    expect(localExports('export default Card;\n')).toEqual([{ local: 'Card', exported: 'default' }]);
    expect(localExports('export default function Card() {}\n')).toEqual([]);
  });

  it('reads names exported without a from, by what they are exported as', () => {
    expect(localExports("function A() {}\nexport { A, B as C };\nexport { D } from './d';")).toEqual([
      { local: 'A', exported: 'A' },
      { local: 'B', exported: 'C' },
    ]);
  });

  it('reads a clause of any shape, with a comment in it', () => {
    expect(localExports('export {\n  // the card\n  A, /* b */ B as C,\n};')).toHaveLength(2);
    expect(importsIn("import /* it */ {\n\n\n  A } from\n\n './a';")).toEqual([
      { from: './a', names: [name('A')], passesOn: false },
    ]);
    expect(importsIn("import.meta.env;\nconst a = b.import;\nexport const from = 'x';")).toEqual([]);
  });
});
