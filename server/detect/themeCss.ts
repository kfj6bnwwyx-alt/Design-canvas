import type { TailwindTheme } from '../../src/shared/project.ts';
import { covers } from '../../src/shared/themeNames.ts';
import { spend } from '../readBudget.ts';
import { nextOf } from '../textScan.ts';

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
export const readThemeInto = (out: Theme, css: string): void => declareInto(out, themeDeclarations(css));

/** A name is looked for only where one starts: tried at every dash of a long run, reading one would take for ever. */
const DECLARATION = /(?<![\w-])--([\w-]*\*|[\w-]+)\s*:\s*([^;]+);?/g;

/** What the `@theme` blocks of a sheet say, in order: each name, without its dashes, and its value. */
export function themeDeclarations(css: string): [string, string][] {
  return themeBodies(stripComments(css)).flatMap((body) =>
    [...body.matchAll(DECLARATION)].map(([, name, value]): [string, string] => [name, value.trim()]),
  );
}

/** Put declarations over a theme, as `readThemeInto` does a sheet's. */
export function declareInto(out: Theme, declarations: [string, string][]): void {
  for (const [name, text] of declarations) {
    spend(name.length + text.length);
    if (text === 'initial' || text === 'unset') reset(out, name);
    else if (!name.endsWith('*')) readDeclaration(out, name, text);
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

/** What telling whether a reset takes a name away costs of the reading's share. */
const PER_NAME = 4;

/** `--color-old: initial` or `--color-*: initial`: names declared so far go, and Tailwind's own are noted as gone. */
function reset(out: Theme, pattern: string): void {
  if (pattern.endsWith('*')) takeOut(out, pattern);
  else takeOneOut(out, pattern);
  // `--spacing-*` and `--*` take `--spacing` itself too, which the numbered steps are made of.
  if (['spacing', 'spacing-*', '*'].includes(pattern)) {
    delete out.spacing;
    out.noSpacing = true;
  }
  // Tailwind names no `--spacing-*` of its own: there is nothing more to take away.
  if (pattern.startsWith('spacing')) return;
  out.removed ??= [];
  addTo(out.removed, pattern);
}

/** Take one name out, where it is: a theme may name hundreds to go. */
function takeOneOut(out: Theme, full: string): void {
  for (const key of Object.keys(LISTS) as (keyof typeof LISTS)[]) {
    const list = out[key];
    const name = full.slice(LISTS[key].length);
    if (!list || !full.startsWith(LISTS[key]) || !holds(list).delete(name)) continue;
    spend(list.length >> 2);
    list.splice(list.indexOf(name), 1);
    if (!list.length) delete out[key];
  }
  for (const key of Object.keys(TABLES) as (keyof typeof TABLES)[]) {
    const table = out[key];
    if (!table || !full.startsWith(TABLES[key])) continue;
    delete table[full.slice(TABLES[key].length)];
    if (!hasAny(table)) delete out[key];
  }
}

function hasAny(table: object): boolean {
  for (const _ in table) return true;
  return false;
}

/** Take every name a pattern covers out. */
function takeOut(out: Theme, pattern: string): void {
  for (const key of Object.keys(LISTS) as (keyof typeof LISTS)[]) {
    spend(PER_NAME * (out[key]?.length ?? 0));
    const kept = out[key]?.filter((name) => !covers(pattern, LISTS[key] + name));
    if (kept?.length) out[key] = kept;
    else delete out[key];
  }
  for (const key of Object.keys(TABLES) as (keyof typeof TABLES)[]) {
    const names = Object.entries(out[key] ?? {});
    spend(PER_NAME * names.length);
    const kept = names.filter(([name]) => !covers(pattern, TABLES[key] + name));
    if (kept.length) out[key] = Object.fromEntries(kept);
    else delete out[key];
  }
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
  out[list] ??= [];
  addTo(out[list], name);
}

/** What each list holds, as a set: looked for in the list itself, every name costs all those before it. */
const held = new WeakMap<string[], Set<string>>();

function holds(names: string[]): Set<string> {
  const has = held.get(names) ?? new Set(names);
  held.set(names, has);
  return has;
}

/** Put a name last in a list of the reading's own, once, while there is room. */
function addTo(names: string[], name: string): void {
  if (names.length >= MAX_COLORS) return;
  const has = holds(names);
  if (has.has(name)) return;
  has.add(name);
  names.push(name);
}

/** The tables are this reading's own, so a name is put in the one there is: a copy for each would be a copy of them all. */
function addToTheme(out: Theme, name: string, px: number): void {
  const put = (key: 'spacingNames' | 'text' | 'radius' | 'breakpoints', at: number) => {
    out[key] ??= {};
    out[key][name.slice(at)] = px;
  };
  if (name === 'spacing') out.spacing = px;
  else if (/^spacing-[\w-]+$/.test(name)) put('spacingNames', 8);
  else if (/^text-[\w-]+$/.test(name) && !name.includes('--')) put('text', 5);
  else if (/^radius-[\w-]+$/.test(name)) put('radius', 7);
  else if (name.startsWith('breakpoint-')) put('breakpoints', 11);
}

/** Where each `@theme { … }` opens: the place of its `{`. */
function themeOpens(css: string): Set<number> {
  const opens = new Set<number>();
  const stop = nextOf(css, /[{;]/g);
  for (const m of css.matchAll(/@theme\b/g)) {
    const at = stop(m.index);
    if (css[at] === '{') opens.add(at);
  }
  return opens;
}

/** The top-level declarations of each `@theme { … }`, with nested blocks (`@keyframes`) cut out. */
function themeBodies(css: string): string[] {
  const opens = themeOpens(css);
  if (!opens.size) return [];
  const bodies: string[][] = [];
  const open: (string[] | null)[] = [];
  let from = 0;
  for (const { 0: brace, index } of css.matchAll(/[{}]/g)) {
    open.at(-1)?.push(css.slice(from, index));
    from = index + 1;
    const body: string[] | null = opens.has(index) ? [] : null;
    if (body) bodies.push(body);
    if (brace === '{') open.push(body);
    else open.pop();
  }
  open.at(-1)?.push(css.slice(from));
  // With a space where a block was cut out, or what is on each side of it reads as one name.
  return bodies.map((pieces) => pieces.join(' '));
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
  const m = /^(-?(?:\d+(?:\.\d+)?|\.\d+))(px|rem)$/.exec(value);
  if (!m) return null;
  const n = Number(m[1]);
  return m[2] === 'rem' ? n * 16 : n;
}
