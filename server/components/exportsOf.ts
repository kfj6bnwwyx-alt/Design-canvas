// The components a file exports, read as text and never run (SPEC.md "The component label"): an exported function or
// a constant holding one, whose name starts with a capital. A single-file component (`.vue`, `.svelte`, `.astro`) is
// one by itself. Where one can't be told from the text it is left out, so an element in it is *Not sure*.

import path from 'node:path';
import { type FoundComponent, MAX_COMPONENT_NAME } from '../../src/shared/components.ts';
import { unitEnd } from '../detect/jsLiteral.ts';
import { localExports } from './importsOf.ts';
import { codeOf, type SourceCode } from './sourceCode.ts';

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

/** A line that begins a statement of its own at the margin, so whatever came before it has ended. */
const STATEMENT = /(?:^|\n)(?=(?:export|import|function|async|const|let|var|class|type|interface|enum|declare)\b)/g;
/** What a line at the margin may start with and still be part of the statement above. */
const GOES_ON = /[\s)\]}.?:&|=+{(<,/*-]/;

interface Statement {
  /** Where it starts in the code. */
  at: number;
  /** Its code, as far as the next one at the margin. Each is read by itself, so what never closes ends with it. */
  text: string;
}

function statementsOf({ code }: SourceCode): Statement[] {
  const starts = Array.from(code.matchAll(STATEMENT), (m) => m.index + m[0].length);
  return starts.map((at, i) => ({ at, text: code.slice(at, starts[i + 1]) }));
}

/** Where a statement ends: the first line break outside all brackets whose next line starts afresh at the margin. */
function endOf(text: string): number {
  let depth = 0;
  for (let at = 0; at < text.length; at++) {
    const c = text[at];
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (c === '\n' && depth <= 0 && !GOES_ON.test(text[at + 1] ?? ' ')) return at;
  }
  return text.length;
}

/** Whether what a constant is set to, starting at `at`, is a function or one wrapped. */
function isFunctionValue(text: string, at: number): boolean {
  const value = text.slice(at, at + 400);
  if (/^(?:async\s+)?(?:function\b|[A-Za-z_$][\w$]*\s*=>)/.test(value)) return true;
  if (/^(?:React\.)?(?:forwardRef|memo)\s*[<(]/.test(value)) return true;
  const open = /^(?:async\s+)?(?:<[^()=]*>\s*)?\(/.exec(value);
  if (!open) return false;
  const after = unitEnd(text, at + open[0].length - 1);
  return /^\s*(?::[^=;]*(?:=>[^=;]*)?)?=>/.test(text.slice(after, after + 200));
}

interface Declared extends Statement {
  name: string;
  exported: boolean;
  isDefault: boolean;
  /** A function: a component, if it is exported. Anything else may draw something, but can't be read as one. */
  isFunction: boolean;
}

const FUNCTION = /^(export\s+(default\s+)?)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/;
const CLASS = /^(export\s+(default\s+)?)?class\s+([A-Za-z_$][\w$]*)/;
const CONSTANT = /^(export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]*(?:=>[^=]*)?)?=\s*/;

/** What a statement declares under a component's name, or null. */
function declaredBy({ at, text }: Statement): Declared | null {
  const asFunction = FUNCTION.exec(text);
  const made = asFunction ?? CLASS.exec(text);
  if (made) {
    const [, exported, isDefault, name] = made;
    if (!isComponentName(name)) return null;
    return { at, text, name, exported: !!exported, isDefault: !!isDefault, isFunction: !!asFunction };
  }
  const constant = CONSTANT.exec(text);
  if (!constant || !isComponentName(constant[2])) return null;
  const isFunction = isFunctionValue(text, constant[0].length);
  // `observer(() => <p/>)` draws something, though what it makes isn't known.
  if (!isFunction && !/<[A-Za-z]/.test(text)) return null;
  return { at, text, name: constant[2], exported: !!constant[1], isDefault: false, isFunction };
}

/** The names a file exports further down: `export { A }`, `export default A`, `export default memo(A)`. */
function exportedLater(source: SourceCode, statements: Statement[]): { named: Set<string>; byDefault: Set<string> } {
  const listed = localExports(source);
  const wrapped = statements.flatMap(({ text }) => {
    const m = /^export\s+default\s+(?:[\w$.]+\s*\(\s*)*([A-Z][\w$]*)\s*[);,\n]/.exec(text);
    return m ? [m[1]] : [];
  });
  const namesOf = (byDefault: boolean) =>
    listed.filter((e) => (e.exported === 'default') === byDefault).map((e) => e.local);
  return { named: new Set(namesOf(false)), byDefault: new Set([...namesOf(true), ...wrapped]) };
}

/** `export default () => …` and the like, which only the file can name. */
const UNNAMED =
  /^export\s+default\s+(?=(?:async\s+)?(?:function\s*\*?\s*\(|\(|[\w$]+\s*=>)|(?:React\.)?(?:forwardRef|memo)\s*(?:<[^()]*>)?\s*\(\s*(?:async\s*)?(?:\(|function\b))/;

/** What of a file draws something, by the lines each part is on. */
export interface Declarations {
  /** The components it exports. */
  components: FoundComponent[];
  /** What it has under a component's name and keeps to itself, or exports in a way that can't be read as one. */
  inner: FoundComponent[];
}

/** The lines a statement is on, by the name it declares. */
function spanOf(source: SourceCode, name: string, { at, text }: Statement, isDefault: boolean): FoundComponent {
  const length = text.slice(0, endOf(text)).trimEnd().length;
  return {
    name: name.slice(0, MAX_COMPONENT_NAME),
    line: source.line(at),
    end: source.line(at + Math.max(length - 1, 0)),
    isDefault,
  };
}

function inScript(file: string, source: SourceCode): Declarations {
  const statements = statementsOf(source);
  const later = exportedLater(source, statements);
  const found: Declarations = { components: [], inner: [] };
  for (const statement of statements) {
    const d = declaredBy(statement);
    if (d) {
      const isDefault = d.isDefault || later.byDefault.has(d.name);
      const isComponent = d.isFunction && (d.exported || isDefault || later.named.has(d.name));
      (isComponent ? found.components : found.inner).push(spanOf(source, d.name, d, isDefault));
    } else if (UNNAMED.test(statement.text)) found.components.push(spanOf(source, fileName(file), statement, true));
  }
  return found;
}

/** An Angular component file's class, from the line of its name to where it closes. */
function inAngular(source: SourceCode): FoundComponent[] {
  if (!source.code.includes('@Component')) return [];
  for (const statement of statementsOf(source)) {
    const m = /^export\s+(default\s+)?class\s+([A-Za-z_$][\w$]*)/.exec(statement.text);
    if (m) return [spanOf(source, m[2], statement, m[1] !== undefined)];
  }
  return [];
}

export function declarationsIn(file: string, text: string, source?: SourceCode): Declarations {
  if (ONE_FILE.test(file)) {
    const name = fileName(file).slice(0, MAX_COMPONENT_NAME);
    return { components: [{ name, line: 1, end: text.split('\n').length, isDefault: true }], inner: [] };
  }
  if (ANGULAR.test(file)) return { components: inAngular(source ?? codeOf(text)), inner: [] };
  return SCRIPT.test(file) ? inScript(file, source ?? codeOf(text)) : { components: [], inner: [] };
}

export const componentsIn = (file: string, text: string): FoundComponent[] => declarationsIn(file, text).components;
