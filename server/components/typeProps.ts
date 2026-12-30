// The props a TypeScript type declares, read from the file it is written in and never run. A type from another file, or
// one worked out from others, is not guessed at: what could be read stays, and the answer says there is more.

import { MAX_COMPONENT_NAME, type PartKind } from '../../src/shared/components.ts';
import { unitEnd } from '../detect/jsLiteral.ts';
import { type Span, splitTop, statementSpan, trimmed } from './codeSpans.ts';
import { cvaVariants } from './cvaProps.ts';
import type { SourceCode } from './sourceCode.ts';

export interface Declared {
  name: string;
  kind: PartKind;
  values?: string[];
  fallback?: string;
}

/** The props read so far, in the order met, and whether there may be others. */
export class Props {
  private readonly found = new Map<string, Declared>();
  unread = false;

  add(prop: Declared): void {
    const name = prop.name.slice(0, MAX_COMPONENT_NAME);
    const had = this.found.get(name);
    this.found.set(name, had ? { ...prop, ...had, name } : { ...prop, name });
  }

  has(name: string): boolean {
    return this.found.has(name);
  }

  set(name: string, patch: Partial<Declared>): void {
    const had = this.found.get(name);
    if (had) this.found.set(name, { ...had, ...patch });
  }

  list(): Declared[] {
    return [...this.found.values()].slice(0, 100);
  }
}

const MAX_DEPTH = 6;
const NAMED = /^([A-Za-z_$][\w$.]*)\s*/;
const escaped = (name: string) => name.replace(/\$/g, '\\$');

/** Words that say what a value is without naming a type of anyone's. */
const PLAIN =
  /^(object|unknown|any|never|void|symbol|bigint|Date|Function|RegExp|URL|File|Blob)$|^(React\.)?(CSSProperties|Ref|RefObject|Key|ElementType|ComponentType)\b|(Handler|Ref)(<|$)/;
const SLOT = /(?<![\w$])(ReactNode|ReactElement|ReactPortal|JSX\.Element|Snippet|VNode)(?![\w$])/;

/** The most parts and members of types gone over, each of which may be looked up in the whole file. */
const MAX_READ = 300;

export class TypeReader {
  private left = MAX_READ;

  /** Whether there is room for one more; when there isn't, there is more than is read. */
  private room(): boolean {
    if (this.left > 0) {
      this.left--;
      return true;
    }
    this.out.unread = true;
    return false;
  }

  constructor(
    private readonly source: SourceCode,
    private readonly out: Props,
  ) {}

  /** Take the props of the type written in `span`. */
  take(span: Span, depth = 0): void {
    const { code } = this.source;
    const parts = splitTop(code, span, '&');
    for (const part of parts) if (this.room()) this.one(trimmed(code, part), depth);
  }

  private one([from, to]: Span, depth: number): void {
    const { code } = this.source;
    if (depth > MAX_DEPTH) this.out.unread = true;
    else if (code[from] === '{') this.members([from + 1, to - 1]);
    else if (code[from] === '(') this.take([from + 1, to - 1], depth + 1);
    else this.named([from, to], depth);
  }

  private named([from, to]: Span, depth: number): void {
    const text = this.source.code.slice(from, to);
    const m = NAMED.exec(text);
    if (!m) {
      this.out.unread = true;
      return;
    }
    const name = m[1].replace(/^React\./, '');
    const inner: Span | null = text[m[0].length] === '<' ? [from + m[0].length + 1, to - 1] : null;
    if (name === 'VariantProps') this.variantsOf(inner);
    else if (inner && /^(PropsWithChildren|FC|FunctionComponent|Readonly)$/.test(name)) {
      this.take(inner, depth + 1);
      if (name === 'PropsWithChildren') this.out.add({ name: 'children', kind: 'slot' });
    } else if (!this.declaredHere(name, depth)) this.out.unread = true;
  }

  private variantsOf(inner: Span | null): void {
    const of = inner && /typeof\s+([A-Za-z_$][\w$]*)/.exec(this.source.code.slice(...inner))?.[1];
    if (!of || !cvaVariants(this.source, of, this.out)) this.out.unread = true;
  }

