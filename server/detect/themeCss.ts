import type { TailwindTheme } from '../../src/shared/project.ts';

/**
 * The spacing, font sizes, radii, breakpoints and colour names set in `@theme { … }` blocks.
 * Only plain lengths (px, rem) are read; `calc()` and `var()` values are skipped.
 */
export function parseThemeCss(css: string): Omit<TailwindTheme, 'version'> {
  const out: Omit<TailwindTheme, 'version'> = {};
  for (const body of themeBodies(stripComments(css))) {
    for (const [, name, value] of body.matchAll(/--([\w-]+|spacing-\*)\s*:\s*([^;]+);?/g)) {
      readDeclaration(out, name, value.trim());
    }
  }
  return out;
}

/** One declaration of a theme: a spacing name's own record, a line-height name, and the lengths and colours it sets. */
function readDeclaration(out: Omit<TailwindTheme, 'version'>, name: string, value: string): void {
  if (name.startsWith('spacing-') && addSpacingToken(out, name.slice(8), value)) return;
  const px = toPx(value);
  if (/^leading-[\w-]+$/.test(name)) addName(out, 'leadings', name.slice(8));
  if (px !== null) addToTheme(out, name, px);
  else if (isColorName(name)) addName(out, 'colors', name.slice(6));
}

/**
 * A `--spacing-*` declaration as a name of its own: kept whatever its value, taken away by `initial` (`--spacing-*:
 * initial` resets them all). True for a reset, which has no more to read. A name that isn't a class part is left to
 * the scale to write in the arbitrary form.
 */
function addSpacingToken(out: Omit<TailwindTheme, 'version'>, name: string, value: string): boolean {
  if (value === 'initial' || value === 'unset') {
    const gone = (list: string[] | undefined) => (name === '*' ? [] : (list ?? []).filter((n) => n !== name));
    out.spacingTokens = gone(out.spacingTokens);
    if (name === '*') delete out.spacingNames;
    else if (out.spacingNames) delete out.spacingNames[name];
    return true;
  }
  if (name === '*' || !/^[\w-]+$/.test(name)) return false;
  const names = out.spacingTokens ?? [];
  if (names.length < MAX_COLORS && !names.includes(name)) out.spacingTokens = [...names, name];
  return false;
}

/** `--color-brand-500` names a colour, whatever its value (`#f00`, `oklch()`, `var()`). */
const isColorName = (name: string) => /^color-[\w-]+$/.test(name);
const MAX_COLORS = 2000;

function addName(out: Omit<TailwindTheme, 'version'>, list: 'colors' | 'leadings', name: string): void {
  const names = out[list] ?? [];
  if (names.length < MAX_COLORS && !names.includes(name)) out[list] = [...names, name];
}

function addToTheme(out: Omit<TailwindTheme, 'version'>, name: string, px: number): void {
  if (name === 'spacing') out.spacing = px;
  else if (/^spacing-[\w-]+$/.test(name)) out.spacingNames = { ...out.spacingNames, [name.slice(8)]: px };
  else if (/^text-[\w-]+$/.test(name) && !name.includes('--')) out.text = { ...out.text, [name.slice(5)]: px };
  else if (/^radius-[\w-]+$/.test(name)) out.radius = { ...out.radius, [name.slice(7)]: px };
  else if (name.startsWith('breakpoint-')) out.breakpoints = { ...out.breakpoints, [name.slice(11)]: px };
}

/** The top-level declarations of each `@theme { … }`, with nested blocks (`@keyframes`) cut out. */
function* themeBodies(css: string): Generator<string> {
  for (const m of css.matchAll(/@theme\b[^{;]*\{/g)) {
    let depth = 1;
    let body = '';
    for (let i = (m.index ?? 0) + m[0].length; i < css.length && depth > 0; i++) {
      const c = css[i];
      if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (depth === 1) body += c;
    }
    yield body;
  }
}

/** CSS with its comments removed, in one pass (a regex backtracks badly on an unterminated comment). */
export function stripComments(css: string): string {
  let out = '';
  let at = 0;
  for (;;) {
    const start = css.indexOf('/*', at);
    if (start < 0) return out + css.slice(at);
    out += css.slice(at, start);
    const end = css.indexOf('*/', start + 2);
    if (end < 0) return out;
    at = end + 2;
  }
}

export function toPx(value: string): number | null {
  if (value === '0') return 0;
  const m = /^(-?\d*\.?\d+)(px|rem)$/.exec(value);
  if (!m) return null;
  const n = Number(m[1]);
  return m[2] === 'rem' ? n * 16 : n;
}
