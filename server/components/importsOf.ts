// What a file imports and passes on, read as text and never run.

import type { ImportedName, ImportLine } from '../../src/shared/components.ts';
import { maskSource } from './maskSource.ts';

/** `import … from`, `export … from` and a bare `import`: the clause, then the quote the specifier opens with. */
const STATEMENT = /(?<![\w$.])(import|export)(?![\w$])(?:\s+([\w$\s{},*]*?)\s*(?<![\w$])from)?\s*(["'])/g;
const DYNAMIC = /(?<![\w$.])import\s*\(\s*(["'])/g;

/** The specifier between the quote at `at` and its partner, read from the text itself. */
function specifier(text: string, at: number): string {
  const end = text.indexOf(text[at], at + 1);
  return end < 0 ? '' : text.slice(at + 1, end);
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
  const braces = /\{([^}]*)\}/.exec(clause);
  const star = /\*(?:\s+as\s+([\w$]+))?/.exec(clause);
  const first = /^\s*([A-Za-z_$][\w$]*)\s*(?:,|$)/.exec(clause);
  return [
    ...(first ? [{ imported: 'default', local: first[1] }] : []),
    ...(star ? [{ imported: '*', local: star[1] ?? '*' }] : []),
    ...(braces ? listed(braces[1]) : []),
  ];
}

function statement(text: string, m: RegExpExecArray): ImportLine | null {
  const [whole, word, clause = ''] = m;
  if (/^\s*type\s+(?!from\b)[\w$*{]/.test(clause)) return null;
  // An `export` with a quote and no `from` is a value, not another file.
  if (word === 'export' && !/from\s*["']$/.test(whole)) return null;
  const from = specifier(text, m.index + whole.length - 1);
  return { from, names: namesOf(clause), passesOn: word === 'export' };
}

/** What `lazy(() => import(…))` is called, and what of the module it takes. */
function dynamic(text: string, mask: string, m: RegExpExecArray): ImportLine {
  const at = m.index + m[0].length - 1;
  const before = mask.slice(Math.max(0, m.index - 200), m.index);
  const local =
    /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:[\w$]+\.)?lazy\s*\(\s*(?:async\s*)?\(\s*\)\s*=>\s*$/.exec(before);
  const after = mask.slice(at, at + 300);
  const picked = /^["'][^"']*["']\s*\)\s*\.then\(\s*\(?\s*([\w$]+)\s*\)?\s*=>[^;]*?\b\1\.([\w$]+)/.exec(after);
  return {
    from: specifier(text, at),
    names: [{ imported: picked?.[2] ?? 'default', local: local?.[1] ?? '' }],
    passesOn: false,
  };
}

export function importsIn(text: string): ImportLine[] {
  const mask = maskSource(text);
  const found: [number, ImportLine | null][] = [
    ...Array.from(mask.matchAll(STATEMENT), (m): [number, ImportLine | null] => [m.index, statement(text, m)]),
    ...Array.from(mask.matchAll(DYNAMIC), (m): [number, ImportLine | null] => [m.index, dynamic(text, mask, m)]),
  ];
  return found.sort((a, b) => a[0] - b[0]).flatMap(([, line]) => (line?.from ? [line] : []));
}

/** The names a file exports without saying from where (`export { A, B as C }`): its own, or ones it imported. */
export function localExports(text: string): { local: string; exported: string }[] {
  const mask = maskSource(text);
  const lists = Array.from(mask.matchAll(/(?<![\w$.])export\s*\{([^}]*)\}(?!\s*from\b)/g)).flatMap((m) =>
    listed(m[1]).map(({ imported, local }) => ({ local: imported, exported: local })),
  );
  const byDefault = Array.from(
    mask.matchAll(/(?<![\w$.])export\s+default\s+([A-Za-z_$][\w$]*)\s*(?:;|\r?\n|$)/g),
    (m) => ({
      local: m[1],
      exported: 'default',
    }),
  );
  return [...lists, ...byDefault];
}
