// What is kept of one file of the project: what is read from its text once, and not the text.

import type { FoundComponent, ImportLine } from '../../src/shared/components.ts';
import { componentsIn } from './exportsOf.ts';
import { importsIn, localExports } from './importsOf.ts';
import { maskSource } from './maskSource.ts';
import { renderedIn, routedIn } from './pageFiles.ts';

export interface FileFacts {
  components: FoundComponent[];
  imports: ImportLine[];
  exports: { local: string; exported: string }[];
  /** `UI.Button` for each `<UI.Button`, for what was imported as one name. */
  members: string[];
  routed: { names: string[]; specifiers: string[] };
  /** What the file would render, if it is the entry. */
  rendered: string[];
}

export function factsOf(file: string, text: string): FileFacts {
  const members = Array.from(maskSource(text).matchAll(/<([A-Za-z_$][\w$]*\.[A-Za-z_$][\w$]*)/g), (m) => m[1]);
  return {
    components: componentsIn(file, text),
    imports: importsIn(text),
    exports: localExports(text),
    members: [...new Set(members)],
    routed: routedIn(text),
    rendered: renderedIn(text),
  };
}
