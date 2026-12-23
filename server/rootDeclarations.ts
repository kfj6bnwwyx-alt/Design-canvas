// The custom properties a stylesheet's text declares on the page's root, as the inspector reads them from the live page
// (src/inspector/tokens.ts): `:root`, `html` or either in a selector list, and Tailwind 4's `@theme`; inside a layer,
// `@supports` or a container query; never inside a media query, a theme's own rule (`.dark`) or a nested rule. Panel and
// project agree on what a token is because both go by `isRootSelector`, and both name the body's rules by `couldNameBody`.

import { couldNameBody } from '../src/shared/rootSelector.ts';
import { isRootSelector } from '../src/shared/tokens.ts';

/** At-rules whose rules hold wherever the page is, so what is inside them counts. */
const TRANSPARENT = /^@(layer|supports|container|scope)\b/i;
const MAX_BLOCKS = 20_000;
const MAX_DEPTH = 6;

/** Where the block opening at `open` closes, or the end of the text when it never does. */
function closing(css: string, open: number): number {
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return i;
  }
  return css.length;
}

/** A rule body without the blocks nested in it: a nested rule is about something under the root. */
function withoutNested(body: string): string {
  let out = '';
  for (let i = 0; i < body.length; i++) {
    if (body[i] === '{') i = closing(body, i);
    else out += body[i];
  }
  return out;
}

function declarations(body: string, into: Map<string, string>): void {
  for (const [, name, value] of withoutNested(body).matchAll(/(--[\w-]+)\s*:\s*([^;]+);?/g)) {
    into.set(name, value.trim());
  }
}

/** Text before a block's `{`, after the last statement or block that came before it. */
const preludeOf = (before: string): string =>
  before.slice(Math.max(before.lastIndexOf(';'), before.lastIndexOf('}')) + 1);

function scan(
  css: string,
  into: Map<string, string>,
  depth: number,
  budget: { blocks: number },
  onRule: (selector: string) => boolean,
): void {
  let at = 0;
  while (at < css.length && budget.blocks-- > 0) {
    const open = css.indexOf('{', at);
    if (open < 0) return;
    const prelude = preludeOf(css.slice(at, open)).trim();
    const close = closing(css, open);
    const body = css.slice(open + 1, close);
    if (TRANSPARENT.test(prelude)) {
      if (depth < MAX_DEPTH) scan(body, into, depth + 1, budget, onRule);
    } else if (/^@theme\b/i.test(prelude) || (!prelude.startsWith('@') && onRule(prelude))) {
      declarations(body, into);
    }
    at = close + 1;
  }
}

/** The custom properties declared on the root in this CSS, each with the text of its last declaration, in the order first declared. */
export function rootDeclarations(css: string): Map<string, string> {
  const into = new Map<string, string>();
  scan(css, into, 0, { blocks: MAX_BLOCKS }, isRootSelector);
  return into;
}

/** The custom properties declared on the root or the body (`body`, `body.night`), for saying which files declare a token. */
export function pageDeclarations(css: string): Map<string, string> {
  const into = new Map<string, string>();
  scan(css, into, 0, { blocks: MAX_BLOCKS }, (selector) => isRootSelector(selector) || couldNameBody(selector));
  return into;
}
