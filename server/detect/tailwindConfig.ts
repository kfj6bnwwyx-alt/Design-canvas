import type { TailwindTheme } from '../../src/shared/project.ts';
import { exportedObjectAt, type Lit, readLiteralAt, SKIPPED } from './jsLiteral.ts';
import { toPx } from './themeCss.ts';

type Obj = { [key: string]: Lit };
type Section = Record<string, number>;
type Theme = Omit<TailwindTheme, 'version'>;

/** A config bigger than this is not read: it isn't a theme. */
export const MAX_CONFIG_BYTES = 256 * 1024;
const MAX_COLORS = 2000;
const MAX_COLOR_DEPTH = 4;

const isObject = (v: Lit | undefined): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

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

/** The lengths and colour names in a Tailwind 3 config's `theme`, read as text: anything computed is left out. */
export function parseTailwindConfig(source: string): Theme {
  const at = exportedObjectAt(source);
  const root = at === null ? SKIPPED : readLiteralAt(source, at);
  const theme = isObject(root) && isObject(root.theme) ? root.theme : null;
  const out: Theme = {};
  if (!theme) return out;
  for (const [field, key] of SECTIONS) {
    const section = merged(theme, key);
    if (Object.keys(section).length) out[field] = section;
  }
  const colors = [...new Set(both(theme, 'colors').flatMap((table) => colorNames(table)))];
  if (colors.length) out.colors = colors.slice(0, MAX_COLORS);
  return out;
}
