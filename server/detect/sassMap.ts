import { spend } from '../readBudget.ts';
import { group, topLevelItems } from './sassSource.ts';

// A Sass map read as text: written out (`(1: 4px, "brand": #123456)`), merged (`map-merge($theme-colors, (…))`) or
// named by a variable. Keys and values stay as text; the value of an entry is worked out by whoever needs it.

export type SassMap = Map<string, string>;

const ENTRY = /^\s*(?:"([^"]*)"|'([^']*)'|([\w.-]+))\s*:([\s\S]+)$/;

/** A map written out, parentheses and all; null when the text isn't one or an entry isn't `key: value`. */
function literal(text: string): SassMap | null {
  const map: SassMap = new Map();
  for (const item of topLevelItems(group(text, 0))) {
    if (!item.trim()) continue;
    const entry = ENTRY.exec(item);
    if (!entry) return null;
    map.set(entry[1] ?? entry[2] ?? entry[3], entry[4].trim());
  }
  return map;
}

/** Whether the group that opens the text closes at its very end. */
const isWhole = (text: string) => text.startsWith('(') && group(text, 0).length === text.length - 2;

/** What a name stands for as a map, or null when it isn't one that can be read. */
export type Named = (name: string) => SassMap | null;

/** The map the text stands for. `named` answers for a variable. */
export function readMap(text: string, named: Named): SassMap | null {
  const t = text.trim();
  if (isWhole(t)) return literal(t);
  const variable = /^\$([\w-]+)$/.exec(t);
  if (variable) return named(variable[1]);
  const merge = /^map[-.]merge\s*\(/.exec(t);
  if (!merge || !t.endsWith(')')) return null;
  const args = topLevelItems(group(t, merge[0].length - 1));
  if (args.length !== 2) return null;
  const [a, b] = args.map((arg) => readMap(arg, named));
  if (!a || !b) return null;
  spend(a.size + b.size);
  return new Map([...a, ...b]);
}
