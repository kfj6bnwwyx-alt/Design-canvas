// The props a TypeScript type declares, read from the file it is written in and never run. Each reader answers whether
// what it took in is all there is: true only for a form it knows, read to its end. A type from another file, or one
// worked out from others, is not guessed at: what could be read stays, and the answer says there is more.

import { MAX_COMPONENT_NAME } from '../../src/shared/components.ts';
import { unitEnd } from '../detect/jsLiteral.ts';
import type { ReadBudget } from '../readBudget.ts';
import { pastAngles, type Span, splitTop, statementSpan, trimmed } from './codeSpans.ts';
import { cvaVariants } from './cvaProps.ts';
import { type Declared, merged, Props } from './props.ts';
import type { SourceCode } from './sourceCode.ts';
import { type DeclaredType, FileTypes } from './typeNames.ts';
import { holds, isKnownOption, isSlotOption } from './typeWords.ts';

const MAX_DEPTH = 6;
const NAMED = /^([A-Za-z_$][\w$.]*)\s*/;
const MEMBER = /^(?:readonly\s+)?(?:(["'])[^"']*\1|([A-Za-z_$][\w$]*))\s*\??\s*/;

/** A method that gives back nothing to show. */
const GIVES_NOTHING = /:\s*(?:void|boolean|string|number)$/;

type Said = Omit<Declared, 'name'>;
/** What a designer does with a value, and whether the type says no more than that. */
export interface Kind {
  said: Said;
  sure: boolean;
}

export class TypeReader {
  private readonly types: FileTypes;
  /** What each alias came to: many props may be of one. */
  private readonly kinds = new Map<string, Kind>();
  /** The names a declaration's own generics give, which are no types of the file's. */
  private generics: ReadonlySet<string> = new Set();

  constructor(
    private readonly source: SourceCode,
    private readonly budget: ReadBudget,
  ) {
    this.types = new FileTypes(source, budget);
  }

  /** Take the props of the type written in `span`: whether those are all it has. */
  take(span: Span, out: Props, depth = 0): boolean {
    if (depth > MAX_DEPTH) return false;
    const options = this.split(span, '|');
    if (options.length > 1) return this.each(options, out, depth, 'any');
    const parts = this.split(span, '&');
    if (parts.length > 1) return this.each(parts, out, depth, 'all');
    return parts.length === 1 && this.one(parts[0], out, depth);
  }

  /** The stretches between marks, without blanks at their ends; none once the budget is out. */
  private split(span: Span, marks: string, lines = false): Span[] {
    if (!this.budget.spend(span[1] - span[0])) return [];
    return splitTop(this.source.code, span, marks, lines).map((s) => trimmed(this.source.code, s));
  }

  /** Several types, all of which hold (`&`) or any one of which does (`|`). A prop they say differently is unsure. */
  private each(spans: Span[], out: Props, depth: number, how: 'all' | 'any'): boolean {
    let whole = true;
    const read: Props[] = [];
    for (const span of spans) {
      const props = new Props();
      whole = (how === 'any' ? this.take(span, props, depth + 1) : this.one(span, props, depth)) && whole;
      read.push(props);
      if (this.budget.ranOut) break;
    }
    return merged(read, out) && whole && !this.budget.ranOut;
  }

  private one([from, to]: Span, out: Props, depth: number): boolean {
    const { code } = this.source;
    // What an interface extends comes here by itself, however long the chain is.
    if (depth > MAX_DEPTH) return false;
    if (!this.budget.spend(to - from)) return false;
    if (code[from] !== '{' && code[from] !== '(') return this.named([from, to], out, depth);
    // Something after the bracket takes one of its members, or a list of it.
    if (unitEnd(code, from) !== to) return false;
    const inner: Span = [from + 1, to - 1];
    return code[from] === '{' ? this.members(inner, out) : this.take(inner, out, depth + 1);
  }

  private named([from, to]: Span, out: Props, depth: number): boolean {
    const { code } = this.source;
    const m = NAMED.exec(code.slice(from, to));
    if (!m) return false;
    const at = from + m[0].length;
    const end = code[at] === '<' ? pastAngles(code, at, to) : at;
    // What is left makes something else of it: `All['a']`, `A extends B ? C : D`.
    if (end !== to) return false;
    const found = this.found(m[1]);
    if (found) return this.declaredHere(found, out, depth);
    const inner = end > at ? this.split([at + 1, end - 1], ',') : [];
    return inner.length === 1 && this.wrapping(m[1].replace(/^React\./, ''), inner[0], out, depth);
  }

  /** A type of someone else's that is known by what it is given. */
  private wrapping(name: string, inner: Span, out: Props, depth: number): boolean {
    if (name === 'VariantProps') {
      const of = /^typeof\s+([A-Za-z_$][\w$]*)$/.exec(this.source.code.slice(...inner))?.[1];
      return !!of && cvaVariants(this.source, of, out, this.budget);
    }
    if (name !== 'PropsWithChildren' && name !== 'Readonly') return false;
    const whole = this.take(inner, out, depth + 1);
    if (name === 'PropsWithChildren' && !out.has('children')) out.add({ name: 'children', kind: 'slot' });
    return whole;
  }

  private found(name: string): DeclaredType | null {
    return this.generics.has(name) ? null : this.types.get(name);
  }

  /** Read a declaration with the names of its own generics. */
  private within<T>(type: DeclaredType, read: () => T): T {
    const outer = this.generics;
    this.generics = type.generics;
    const said = read();
    this.generics = outer;
    return said;
  }

  private declaredHere(type: DeclaredType, out: Props, depth: number): boolean {
    return this.within(type, () => {
      if (type.kind === 'interface') return this.interfaceAt(type.at, out, depth);
      return type.kind === 'alias' && this.take(this.valueOf(type), out, depth + 1);
    });
  }

  private valueOf({ at }: DeclaredType): Span {
    const span = trimmed(this.source.code, statementSpan(this.source.code, at));
    this.budget.spend(span[1] - at);
    return span;
  }

  /** From just after an interface's name and generics: what it extends, then its members, which come first. */
  private interfaceAt(at: number, out: Props, depth: number): boolean {
    const { code } = this.source;
    const open = this.types.bodyFrom(at);
    const close = open < 0 ? -1 : unitEnd(code, open);
    if (close < 0 || !this.budget.spend(close - at) || code[close - 1] !== '}') return false;
    let whole = this.members([open + 1, close - 1], out);
    const parents = /^\s*extends\s/.exec(code.slice(at, open));
    if (!parents) return whole && code.slice(at, open).trim() === '';
    for (const parent of this.split([at + parents[0].length, open], ',')) {
      const inherited = new Props();
      whole = this.one(parent, inherited, depth + 1) && whole;
      for (const prop of inherited.list()) if (!out.has(prop.name)) out.add(prop);
      if (inherited.more) out.more = true;
    }
    return whole && !this.budget.ranOut;
  }

  private members(body: Span, out: Props): boolean {
    let whole = true;
    for (const span of this.split(body, ';,', true)) {
      if (out.more || !this.budget.spend(span[1] - span[0])) break;
      whole = this.member(span, out) && whole;
    }
    return whole && !this.budget.ranOut;
  }

  /** `name?: Type` or a method. Anything else (`[key: string]`, a call) may be any prop. */
  private member([from, to]: Span, out: Props): boolean {
    const { code } = this.source;
    const text = code.slice(from, to);
    const m = MEMBER.exec(text);
    const after = m && text[m[0].length];
    if (!m || !after || !':(<'.includes(after)) return false;
    const name = m[2] ?? this.source.string(from + text.indexOf(m[1]));
    if (after !== ':') {
      out.add({ name, kind: 'other', ...(!GIVES_NOTHING.test(text) && { mayHold: true }) });
      return true;
    }
    const type = trimmed(code, [from + m[0].length + 1, to]);
    // `href?: never` is how one form of a union says that it takes none.
    if (code.slice(...type) === 'never') return true;
    const { said, sure } = this.kindOf(name, type);
    out.add({ name, ...said });
    return sure;
  }

  /** What a designer does with a value of this type. */
  kindOf(name: string, span: Span, depth = 0): Kind {
    const { code } = this.source;
    if (name === 'children') return { said: { kind: 'slot' }, sure: true };
    const options = this.split(span, '|').filter((o) => !/^(undefined|null)$/.test(code.slice(...o)));
    const words = options.map((o) => code.slice(...o));
    if (!words.length) return { said: { kind: 'other' }, sure: !this.budget.ranOut };
    const values = options.map((o) => this.literal(o));
    if (values.every((v) => v !== null)) return { said: { kind: 'variant', values }, sure: true };
    if (words.every((w) => /^(boolean|true|false)$/.test(w))) return { said: { kind: 'state' }, sure: true };
    if (words.every((w) => /^(string|number)$/.test(w))) return { said: { kind: 'content' }, sure: true };
    if (words.some(isSlotOption) && words.every((w, i) => isSlotOption(w) || this.isPlain(w, values[i]))) {
      return { said: { kind: 'slot' }, sure: true };
    }
    return (words.length === 1 && this.aliased(words[0], depth)) || this.other(words, values);
  }

  private isPlain = (word: string, value: string | null) => value !== null || /^(string|number|boolean)$/.test(word);

  private other(words: string[], values: (string | null)[]): Kind {
    const sure = words.every((w, i) => values[i] !== null || isKnownOption(w) || this.found(w)?.kind === 'interface');
    return { said: { kind: 'other', ...(words.some(holds) && { mayHold: true }) }, sure };
  }

  /** What a type of this file by that one name comes to; null when it isn't one's. */
  private aliased(name: string, depth: number): Kind | null {
    const type = /^[A-Za-z_$][\w$]*$/.test(name) ? this.found(name) : null;
    if (type?.kind !== 'alias') return null;
    const known = this.kinds.get(name);
    if (known) return known;
    const said: Kind =
      depth < MAX_DEPTH
        ? this.within(type, () => this.kindOf('', this.valueOf(type), depth + 1))
        : { said: { kind: 'other', mayHold: true }, sure: false };
    this.kinds.set(name, said);
    return said;
  }

  /** A string or a number written as a type, or null. */
  private literal([from, to]: Span): string | null {
    const text = this.source.code.slice(from, to);
    if (/^-?\d+(\.\d+)?$/.test(text)) return text;
    if (!/^(["'`])[^"'`]*\1$/.test(text)) return null;
    const said = this.source.string(from);
    return text[0] === '`' && said.includes('${') ? null : said.slice(0, MAX_COMPONENT_NAME);
  }
}
