// What is kept of one file of the project: what is read from its text once, and not the text.

import type { ImportLine } from '../../src/shared/components.ts';
import { type Declarations, declarationsIn } from './exportsOf.ts';
import { importsIn, localExports } from './importsOf.ts';
import { frameworkRoutes, mountsIn, type Routed, renderedIn, routedIn } from './pageFiles.ts';
import { SourceCode } from './sourceCode.ts';

/** `inner` is what the file has under a component's name and doesn't export as one. */
export interface FileFacts extends Declarations {
  imports: ImportLine[];
  exports: { local: string; exported: string }[];
  /** The names it imports only to export them, which is no use of them. */
  handedOn: string[];
  /** `UI.Button` for each `<UI.Button`, for what was imported as one name. */
  members: string[];
  routed: Routed;
  /** It lists the app's pages by its folder's names (`flatRoutes()`), which aren't read. */
  byFolder: boolean;
  /** What the file would render, if it is the entry. */
  rendered: string[];
  /** It puts something on the page itself. */
  mounts: boolean;
  /** Lines, from and to, of which it can't be told what they belong to. */
  unsure: [number, number][];
}

const FRAMEWORK_ROUTES = '@react-router/dev/routes';

/** Which of the names exported are written twice in all: as they come in, and as they go out. */
function handedOn(code: string, exported: string[]): string[] {
  const times = new Map(exported.map((name) => [name, 0]));
  for (const [word] of code.matchAll(/[A-Za-z_$][\w$]*/g)) {
    const so = times.get(word);
    if (so !== undefined) times.set(word, so + 1);
  }
  return exported.filter((name) => times.get(name) === 2);
}

export function factsOf(file: string, text: string): FileFacts {
  const source = new SourceCode(text);
  const members = Array.from(source.code.matchAll(/<([A-Za-z_$][\w$]*\.[A-Za-z_$][\w$]*)/g), (m) => m[1]);
  const imports = importsIn(source);
  const exports = localExports(source);
  const isRoutes = imports.some((line) => line.from === FRAMEWORK_ROUTES);
  return {
    ...declarationsIn(file, text, source),
    imports,
    exports,
    handedOn: handedOn(source.code, [...new Set(exports.map((e) => e.local))]),
    members: [...new Set(members)],
    routed: isRoutes ? frameworkRoutes(source) : routedIn(source),
    byFolder: /(?<![\w$.])(?:flatRoutes|remixRoutesOptionAdapter)\s*\(/.test(source.code),
    rendered: renderedIn(source),
    mounts: mountsIn(source),
    unsure: source.unsure,
  };
}
