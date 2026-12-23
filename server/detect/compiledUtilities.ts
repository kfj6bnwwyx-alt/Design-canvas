import { stripComments } from './themeCss.ts';

// What a compiled Bootstrap stylesheet says its utility classes set: read as text from rules whose selector is the one
// class (`.p-3`), with the custom properties of `:root` put in where a value names one.

/** The classes read: what the canvas names spacing, type size, corners and colours by. */
const UTILITY = /^\.((?:p-\d{1,2}|fs-[1-6]|rounded(?:-\w+)?|text-[\w-]+))$/;
/** The width Bootstrap's responsive type is at its full size from. */
const FULL_SIZE = /^@media\s*(?:screen\s+and\s*)?\(\s*min-width:\s*1200px\s*\)$/i;
/** Blocks whose rules hold wherever the page is. */
const TRANSPARENT = /^@(?:layer|supports)\b/i;

type Declarations = Map<string, string>;

export class CompiledUtilities {
  readonly root: Declarations = new Map();
  private readonly plain = new Map<string, Declarations>();
  private readonly full = new Map<string, Declarations>();

  constructor(css: string) {
    for (const { selector, body, wide } of rules(stripComments(css))) this.take(selector, body, wide);
  }

  private take(selector: string, body: string, wide: boolean): void {
    const list = selector.split(',').map((s) => s.trim());
    if (!wide && list.some((s) => s === ':root' || s === 'html')) declare(this.root, body);
    const into = wide ? this.full : this.plain;
    for (const s of list) {
      const cls = UTILITY.exec(s)?.[1];
      if (!cls) continue;
      const own = into.get(cls) ?? new Map();
      declare(own, body);
      into.set(cls, own);
    }
  }

  /** Whether Bootstrap 5's Sass made this sheet: it always writes its variables on the root. */
  isBootstrap(): boolean {
    return [...this.root.keys()].some((name) => name.startsWith('--bs-'));
  }

  /** The class names read, whatever they set. */
  classes(): string[] {
    return [...this.plain.keys()];
  }

  /** What a class sets a property to at full width, with the variables in it put in; null when it sets none. */
  value(cls: string, prop: string): string | null {
    const own = this.plain.get(cls);
    const text = this.full.get(cls)?.get(prop) ?? own?.get(prop);
    return text === undefined ? null : this.resolved(text, own);
  }

  private resolved(text: string, own: Declarations | undefined): string | null {
    let out = text;
    // A variable may name another, a few deep; one that never ends is no value.
    for (let i = 0; i < 6 && out.includes('var('); i++) {
      out = out.replace(/var\(\s*(--[\w-]+)\s*(?:,([^()]*))?\)/g, (whole, name: string, fallback?: string) => {
        return own?.get(name) ?? this.root.get(name) ?? fallback?.trim() ?? whole.replace('var(', 'unset(');
      });
    }
    return /var\(|unset\(/.test(out) ? null : out;
  }
}

/** The declarations of a rule, the last of a name winning. */
function declare(into: Declarations, body: string): void {
  for (const piece of body.split(';')) {
    const colon = piece.indexOf(':');
    if (colon < 0) continue;
    const value = piece.slice(colon + 1).replace(/\s*!important\s*$/i, '');
    into.set(piece.slice(0, colon).trim(), value.trim());
  }
}

interface Rule {
  selector: string;
  body: string;
  /** From the full-size width only. */
  wide: boolean;
}

/** What a block is: rules that hold everywhere, those from the full-size width, one rule, or something not read. */
type Block = 'any' | 'wide' | 'rule' | 'other';

function blockOf(prelude: string, outer: Block): Block {
  if (outer === 'rule' || outer === 'other') return 'other';
  if (!prelude.startsWith('@')) return 'rule';
  if (TRANSPARENT.test(prelude)) return outer;
  return FULL_SIZE.test(prelude) ? 'wide' : 'other';
}

/** The style rules of a sheet, in one pass over its braces; those in a block that isn't read are left out. */
function* rules(css: string): Generator<Rule> {
  const open: { block: Block; prelude: string; from: number }[] = [];
  let from = 0;
  const outer = (): Block => open.at(-1)?.block ?? 'any';
  // A string may hold any of the marks.
  for (const { 0: mark, index } of css.matchAll(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[{};]/gs)) {
    if (mark === '{') {
      const prelude = css.slice(from, index).trim();
      open.push({ block: blockOf(prelude, outer()), prelude, from: index + 1 });
    } else if (mark === '}') {
      const closed = open.pop();
      if (closed?.block === 'rule')
        yield { selector: closed.prelude, body: css.slice(closed.from, index), wide: outer() === 'wide' };
    }
    if (mark.length === 1) from = index + 1;
  }
}
