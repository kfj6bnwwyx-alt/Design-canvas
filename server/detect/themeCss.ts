import type { TailwindTheme } from '../../src/shared/project.ts';

/**
 * The spacing, font sizes, radii, breakpoints and colour names set in `@theme { … }` blocks.
 * Only plain lengths (px, rem) are read; `calc()` and `var()` values are skipped.
 */
export function parseThemeCss(css: string): Omit<TailwindTheme, 'version'> {
  const out: Omit<TailwindTheme, 'version'> = {};
  for (const body of themeBodies(stripComments(css))) {
    for (const [, name, value] of body.matchAll(/--([\w-]+)\s*:\s*([^;]+);?/g)) {
      const px = toPx(value.trim());
      if (/^leading-[\w-]+$/.test(name)) addName(out, 'leadings', name.slice(8));
      if (px !== null) addToTheme(out, name, px);
      else if (isColorName(name)) addName(out, 'colors', name.slice(6));
    }
  }
  return out;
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
