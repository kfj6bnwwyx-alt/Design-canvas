// The types a file declares, found in one go over it however many are asked for. A name declared twice (in two
// functions, or an interface added to) could be either, so it is given as neither, and so is one that is also imported:
// what is declared is then some other function's.

import type { ReadBudget } from '../readBudget.ts';
import { pastAngles, splitTop, trimmed } from './codeSpans.ts';
import { importedNames } from './importedNames.ts';
import type { SourceCode } from './sourceCode.ts';

export interface DeclaredType {
  kind: 'interface' | 'alias' | 'unclear';
  /** Where an alias's value starts, or just after an interface's name and generics. */
  at: number;
  generics: ReadonlySet<string>;
}

const DECLARED = /(?<![\w$.])(type|interface)\s+([A-Za-z_$][\w$]*)/g;

const UNCLEAR: DeclaredType = { kind: 'unclear', at: 0, generics: new Set() };

export class FileTypes {
  private imported: ReadonlySet<string> = new Set();
  private places: Map<string, { word: string; at: number }[]> | null = null;
  private readonly read = new Map<string, DeclaredType>();

  constructor(
    private readonly source: SourceCode,
    private readonly budget: ReadBudget,
  ) {}

  /** The type by that name, or null when the file declares none. */
  get(name: string): DeclaredType | null {
    this.places ??= this.all();
    const places = this.places.get(name);
    if (!places) return null;
    const known = this.read.get(name) ?? (this.imported.has(name) ? UNCLEAR : this.readAt(places));
    this.read.set(name, known);
    return known;
  }

  private all(): Map<string, { word: string; at: number }[]> {
    const { code } = this.source;
    const found = new Map<string, { word: string; at: number }[]>();
    this.budget.spend(code.length * 2);
    this.imported = importedNames(code);
    for (const m of code.matchAll(DECLARED)) {
      const at = m.index + m[0].length;
      // `type of = …` is one, `type X from './x'` in an import isn't.
      if (m[1] === 'type' && !/^\s*[=<]/.test(code.slice(at, at + 4))) continue;
      const places = found.get(m[2]);
      if (places) places.push({ word: m[1], at });
      else found.set(m[2], [{ word: m[1], at }]);
    }
    return found;
  }

  private readAt(places: { word: string; at: number }[]): DeclaredType {
    const { code } = this.source;
    const [{ word, at }] = places;
    if (places.length > 1) return UNCLEAR;
    const open = trimmed(code, [at, code.length])[0];
    const past = code[open] === '<' ? pastAngles(code, open, code.length) : open;
    if (!this.budget.spend((past < 0 ? code.length : past) - at) || past < 0) return UNCLEAR;
    const names = past > open ? splitTop(code, [open + 1, past - 1], ',') : [];
    const generics = new Set(
      names.flatMap((s) => /^\s*(?:(?:const|in|out)\s+)*([A-Za-z_$][\w$]*)/.exec(code.slice(...s))?.[1] ?? []),
    );
    if (word === 'interface') return { kind: 'interface', at: past, generics };
    const equals = trimmed(code, [past, code.length])[0];
    return code[equals] === '=' ? { kind: 'alias', at: equals + 1, generics } : UNCLEAR;
  }

  /** Where the body of an interface opens, whatever the types it extends are given; -1 when it doesn't. */
  bodyFrom(at: number): number {
    const { code } = this.source;
    let i = at;
    while (i >= 0 && i < code.length && !'{;}'.includes(code[i])) {
      i = code[i] === '<' ? pastAngles(code, i, code.length) : i + 1;
    }
    this.budget.spend((i < 0 ? code.length : i) - at);
    return code[i] === '{' ? i : -1;
  }
}
