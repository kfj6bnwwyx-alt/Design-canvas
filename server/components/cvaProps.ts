// The variants a `cva()` call of a file makes (class-variance-authority), by the names of its keys. Its object is read
// as a literal and never run.

import { isPartial, type Lit, readLiteralAt, SKIPPED, unitEnd } from '../detect/jsLiteral.ts';
import { splitTop, trimmed } from './codeSpans.ts';
import type { SourceCode } from './sourceCode.ts';
import type { Props } from './typeProps.ts';

type Table = Record<string, Lit>;

const tableOf = (v: Lit | undefined): Table | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? v : null;

/** The options object of the `cva` call a constant is set to. */
function optionsOf(source: SourceCode, name: string): Table | null {
  const { code } = source;
  if (!/^[A-Za-z_$][\w$]*$/.test(name)) return null;
  const m = new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}\\s*=\\s*cva\\s*\\(`).exec(code);
  if (!m) return null;
  const open = m.index + m[0].length - 1;
  const second = splitTop(code, [open + 1, unitEnd(code, open) - 1], ',')[1];
  if (!second) return null;
  const [at] = trimmed(code, second);
  if (code[at] !== '{') return null;
  // The literal is read in the file's own text, where its strings are.
  return tableOf(readLiteralAt(source.written(at, unitEnd(code, at)), 0));
}

function oneVariant(out: Props, name: string, choices: Table, fallback: Lit | undefined): void {
  const values = Object.keys(choices);
  const onOff = values.length > 0 && values.every((v) => v === 'true' || v === 'false');
  const said = typeof fallback === 'string' || typeof fallback === 'number' ? String(fallback) : undefined;
  out.add({ name, ...(onOff ? { kind: 'state' } : { kind: 'variant', values }), ...(said && { fallback: said }) });
  if (isPartial(choices)) out.unread = true;
}

/** Add the variants of the `cva` call called `name`; false when there is none that can be read. */
export function cvaVariants(source: SourceCode, name: string, out: Props, only?: (key: string) => boolean): boolean {
  const options = optionsOf(source, name);
  if (!options) return false;
  const variants = tableOf(options.variants);
  if (!variants) return options.variants === undefined;
  if (isPartial(options) || isPartial(variants) || options.variants === SKIPPED) out.unread = true;
  for (const [key, choices] of Object.entries(variants)) {
    const table = tableOf(choices);
    if (only && !only(key)) continue;
    if (table) oneVariant(out, key, table, tableOf(options.defaultVariants)?.[key]);
    else out.unread = true;
  }
  return true;
}

/** The constants of a file that are set to a `cva` call. */
export const cvaNames = (source: SourceCode): string[] =>
  Array.from(source.code.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]{0,99})\s*=\s*cva\s*\(/g), (m) => m[1]).slice(0, 20);
