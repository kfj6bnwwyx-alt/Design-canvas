import type { ReplacedTable, TailwindTheme } from '../../src/shared/project.ts';
import { exportedObjectAt, isPartial, type Lit, readLiteralAt, SKIPPED } from './jsLiteral.ts';
import { toPx } from './themeCss.ts';

type Obj = { [key: string]: Lit };
type Section = Record<string, number>;
type Theme = Omit<TailwindTheme, 'version'>;

/** A config bigger than this is not read: it isn't a theme. */
export const MAX_CONFIG_BYTES = 256 * 1024;
const MAX_COLORS = 2000;
const MAX_COLOR_DEPTH = 4;

const isObject = (v: Lit | undefined): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isEmptyList = (v: Lit | undefined) => v === undefined || (Array.isArray(v) && v.length === 0 && !isPartial(v));

/** Tailwind's `DEFAULT` key is the bare name: `rounded`, `bg-brand`. */
const nameOf = (key: string) => (key === 'DEFAULT' ? '' : key);

/** A length as px: a string (`'1.5rem'`, `'12px'`) or an array whose first item is one (`fontSize`). */
function length(v: Lit | undefined): number | null {
  const first = Array.isArray(v) ? v[0] : v;
  if (first === 0) return 0;
  return typeof first === 'string' ? toPx(first.trim()) : null;
}

function lengths(table: Lit | undefined): Section {
  const out: Section = {};
  if (!isObject(table)) return out;
  for (const [key, value] of Object.entries(table)) {
    const px = length(value);
    if (px !== null) out[nameOf(key)] = px;
  }
  return out;
}

/** The name a colour key makes under its parent: `brand` + `500` is `brand-500`, `DEFAULT` is `brand`. */
const joined = (prefix: string, key: string) => (key === 'DEFAULT' ? prefix : prefix ? `${prefix}-${key}` : key);

/** Every colour name in a palette, nested keys joined by `-`, whether or not its value could be read. */
function colorNames(table: Lit | undefined, prefix = '', depth = 0): string[] {
  if (!isObject(table) || depth > MAX_COLOR_DEPTH) return [];
  const out: string[] = [];
  for (const [key, value] of Object.entries(table)) {
    const name = joined(prefix, key);
    if (isObject(value)) out.push(...colorNames(value, name, depth + 1));
    else if (name) out.push(name);
    if (out.length >= MAX_COLORS) break;
  }
  return out;
}

/** A colour table with every name in it written out: no spread, call or name made up at run time, nothing cut off. */
function isWritten(table: Lit | undefined, depth = 0): boolean {
  if (table === undefined) return true;
  if (!isObject(table) || isPartial(table) || depth > MAX_COLOR_DEPTH) return false;
  return Object.values(table).every((v) => (typeof v === 'object' ? isWritten(v, depth + 1) : v !== SKIPPED));
}

/** Utilities that take a colour by name from a table of their own, which `colors` alone doesn't give. */
const hasOwnColorTable = (table: Obj) =>
  Object.keys(table).some((k) => k.endsWith('Color') || k === 'fill' || k === 'stroke');

/** A table of the theme that may be written whole: an object with nothing unread, or absent. */
const isPlainTable = (v: Lit | undefined): v is Obj | undefined => v === undefined || (isObject(v) && !isPartial(v));

/**
 * Whether `bg-*` and `text-*` colour names are all in `colors` (and Tailwind's
 * own): the config is an object with no spread, `plugins` and `presets` hold
 * nothing that could add a colour, and the palette is plain names written out. A
 * plugin's colours, a spread (`...colors`), a call (`withOpacity()`) or a table
 * of its own for one property (`backgroundColor`) leave it unknown.
 */
function isPaletteWhole(root: Lit): boolean {
  if (!isObject(root) || isPartial(root) || !isEmptyList(root.plugins) || !isEmptyList(root.presets)) return false;
  const { theme } = root;
  if (!isPlainTable(theme)) return false;
  const extend = theme?.extend;
  if (!isPlainTable(extend)) return false;
  return [theme, extend].every((t) => !t || (!hasOwnColorTable(t) && isWritten(t.colors)));
}

/** What `theme` and `theme.extend` give for one key, the extension laid over the base. */
function both(theme: Obj, key: string): Lit[] {
  const extend = isObject(theme.extend) ? theme.extend[key] : undefined;
  return [theme[key], extend].filter((v): v is Lit => v !== undefined && v !== SKIPPED);
}

const merged = (theme: Obj, key: string): Section =>
  Object.assign({}, ...both(theme, key).map((table) => lengths(table)));

const SECTIONS = [
  ['spacingKeys', 'spacing'],
  ['text', 'fontSize'],
  ['radius', 'borderRadius'],
  ['breakpoints', 'screens'],
] as const;

const REPLACEABLE: [ReplacedTable, string][] = [
  ['spacing', 'spacing'],
  ['text', 'fontSize'],
  ['radius', 'borderRadius'],
  ['breakpoints', 'screens'],
  ['colors', 'colors'],
  ['shadow', 'boxShadow'],
];

const MAX_SHADOW = 300;

/** The `boxShadow` values written out as strings, by name (`DEFAULT` is the bare `shadow`). */
function shadowsOf(theme: Obj): Record<string, string> {
  const out: Record<string, string> = {};
  for (const table of both(theme, 'boxShadow')) {
    if (!isObject(table)) continue;
    for (const [key, value] of Object.entries(table))
      if (typeof value === 'string' && value.length <= MAX_SHADOW) out[nameOf(key)] = value;
  }
  return out;
}

/** The tables `theme` sets itself, in full: a table with a spread in it may still hold Tailwind's own entries. */
function replacedTables(theme: Obj): ReplacedTable[] {
  return REPLACEABLE.filter(([, key]) => {
    const table = theme[key];
    return isObject(table) && !isPartial(table);
  }).map(([name]) => name);
}

/** The lengths and colour names in a Tailwind 3 config's `theme`, read as text: anything computed is left out. */
export function parseTailwindConfig(source: string): Theme {
  const at = exportedObjectAt(source);
  const root = at === null ? SKIPPED : readLiteralAt(source, at);
  const theme = isObject(root) && isObject(root.theme) ? root.theme : null;
  const out: Theme = {};
  if (isPaletteWhole(root)) out.paletteRead = true;
  if (!theme) return out;
  for (const [field, key] of SECTIONS) {
    const section = merged(theme, key);
    if (Object.keys(section).length) out[field] = section;
  }
  const colors = [...new Set(both(theme, 'colors').flatMap((table) => colorNames(table)))];
  if (colors.length) out.colors = colors.slice(0, MAX_COLORS);
  const shadows = shadowsOf(theme);
  if (Object.keys(shadows).length) out.shadows = shadows;
  const replaces = replacedTables(theme);
  if (replaces.length) out.replaces = replaces;
  return out;
}
