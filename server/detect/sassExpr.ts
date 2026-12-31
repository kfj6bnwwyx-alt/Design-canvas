// A length worked out from Sass text, where it is plain: numbers in `rem` or `px`, variables, `+ - * /`, parentheses
// and `math.div`. Anything else (a function, `vw`, a variable nothing sets) is not read, and says which variable it
// was in so the detection note can name it.

import { spend } from '../readBudget.ts';

/** What working out one number, variable or group costs of a read's share. */
const PER_FACTOR = 10;

type Unit = '' | 'px' | 'rem';

export interface Quantity {
  n: number;
  unit: Unit;
}

export type Outcome<T> = { ok: true; value: T } | { ok: false; blame?: string };

export const unread = <T>(blame?: string): Outcome<T> => ({ ok: false, blame });
const good = (n: number, unit: Unit): Outcome<Quantity> => ({ ok: true, value: { n, unit } });

/** The value of a variable by name, as a length. */
export type Resolve = (name: string) => Outcome<Quantity>;

const NUMBER = /-?(?:\d+(?:\.\d*)?|\.\d+)(rem|px)?(?![\w%.])/y;

/** The sum or difference of two lengths of one unit. */
function sum(a: Quantity, b: Quantity, sign: 1 | -1): Outcome<Quantity> {
  return a.unit === b.unit ? good(a.n + sign * b.n, a.unit) : unread();
}

/** A product: one side is a plain number. */
function times(a: Quantity, b: Quantity): Outcome<Quantity> {
  if (a.unit && b.unit) return unread();
  return good(a.n * b.n, a.unit || b.unit);
}

/** A quotient: a length over a plain number, or two lengths of one unit. */
function over(a: Quantity, b: Quantity): Outcome<Quantity> {
  if (b.n === 0) return unread();
  if (!b.unit) return good(a.n / b.n, a.unit);
  return a.unit === b.unit ? good(a.n / b.n, '') : unread();
}

const OPS = {
  '+': (a: Quantity, b: Quantity) => sum(a, b, 1),
  '-': (a: Quantity, b: Quantity) => sum(a, b, -1),
  '*': times,
  '/': over,
} as const;

type Op = keyof typeof OPS;

class Parser {
  private pos = 0;

  constructor(
    private readonly text: string,
    private readonly resolve: Resolve,
  ) {}

  parse(): Outcome<Quantity> {
    const result = this.sum();
    this.space();
    return result.ok && this.pos < this.text.length ? unread() : result;
  }

  private space() {
    while (this.text[this.pos] === ' ') this.pos++;
  }

  /** `+` or `-` with a space after it, so `a -b` and `1-2` are never a subtraction. */
  private additive(): Op | null {
    this.space();
    const c = this.text[this.pos];
    return (c === '+' || c === '-') && this.text[this.pos + 1] === ' ' ? c : null;
  }

  private multiplicative(): Op | null {
    this.space();
    const c = this.text[this.pos];
    return c === '*' || c === '/' ? c : null;
  }

  private chain(next: () => Outcome<Quantity>, op: () => Op | null): Outcome<Quantity> {
    let left = next();
    for (let o = op(); left.ok && o; o = op()) {
      this.pos++;
      const right = next();
      left = right.ok ? OPS[o](left.value, right.value) : right;
    }
    return left;
  }

  private sum(): Outcome<Quantity> {
    return this.chain(
      () => this.product(),
      () => this.additive(),
    );
  }

  private product(): Outcome<Quantity> {
    return this.chain(
      () => this.factor(),
      () => this.multiplicative(),
    );
  }

  private factor(): Outcome<Quantity> {
    spend(PER_FACTOR);
    this.space();
    const rest = this.text.slice(this.pos);
    if (rest.startsWith('(')) return this.parenthesised();
    if (rest.startsWith('math.div(')) return this.division();
    if (rest.startsWith('$')) return this.variable();
    if (/^-[$(]/.test(rest)) return this.negated();
    return this.number();
  }

  private parenthesised(): Outcome<Quantity> {
    this.pos++;
    const inner = this.sum();
    this.space();
    if (this.text[this.pos] !== ')') return unread();
    this.pos++;
    return inner;
  }

  private division(): Outcome<Quantity> {
    this.pos += 'math.div'.length + 1;
    const a = this.sum();
    this.space();
    if (!a.ok || this.text[this.pos] !== ',') return unread(a.ok ? undefined : a.blame);
    this.pos++;
    const b = this.sum();
    this.space();
    if (!b.ok || this.text[this.pos] !== ')') return unread(b.ok ? undefined : b.blame);
    this.pos++;
    return over(a.value, b.value);
  }

  private variable(): Outcome<Quantity> {
    const name = /^\$([\w-]+)/.exec(this.text.slice(this.pos));
    if (!name) return unread();
    this.pos += name[0].length;
    return this.resolve(name[1]);
  }

  private negated(): Outcome<Quantity> {
    this.pos++;
    const inner = this.factor();
    return inner.ok ? good(-inner.value.n, inner.value.unit) : inner;
  }

  private number(): Outcome<Quantity> {
    NUMBER.lastIndex = this.pos;
    const m = NUMBER.exec(this.text);
    if (!m) return unread();
    this.pos = NUMBER.lastIndex;
    return good(Number.parseFloat(m[0]), (m[1] ?? '') as Unit);
  }
}

/** The length the text works out to, or why it can't be known. */
export const evaluate = (text: string, resolve: Resolve): Outcome<Quantity> => new Parser(text, resolve).parse();

const round = (n: number) => Math.round(n * 100) / 100;

/** A length in px (rem at 16px); a plain 0 is 0, and any other plain number or unit is no length. */
export function inPx({ n, unit }: Quantity): number | null {
  if (unit === 'px') return round(n);
  if (unit === 'rem') return round(n * 16);
  return n === 0 ? 0 : null;
}
