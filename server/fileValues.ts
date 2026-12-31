// The values a project keeps where the page can't show them: a Tailwind 3 config's theme and Sass variables. Read as
// text and listed to be read only; nothing is run or compiled, so a value is given as it is written.

import type { FileValue } from '../src/shared/context.ts';
import { exportedObjectAt, type Lit, readLiteralAt, SKIPPED } from './detect/jsLiteral.ts';
import type { Statements } from './detect/sassSource.ts';

export const MAX_FILE_VALUES = 300;
const MAX_VALUE = 200;
const MAX_DEPTH = 4;
const TABLES = ['colors', 'spacing', 'fontSize', 'borderRadius', 'screens'];

const isObject = (v: Lit | undefined): v is { [key: string]: Lit } =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** A table's entries as `name` and written value, nested keys joined by `-`; anything computed is left out. */
function entries(table: Lit, name: string, depth: number): [string, string][] {
  // `fontSize`'s `[size, lineHeight]`: the size is the value.
  const value = Array.isArray(table) ? table[0] : table;
  if (typeof value === 'string' || typeof value === 'number') return [[name, String(value)]];
  if (!isObject(value) || depth > MAX_DEPTH) return [];
  return Object.entries(value).flatMap(([key, v]) =>
    entries(v, key === 'DEFAULT' ? name : `${name}${depth === 0 ? '.' : '-'}${key}`, depth + 1),
  );
}

/** What a Tailwind 3 config's `theme` and `theme.extend` write out, the extension over the base. */
export function configValues(source: string): FileValue[] {
  const at = exportedObjectAt(source);
  const root = at === null ? SKIPPED : readLiteralAt(source, at);
  const theme = isObject(root) && isObject(root.theme) ? root.theme : null;
  if (!theme) return [];
  const extend = isObject(theme.extend) ? theme.extend : {};
  const found = TABLES.flatMap((key) =>
    ([theme[key], extend[key]] as (Lit | undefined)[]).flatMap((t) => (t ? entries(t, key, 0) : [])),
  );
  return listed('tailwind', new Map(found));
}

/** The `$name: value` statements of Sass files, a later one of a name over an earlier. */
export function sassValues(sheets: Statements[]): FileValue[] {
  const found = sheets.flatMap((s) => [...s.found, ...s.items]).map((a): [string, string] => [`$${a.name}`, a.value]);
  return listed('sass', new Map(found));
}

function listed(from: FileValue['from'], values: Map<string, string>): FileValue[] {
  return [...values]
    .slice(0, MAX_FILE_VALUES)
    .map(([name, value]) => ({ from, name, value: value.slice(0, MAX_VALUE) }));
}