  /** An interface or an alias of this file by that name, taken into the props; false when it has neither. */
  private declaredHere(name: string, depth: number): boolean {
    if (!/^[A-Za-z_$][\w$]*$/.test(name)) return false;
    const { code } = this.source;
    const face = new RegExp(`(?<![\\w$.])interface\\s+${escaped(name)}(?![\\w$])`).exec(code);
    if (face) {
      this.interfaceAt(face.index + face[0].length, depth);
      return true;
    }
    const alias = this.alias(name);
    if (alias) this.take(alias, depth + 1);
    return alias !== null;
  }

  /** What a `type` of this file stands for. */
  alias(name: string): Span | null {
    if (!/^[A-Za-z_$][\w$]*$/.test(name)) return null;
    const { code } = this.source;
    const m = new RegExp(`(?<![\\w$.])type\\s+${escaped(name)}(?![\\w$])[^=;{]{0,200}=\\s*`).exec(code);
    return m ? trimmed(code, statementSpan(code, m.index + m[0].length)) : null;
  }

  private interfaceAt(from: number, depth: number): void {
    const { code } = this.source;
    const open = code.indexOf('{', from);
    if (open < 0) return;
    this.members([open + 1, unitEnd(code, open) - 1]);
    const parents = /(?<![\w$])extends\s/.exec(code.slice(from, open));
    if (!parents) return;
    for (const parent of splitTop(code, [from + parents.index + parents[0].length, open], ',')) {
      if (this.room()) this.one(trimmed(code, parent), depth + 1);
    }
  }

  private members(body: Span): void {
    const { code } = this.source;
    for (const span of splitTop(code, body, ';,', true)) if (this.room()) this.member(trimmed(code, span));
  }

  /** `name?: Type`, a method, or something that names no prop. */
  private member([from, to]: Span): void {
    const text = this.source.code.slice(from, to);
    if (text.startsWith('[')) {
      this.out.unread = true;
      return;
    }
    const m = /^(?:readonly\s+)?(?:(["'])[^"']*\1|([A-Za-z_$][\w$-]*))\s*\??\s*/.exec(text);
    if (!m) return;
    const name = m[2] ?? this.source.string(from + text.indexOf(m[1]));
    const rest = m[0].length;
    if (text[rest] !== ':') this.out.add({ name, kind: 'other' });
    else this.out.add({ name, ...this.kindOf(name, trimmed(this.source.code, [from + rest + 1, to])) });
  }

  /** What a designer does with a value of this type. */
  kindOf(name: string, span: Span, depth = 0): Omit<Declared, 'name'> {
    const { code } = this.source;
    const options = splitTop(code, span, '|')
      .map((o) => trimmed(code, o))
      .filter((o) => !/^(undefined|null)$/.test(code.slice(...o)));
    if (name === 'children') return { kind: 'slot' };
    const values = options.map((o) => this.literal(o));
    if (values.length && values.every((v) => v !== null)) return { kind: 'variant', values: values as string[] };
    const words = options.map((o) => code.slice(...o));
    if (words.length && words.every((w) => /^(boolean|true|false)$/.test(w))) return { kind: 'state' };
    if (words.length && words.every((w) => /^(string|number)$/.test(w))) return { kind: 'content' };
    return this.otherKind(words.join(' | '), options, name, depth);
  }

  private otherKind(text: string, options: Span[], name: string, depth: number): Omit<Declared, 'name'> {
    if (text.includes('=>')) return { kind: 'other' };
    if (SLOT.test(text)) return { kind: 'slot' };
    if (/[{[]/.test(text) || PLAIN.test(text)) return { kind: 'other' };
    const alias = options.length === 1 && depth < MAX_DEPTH ? this.alias(text) : null;
    if (alias) return this.kindOf(name, alias, depth + 1);
    // An interface of this file is an object; a name from anywhere else could be anything.
    if (
      !new RegExp(`(?<![\\w$.])interface\\s+${escaped(/^[\w$]*/.exec(text)?.[0] ?? '')}(?![\\w$])`).test(
        this.source.code,
      )
    ) {
      this.out.unread = true;
    }
    return { kind: 'other' };
  }

  /** A string or a number written as a type, or null. */
  private literal([from, to]: Span): string | null {
    const text = this.source.code.slice(from, to);
    if (/^-?\d+(\.\d+)?$/.test(text)) return text;
    const quoted = /^(["'`])[^"'`]*\1$/.test(text);
    return quoted ? this.source.string(from).slice(0, MAX_COMPONENT_NAME) : null;
  }
}
