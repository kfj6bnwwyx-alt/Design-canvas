// What a file imports and passes on, read as text and never run.

import type { ImportedName, ImportLine } from '../../src/shared/components.ts';
import { codeOf, type SourceCode } from './sourceCode.ts';

/** Neither word can be a name, so what one of them starts ends before the next: each character is read once. */
const KEYWORD = /(?<![\w$.])(?:import|export)(?![\w$])/g;
const DYNAMIC = /(?<![\w$.])import\s*\(\s*(["'`])/g;

/** An `import` or `export`, and the code after it as far as the next. */
interface Statement {
  word: string;
  at: number;
  rest: string;
}

function statements({ code }: SourceCode): Statement[] {
  const found = Array.from(code.matchAll(KEYWORD));
  return found.map(({ 0: word, index }, i) => ({
    word,
    at: index + word.length,
    rest: code.slice(index + word.length, found[i + 1]?.index),
  }));
}

/** `A`, `A as B` and `type A` of a `{ … }` list; a type is left out. */
function listed(list: string): ImportedName[] {
  return list.split(',').flatMap((part) => {
    const words = part.trim().split(/\s+/).filter(Boolean);
    if (!words.length || (words[0] === 'type' && words.length > 1 && words[1] !== 'as')) return [];
    return [{ imported: words[0], local: words[2] ?? words[0] }];
  });
}

/** The names of a clause: `X`, `{ A }`, `* as Y`, `X, { A }`, or an export's bare `*`. */
function namesOf(clause: string): ImportedName[] {
  const braces = /\{([^{}]*)\}/.exec(clause);
  const star = /\*(?:\s+as\s+([\w$]+))?/.exec(clause);
  const first = /^\s*([A-Za-z_$][\w$]*)\s*(?:,|$)/.exec(clause);
  return [
    ...(first ? [{ imported: 'default', local: first[1] }] : []),
    ...(star ? [{ imported: '*', local: star[1] ?? '*' }] : []),
    ...(braces ? listed(braces[1]) : []),
  ];
}

/** What stands before the `from` of a statement; '' for a bare `import '…'`, null for one that names no file. */
function clauseOf(word: string, before: string): string | null {
  const said = before.trimEnd();
  // An `export` with a quote and no `from` is a value, not another file.
  if (!said) return word === 'import' ? '' : null;
  return /(?:^|[^\w$])from$/.test(said.slice(-5)) ? said.slice(0, -4) : null;
}

/** `import … from '…'`, `export … from '…'` and a bare `import '…'`. */
function fixed(source: SourceCode, { word, at, rest }: Statement): ImportLine | null {
  const before = /^[\w$\s{},*]*/.exec(rest)?.[0] ?? '';
  const quote = rest[before.length];
  if (quote !== '"' && quote !== "'") return null;
  const clause = clauseOf(word, before);
  if (clause === null || /^\s*type\s+(?!from\b)[\w$*{]/.test(clause)) return null;
  return { from: source.string(at + before.length), names: namesOf(clause), passesOn: word === 'export' };
}

/** What `lazy(() => import(…))` is called, and what of the module it takes. */
function dynamic(source: SourceCode, m: RegExpExecArray): ImportLine {
  const { code } = source;
  const at = m.index + m[0].length - 1;
  const before = code.slice(Math.max(0, m.index - 200), m.index);
  const local =
    /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:[\w$]+\.)?lazy\s*\(\s*(?:async\s*)?\(\s*\)\s*=>\s*$/.exec(before);
  const after = code.slice(at, at + 300);
  const picked = /^["'`][^"'`]*["'`]\s*\)\s*\.then\(\s*\(?\s*([\w$]+)\s*\)?\s*=>[^;]*?\b\1\.([\w$]+)/.exec(after);
  return {
    from: source.string(at),
    names: [{ imported: picked?.[2] ?? 'default', local: local?.[1] ?? '' }],
    passesOn: false,
  };
}

export function importsIn(text: string | SourceCode): ImportLine[] {
  const source = codeOf(text);
  const found: [number, ImportLine | null][] = [
    ...statements(source).map((s): [number, ImportLine | null] => [s.at, fixed(source, s)]),
    ...Array.from(source.code.matchAll(DYNAMIC), (m): [number, ImportLine | null] => [m.index, dynamic(source, m)]),
  ];
  return found.sort((a, b) => a[0] - b[0]).flatMap(([, line]) => (line?.from ? [line] : []));
}

/** The names a file exports without saying from where (`export { A, B as C }`): its own, or ones it imported. */
export function localExports(text: string | SourceCode): { local: string; exported: string }[] {
  const exports = statements(codeOf(text)).filter((s) => s.word === 'export');
  const lists = exports.flatMap(({ rest }) => {
    const m = /^\s*\{([^{}]*)\}(?!\s*from\b)/.exec(rest);
    return m ? listed(m[1]).map(({ imported, local }) => ({ local: imported, exported: local })) : [];
  });
  const byDefault = exports.flatMap(({ rest }) => {
    const m = /^\s+default\s+([A-Za-z_$][\w$]*)\s*(?:;|\n|$)/.exec(rest);
    return m ? [{ local: m[1], exported: 'default' }] : [];
  });
  return [...lists, ...byDefault];
}
