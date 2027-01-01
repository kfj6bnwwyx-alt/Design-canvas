// Where a source file declares its variables, found as text: `const routes: Route[] = …`.

import { nextOf } from '../textScan.ts';

/** `const`, `let` or `var` and the name after it, whatever the keyword is the end of. */
const DECLARED = /(?:const|let|var)\s+([\w$]+)/g;

/**
 * Each variable declared with a value, in order: its name, and where its `=` is. `stops` ends the look for one: what
 * can't stand in between, the `=` being among them.
 */
export function* declared(src: string, stops: RegExp): Generator<{ name: string; equals: number }> {
  const stop = nextOf(src, stops);
  for (const m of src.matchAll(DECLARED)) {
    const equals = stop(m.index + m[0].length);
    if (src[equals] === '=') yield { name: m[1], equals };
  }
}
