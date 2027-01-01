// The variants a `cva()` call of a file makes (class-variance-authority), by the names of its keys. Its object is read
// as a literal and never run.

import { isPartial, type Lit, readLiteralAt, unitEnd } from '../detect/jsLiteral.ts';
import type { ReadBudget } from '../readBudget.ts';
import { splitTop, trimmed } from './codeSpans.ts';
import type { Props } from './props.ts';
import type { SourceCode } from './sourceCode.ts';

type Table = Record<string, Lit>;

const tableOf = (v: Lit | undefined): Table | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? v : null;

const CALL = /(?<![\w$.])([A-Za-z_$][\w$]{0,99})\s*=\s*cva\s*\(/g;

/** Where the bracket opens of the `cva` call each constant is set to, found once for each file. */
const callsIn = new WeakMap<SourceCode, Map<string, number>>();

function calls(source: SourceCode): Map<string, number> {
  const known = callsIn.get(source);
  if (known) return known;
  const found = new Map<string, number>();
  for (const m of source.code.matchAll(CALL)) if (!found.has(m[1])) found.set(m[1], m.index + m[0].length - 1);
  callsIn.set(source, found);
  return found;
}

/** The options object of the `cva` call a constant is set to; `none` when it is given none, null when it can't be read. */
function optionsOf(source: SourceCode, name: string, budget: ReadBudget): Table | 'none' | null {
  const { code } = source;
  const open = calls(source).get(name);
  if (open === undefined) return null;
  const close = unitEnd(code, open);
  // It is gone over to find its end, to split it and to read it.
  if (!budget.spend((close - open) * 3)) return null;
  const second = splitTop(code, [open + 1, close - 1], ',')[1];
  if (!second) return 'none';
  const [at] = trimmed(code, second);
  if (code[at] !== '{') return null;
  // The literal is read in the file's own text, where its strings are.
  return tableOf(readLiteralAt(source.written(at, unitEnd(code, at)), 0));
}

function oneVariant(out: Props, name: string, choices: Table, fallback: Lit | undefined): void {
  const values = Object.keys(choices);
  const onOff = values.length > 0 && values.every((v) => v === 'true' || v === 'false');
  const said = typeof fallback === 'string' || typeof fallback === 'number' ? String(fallback) : undefined;
  const kind = onOff ? { kind: 'state' as const } : { kind: 'variant' as const, values };
  const of = { ...kind, ...(said && { fallback: said }) };
  if (out.get(name)?.kind === 'other') out.retype(name, of);
  else out.add({ name, ...of });
}

/**
 * Add the variants of the `cva` call called `name`: whether those are all it has. With `only`, no other is added, and
 * one that couldn't be read says nothing of the rest.
 */
export function cvaVariants(
  source: SourceCode,
  name: string,
  out: Props,
  budget: ReadBudget,
  only: (key: string) => boolean = () => true,
): boolean {
  const options = optionsOf(source, name, budget);
  if (options === 'none') return true;
  const variants = tableOf(options?.variants);
  if (!options || !variants) return options !== null && options.variants === undefined && !isPartial(options);
  let whole = !isPartial(options) && !isPartial(variants);
  for (const key of Object.keys(variants).filter(only)) {
    const table = tableOf(variants[key]);
    if (table) oneVariant(out, key, table, tableOf(options.defaultVariants)?.[key]);
    whole = whole && table !== null && !isPartial(table);
  }
  return whole;
}

/** The constants of a file that are set to a `cva` call. */
export const cvaNames = (source: SourceCode): string[] => [...calls(source).keys()].slice(0, 20);
