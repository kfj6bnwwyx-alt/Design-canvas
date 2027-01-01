// The custom properties a stylesheet's text declares on the page's root, as the inspector reads them from the live page
// (src/inspector/tokens.ts): `:root`, `html` or either in a selector list, and Tailwind 4's `@theme`; inside a layer,
// `@supports` or a container query; never inside a media query, a theme's own rule (`.dark`) or a nested rule. Panel and
// project agree on what a token is because both go by `isRootSelector`, and both name the body's rules by `couldNameBody`.

import { couldNameBody } from '../src/shared/rootSelector.ts';
import { isRootSelector } from '../src/shared/tokens.ts';
import { spend } from './readBudget.ts';

/** At-rules whose rules hold wherever the page is, so what is inside them counts. */
const TRANSPARENT = /^@(layer|supports|container|scope)\b/i;
/** A theme no custom property reaches the page from: Tailwind writes its values into the classes. */
const INLINE_THEME = /^@theme\b.*\binline\b/is;
const MAX_WHERE = 80;
const MAX_BLOCKS = 20_000;
const MAX_DEPTH = 6;

/** Where the block opening at `open` closes, or the end of the text when it never does. */
function closing(css: string, open: number): number {
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) {
      spend(i - open);
      return i;
    }
  }
  spend(css.length - open);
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

/** A name is looked for only where one starts: tried at every dash of a long run, reading one would take for ever. */
const DECLARATION = /(?<![\w-])(--[\w-]+)\s*:\s*([^;]+);?/g;

/** What a declaration that is kept costs of the reading's share, besides going over it. */
const PER_NAME = 10;

/** Whether a name is taken in: a reader that wants only some says which, and none is held for nothing. */
type Takes = (name: string, into: ReadonlyMap<string, string>) => boolean;
const ALL: Takes = () => true;

/** Names already there, and new ones while there are fewer than `most`: the first so many, each with its last value. */
export const firstNames =
  (most: number): Takes =>
  (name, into) =>
    into.size < most || into.has(name);

function declarations(body: string, into: Map<string, string>, takes: Takes): void {
  for (const [, name, value] of withoutNested(body).matchAll(DECLARATION)) {
    if (!takes(name, into)) continue;
    spend(PER_NAME);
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
  counts: (prelude: string) => boolean,
  takes: Takes,
): void {
  let at = 0;
  while (at < css.length && budget.blocks-- > 0) {
    const open = css.indexOf('{', at);
    if (open < 0) return;
    const prelude = preludeOf(css.slice(at, open)).trim();
    const close = closing(css, open);
    const body = css.slice(open + 1, close);
    if (TRANSPARENT.test(prelude)) {
      if (depth < MAX_DEPTH) scan(body, into, depth + 1, budget, counts, takes);
    } else if (counts(prelude)) {
      declarations(body, into, takes);
    }
    at = close + 1;
  }
}

/** Whether a block's own declarations are the root's: a root rule, or Tailwind's `@theme`. */
const isRootRule = (prelude: string): boolean =>
  /^@theme\b/i.test(prelude) || (!prelude.startsWith('@') && isRootSelector(prelude));

/**
 * The custom properties declared on the root in this CSS, each with the text of its last declaration, in the order first
 * declared. `inlineTheme: false` leaves out `@theme inline`, whose names the page never gets as custom properties.
 * `before`: what the sheets before this one declared, gone on from in a copy.
 */
export function rootDeclarations(
  css: string,
  {
    inlineTheme = true,
    takes = ALL,
    before,
  }: { inlineTheme?: boolean; takes?: Takes; before?: Map<string, string> } = {},
): Map<string, string> {
  const into = new Map(before);
  const counts = (prelude: string) => (INLINE_THEME.test(prelude) ? inlineTheme : isRootRule(prelude));
  scan(css, into, 0, { blocks: MAX_BLOCKS }, counts, takes);
  return into;
}

/** The custom properties declared on the root or the body (`body`, `body.night`), for saying which files declare a token. */
export function pageDeclarations(css: string, takes: Takes = ALL): Map<string, string> {
  const into = new Map<string, string>();
  scan(
    css,
    into,
    0,
    { blocks: MAX_BLOCKS },
    (prelude) => isRootRule(prelude) || (!prelude.startsWith('@') && couldNameBody(prelude)),
    takes,
  );
  return into;
}

/** A declaration the root reading leaves out, and what it is inside of. */
export interface Elsewhere {
  value: string;
  where: string;
}

/** What a declaration is under, past what holds wherever the page is. */
function whereOf(chain: readonly string[]): string {
  const under = chain.filter((p) => INLINE_THEME.test(p) || !(TRANSPARENT.test(p) || isRootRule(p)));
  return (under.join(' ') || chain.join(' ')).replace(/\s+/g, ' ').slice(0, MAX_WHERE);
}

/** Whether `rootDeclarations` reads this block: a root rule with nothing but `@layer` and its like around it. */
const readAsRoot = (chain: readonly string[]): boolean => {
  const last = chain[chain.length - 1];
  return isRootRule(last) && !INLINE_THEME.test(last) && chain.slice(0, -1).every((p) => TRANSPARENT.test(p));
};

function look(css: string, name: string, chain: string[], budget: { blocks: number }): Elsewhere | null {
  let at = 0;
  while (at < css.length && budget.blocks-- > 0) {
    const open = css.indexOf('{', at);
    if (open < 0) return null;
    const under = [...chain, preludeOf(css.slice(at, open)).trim()];
    const close = closing(css, open);
    const body = css.slice(open + 1, close);
    const own = new Map<string, string>();
    if (!readAsRoot(under)) declarations(body, own, (said) => said === name);
    const value = own.get(name);
    if (value !== undefined) return { value, where: whereOf(under) };
    const inside = under.length <= MAX_DEPTH ? look(body, name, under, budget) : null;
    if (inside) return inside;
    at = close + 1;
  }
  return null;
}

/** The first declaration of `name` the root reading leaves out (a theme, part of the page, a media query), or null. */
export const declaredElsewhere = (css: string, name: string): Elsewhere | null =>
  look(css, name, [], { blocks: MAX_BLOCKS });
