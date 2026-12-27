import type { TailwindTheme } from '../../src/shared/project.ts';
import { covers } from '../../src/shared/themeNames.ts';

type Theme = Omit<TailwindTheme, 'version'>;

/**
 * The spacing, font sizes, radii, breakpoints and colour names set in `@theme { … }` blocks.
 * Only plain lengths (px, rem) are read; `calc()` and `var()` values are skipped.
 */
export function parseThemeCss(css: string): Theme {
  const out: Theme = {};
  readThemeInto(out, css);
  return out;
}

/** Read a sheet's `@theme` blocks over what the sheets before it gave, so its resets clear theirs. */
export function readThemeInto(out: Theme, css: string): void {
  for (const body of themeBodies(stripComments(css))) {
    for (const [, name, value] of body.matchAll(/--([\w-]*\*|[\w-]+)\s*:\s*([^;]+);?/g)) {
      const text = value.trim();
      if (text === 'initial' || text === 'unset') reset(out, name);
      else if (!name.endsWith('*')) readDeclaration(out, name, text);
    }
  }
}

/** The lists of a theme, and the namespace each holds the names of. */
const LISTS = { colors: 'color-', leadings: 'leading-', spacingTokens: 'spacing-' } as const;
const TABLES = {
  text: 'text-',
  radius: 'radius-',
  breakpoints: 'breakpoint-',
  spacingNames: 'spacing-',
  shadows: 'shadow-',
} as const;

/** `--color-old: initial` or `--color-*: initial`: names declared so far go, and Tailwind's own are noted as gone. */
function reset(out: Theme, pattern: string): void {
  for (const key of Object.keys(LISTS) as (keyof typeof LISTS)[]) {
    const kept = out[key]?.filter((name) => !covers(pattern, LISTS[key] + name));
    if (kept?.length) out[key] = kept;
    else delete out[key];
  }
  for (const key of Object.keys(TABLES) as (keyof typeof TABLES)[]) {
    const kept = Object.entries(out[key] ?? {}).filter(([name]) => !covers(pattern, TABLES[key] + name));
    if (kept.length) out[key] = Object.fromEntries(kept);
    else delete out[key];
  }
  // `--spacing-*` and `--*` take `--spacing` itself too, which the numbered steps are made of.
  if (['spacing', 'spacing-*', '*'].includes(pattern)) {
    delete out.spacing;
    out.noSpacing = true;
  }
  // Tailwind names no `--spacing-*` of its own: there is nothing more to take away.
  if (pattern.startsWith('spacing')) return;
  const removed = out.removed ?? [];
  if (removed.length < MAX_COLORS && !removed.includes(pattern)) out.removed = [...removed, pattern];
}

/** One declaration of a theme: a spacing name, whatever its value, a line-height name, and the lengths and colours it sets. */
function readDeclaration(out: Theme, name: string, value: string): void {
  if (name === 'spacing') delete out.noSpacing;
  if (/^spacing-[\w-]+$/.test(name)) addName(out, 'spacingTokens', name.slice(8));
  const px = toPx(value);
  if (/^shadow-[\w-]+$/.test(name)) addShadow(out, name.slice(7), value);
  if (/^leading-[\w-]+$/.test(name)) addName(out, 'leadings', name.slice(8));
  if (px !== null) addToTheme(out, name, px);
  else if (isColorName(name)) addName(out, 'colors', name.slice(6));
}

/** A shadow is kept as written, on one line: the panel offers it and compares the page's value with it. */
function addShadow(out: Theme, name: string, value: string): void {
  const names = Object.keys(out.shadows ?? {});
  if (value.length <= MAX_SHADOW && (names.length < MAX_SHADOWS || names.includes(name)))
    out.shadows = { ...out.shadows, [name]: value.replace(/\s+/g, ' ') };
}

const MAX_SHADOW = 300;
const MAX_SHADOWS = 100;

/** `--color-brand-500` names a colour, whatever its value (`#f00`, `oklch()`, `var()`). */
const isColorName = (name: string) => /^color-[\w-]+$/.test(name);
const MAX_COLORS = 2000;

function addName(out: Theme, list: keyof typeof LISTS, name: string): void {
  const names = out[list] ?? [];
  if (names.length < MAX_COLORS && !names.includes(name)) out[list] = [...names, name];
}

function addToTheme(out: Theme, name: string, px: number): void {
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
