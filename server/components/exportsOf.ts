// The components a file exports, read as text and never run (SPEC.md "The component label"): an exported function or
// a constant holding one, whose name starts with a capital. A single-file component (`.vue`, `.svelte`, `.astro`) is
// one by itself. Where one can't be told from the text it is left out, so an element in it is *Not sure*.

import path from 'node:path';
import { type FoundComponent, MAX_COMPONENT_NAME } from '../../src/shared/components.ts';
import { unitEnd } from '../detect/jsLiteral.ts';
import { maskSource } from './maskSource.ts';

const ONE_FILE = /\.(vue|svelte|astro)$/;
const ANGULAR = /\.component\.ts$/;
const SCRIPT = /\.(tsx|jsx|js|mjs)$/;
const VERB = /^(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)$/;

const pascal = (s: string): string => s.replace(/(^|[-_.\s]+)(\w)/g, (_, _sep, c: string) => c.toUpperCase());

/** A file's own name as a component's, or its folder's for `index`. */
function fileName(file: string): string {
  const base = path.posix.basename(file, path.posix.extname(file));
  const own = base === 'index' ? path.posix.basename(path.posix.dirname(file)) : base;
  return pascal(own === '.' || own === '' ? base : own);
}

/** A capital first, but for a route handler's verbs, which are no components. */
const isComponentName = (name: string): boolean => /^[A-Z]/.test(name) && !VERB.test(name);

/** Where each line starts, to say which line an offset is on. */
function lineStarts(text: string): number[] {
  return [0, ...Array.from(text.matchAll(/\n/g), (m) => m.index + 1)];
}

function lineAt(starts: number[], offset: number): number {
  let [low, high] = [0, starts.length];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (starts[middle] <= offset) low = middle;
    else high = middle;
  }
  return low + 1;
}

/** A line that begins a statement of its own at the margin, so whatever came before it has ended. */
const NEXT_STATEMENT = /\n(?=(?:export|import|function|async|const|let|var|class|type|interface|enum|declare)\b)/g;
/** What a line at the margin may start with and still be part of the statement above. */
const GOES_ON = /[\s)\]}.?:&|=+{(<,/*-]/;

/**
 * Where the statement that starts at `from` ends: the first line break outside all brackets whose next line starts
 * afresh at the margin, and no further than the next declaration there, whatever the brackets came to.
 */
function statementEnd(mask: string, from: number): number {
  NEXT_STATEMENT.lastIndex = from;
  const limit = NEXT_STATEMENT.exec(mask)?.index ?? mask.length;
  let depth = 0;
  for (let at = from; at < limit; at++) {
    const c = mask[at];
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (c === '\n' && depth <= 0 && !GOES_ON.test(mask[at + 1] ?? ' ')) return at;
  }
  return limit;
}

/** Whether what a constant is set to, starting at `at`, is a function or one wrapped. */
function isFunctionValue(mask: string, at: number): boolean {
  const value = mask.slice(at, at + 400);
  if (/^(?:async\s+)?(?:function\b|[A-Za-z_$][\w$]*\s*=>)/.test(value)) return true;
  if (/^(?:React\.)?(?:forwardRef|memo)\s*[<(]/.test(value)) return true;
  const open = /^(?:async\s+)?(?:<[^()=]*>\s*)?\(/.exec(value);
  if (!open) return false;
  const after = unitEnd(mask, at + open[0].length - 1);
  return /^\s*(?::[^=;]*(?:=>[^=;]*)?)?=>/.test(mask.slice(after, after + 200));
}

interface Declared {
  name: string;
  at: number;
  exported: boolean;
  isDefault: boolean;
}

const FUNCTION = /^(export\s+(default\s+)?)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/gm;
const CONSTANT = /^(export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=\n]*(?:=>[^=\n]*)?)?=\s*/gm;

function declarations(mask: string): Declared[] {
  const functions = Array.from(mask.matchAll(FUNCTION), (m) => ({
    name: m[3],
    at: m.index,
    exported: m[1] !== undefined,
    isDefault: m[2] !== undefined,
  }));
  const constants = Array.from(mask.matchAll(CONSTANT))
    .filter((m) => isFunctionValue(mask, m.index + m[0].length))
    .map((m) => ({ name: m[2], at: m.index, exported: m[1] !== undefined, isDefault: false }));
  return [...functions, ...constants].filter((d) => isComponentName(d.name)).sort((a, b) => a.at - b.at);
}

/** The names a file exports further down: `export { A }`, `export default A`, `export default memo(A)`. */
function exportedLater(mask: string): { named: Set<string>; byDefault: Set<string> } {
  const named = new Set<string>();
  const byDefault = new Set<string>();
  for (const m of mask.matchAll(/^export\s*\{([^}]*)\}(?!\s*from)/gm)) {
    for (const part of m[1].split(',')) {
      const [local, , as] = part.trim().split(/\s+/);
      if (local) (as === 'default' ? byDefault : named).add(local);
    }
  }
  for (const m of mask.matchAll(/^export\s+default\s+(?:[\w$.]+\s*\(\s*)*([A-Z][\w$]*)\s*[);,\n]/gm))
    byDefault.add(m[1]);
  return { named, byDefault };
}

/** `export default () => …` and the like, which only the file can name. */
const UNNAMED =
  /^export\s+default\s+(?=(?:async\s+)?(?:function\s*\*?\s*\(|\(|[\w$]+\s*=>)|(?:React\.)?(?:forwardRef|memo)\s*(?:<[^()]*>)?\s*\(\s*(?:async\s*)?(?:\(|function\b))/gm;

function inScript(file: string, mask: string): FoundComponent[] {
  const starts = lineStarts(mask);
  const later = exportedLater(mask);
  const span = (name: string, at: number, isDefault: boolean): FoundComponent => {
    const end = mask.slice(0, statementEnd(mask, at)).trimEnd().length;
    return {
      name: name.slice(0, MAX_COMPONENT_NAME),
      line: lineAt(starts, at),
      end: lineAt(starts, end - 1),
      isDefault,
    };
  };
  const found = declarations(mask)
    .filter((d) => d.exported || later.named.has(d.name) || later.byDefault.has(d.name))
    .map((d) => span(d.name, d.at, d.isDefault || later.byDefault.has(d.name)));
  for (const m of mask.matchAll(UNNAMED)) found.push(span(fileName(file), m.index, true));
  return found.sort((a, b) => a.line - b.line);
}

/** An Angular component file's class, from the line of its name to where it closes. */
function inAngular(mask: string): FoundComponent[] {
  const m = /^export\s+(default\s+)?class\s+([A-Za-z_$][\w$]*)/m.exec(mask);
  if (!m || !mask.includes('@Component')) return [];
  const starts = lineStarts(mask);
  const end = mask.slice(0, statementEnd(mask, m.index)).trimEnd().length;
  const name = m[2].slice(0, MAX_COMPONENT_NAME);
  return [{ name, line: lineAt(starts, m.index), end: lineAt(starts, end - 1), isDefault: m[1] !== undefined }];
}

export function componentsIn(file: string, text: string): FoundComponent[] {
  if (ONE_FILE.test(file)) {
    const name = fileName(file).slice(0, MAX_COMPONENT_NAME);
    return [{ name, line: 1, end: text.split('\n').length, isDefault: true }];
  }
  if (ANGULAR.test(file)) return inAngular(maskSource(text));
  return SCRIPT.test(file) ? inScript(file, maskSource(text)) : [];
}
