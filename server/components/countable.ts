// Whether the instances of a component can be told on a page by the source marks its own elements carry (adapters/jsx.ts
// marks a host element, `<div>`, and nothing for a component, `<Card>`): read from what the component returns, as text
// and never run. One that returns another component puts no element of its own outermost, so none of it would be found
// and "none on the board" would be false. Where it can't be told, a count may be short of what there is.

import type { Countable, FoundComponent } from '../../src/shared/components.ts';
import { unitEnd } from '../detect/jsLiteral.ts';
import { readJsxTag } from '../detect/jsxTag.ts';
import type { ReadBudget } from '../readBudget.ts';
import { signatureAt } from './signature.ts';
import type { SourceCode } from './sourceCode.ts';

/** The files whose elements the build marks. */
const MARKED_FILE = /\.[jt]sx$/;
/** An element of its own: a component's name has a capital or a dot. */
const HOST = /<[a-z][\w-]*(?=[\s/>])/;
const NOTHING = /(?:null|undefined|true|false|-?\d+)(?![\w$.([])|""|''/y;
const MAX_DEPTH = 40;

/** What a component may return: an element of its own, another component, or what can't be told. */
type Root = 'host' | 'component' | 'other';
interface Read {
  roots: Root[];
  end: number;
  /** It chose between two, so what stood before was only a condition. */
  chose?: boolean;
}

class Returns {
  constructor(
    private readonly code: string,
    private readonly to: number,
    private readonly budget: ReadBudget,
  ) {}

  private skip(at: number): number {
    let i = at;
    while (i < this.to && /\s/.test(this.code[i])) i++;
    return i;
  }

  /** Just past what opens at `at`. */
  private past(at: number): number {
    const end = Math.max(at + 1, Math.min(unitEnd(this.code, at), this.to));
    this.budget.spend(end - at);
    return end;
  }

  /** What the expression at `from` may come to. */
  at(from: number, depth = 0): Read {
    const left = this.operand(this.skip(from), depth);
    if (depth > MAX_DEPTH || this.budget.ranOut) return { roots: ['other'], end: this.to };
    const next = this.skip(left.end);
    const two = this.code.slice(next, next + 2);
    if (two === '&&') return this.at(next + 2, depth + 1);
    if (two === '||' || two === '??') {
      const right = this.at(next + 2, depth + 1);
      return right.chose ? right : { roots: [...left.roots, ...right.roots], end: right.end };
    }
    if (this.code[next] !== '?') return left;
    const yes = this.at(next + 1, depth + 1);
    const colon = this.skip(yes.end);
    if (this.code[colon] !== ':') return { roots: [...yes.roots, 'other'], end: yes.end, chose: true };
    const no = this.at(colon + 1, depth + 1);
    return { roots: [...yes.roots, ...no.roots], end: no.end, chose: true };
  }

  private operand(at: number, depth: number): Read {
    const { code } = this;
    if (code[at] === '<') return this.element(at);
    if (code[at] === '(') {
      const end = this.past(at);
      const inner = depth > MAX_DEPTH ? null : this.at(at + 1, depth + 1);
      // `(a, b)`, `(a as B)`, or a call of what is in them, isn't what stands first in them.
      const isAll = inner && this.skip(inner.end) >= end - 1 && !'.([!'.includes(code[end] ?? ' ');
      if (inner && isAll) return { roots: inner.roots, end };
    }
    NOTHING.lastIndex = at;
    const nothing = NOTHING.exec(code);
    if (nothing) return { roots: [], end: at + nothing[0].length };
    return { roots: ['other'], end: this.pastWords(at) };
  }

  /** Just past anything else: up to what chooses, or its end. */
  private pastWords(from: number): number {
    const { code } = this;
    let at = from;
    while (at < this.to && this.budget.spend(0)) {
      const two = code.slice(at, at + 2);
      if (two === '?.') at += 2;
      else if (';,:?)}]'.includes(code[at]) || two === '&&' || two === '||') break;
      else at = '([{'.includes(code[at]) ? this.past(at) : at + 1;
    }
    return Math.min(at, this.to);
  }

  private element(at: number): Read {
    const { code } = this;
    const name = /^<([\w$.:-]*)/.exec(code.slice(at, at + 200))?.[1] ?? '';
    const tag = readJsxTag(code.slice(at + 1 + name.length, Math.min(this.to, at + 20_000)), 0);
    const from = at + 1 + name.length + tag.end;
    this.budget.spend(tag.end * 4);
    const end = tag.selfClosing ? from : this.closeOf(name, from);
    if (!/^(?:|Fragment|React\.Fragment)$/.test(name)) {
      return { roots: [/^[a-z][\w-]*$/.test(name) ? 'host' : 'component'], end };
    }
    // A fragment puts what is in it there: an element first is one that is always found.
    const inner = code.slice(from, end);
    if (/^\s*<[a-z][\w-]*(?=[\s/>])/.test(inner)) return { roots: ['host'], end };
    return { roots: [HOST.test(inner) ? 'other' : 'component'], end };
  }

  /** Just past the tag that closes one of this name whose content starts at `from`. */
  private closeOf(name: string, from: number): number {
    const tags = new RegExp(`<(/?)${name.replace(/[$.]/g, '\\$&')}(?=[\\s/>])`, 'g');
    tags.lastIndex = from;
    let depth = 1;
    for (let m = tags.exec(this.code); m && m.index < this.to; m = tags.exec(this.code)) {
      const at = m.index + m[0].length;
      const tag = readJsxTag(this.code.slice(at, at + 8000), 0);
      if (!this.budget.spend(tag.end * 4)) break;
      tags.lastIndex = at + tag.end;
      if (m[1]) depth--;
      else if (!tag.selfClosing) depth++;
      if (!depth) return tags.lastIndex;
    }
    return this.to;
  }

  /** What the `return`s of the body between two places come to, those of the functions in it left out. */
  inBody(from: number): Root[] {
    const { code } = this;
    const roots: Root[] = [];
    let at = from;
    while (at < this.to && this.budget.spend(0)) {
      if (code[at] === '{') at = this.isBlock(at) ? at + 1 : this.past(at);
      else if (code[at] === '(' || code[at] === '[') at = this.past(at);
      else if (code.startsWith('return', at) && !/[\w$.]/.test(code[at - 1] ?? '') && !/[\w$:]/.test(code[at + 6])) {
        const read = this.at(at + 6);
        roots.push(...read.roots);
        at = Math.max(read.end, at + 6);
      } else at++;
    }
    return roots;
  }

  /** Whether a `{` opens a block of the same function: after an `if (…)`, an `else`, a `try` or a `;`. */
  private isBlock(at: number): boolean {
    const before = this.code.slice(Math.max(0, at - 200), at).trimEnd();
    if (/(?:^|[;{}]|(?<![\w$.])(?:else|try|catch|finally|do))$/.test(before)) return true;
    if (/(?<![\w$.])case[^:]*:$|(?<![\w$.])default\s*:$/.test(before)) return true;
    if (!before.endsWith(')')) return false;
    // The word before the brackets that just closed.
    let depth = 0;
    for (let i = before.length - 1; i >= 0; i--) {
      if (before[i] === ')') depth++;
      else if (before[i] === '(' && --depth === 0)
        return /(?<![\w$.])(?:if|for|while|switch|catch)\s*$/.test(before.slice(0, i));
    }
    return true;
  }
}

/** Where the body of a component starts, and whether it is a block; null when it can't be found. */
function bodyFrom(code: string, param: [number, number] | null, from: number, to: number): [number, boolean] | null {
  const arrow = /^\s*(?:,[^()=]{0,200})?\)?\s*(?::[^={}]{0,200})?=>\s*/;
  const block = /^\s*(?:,[^()=]{0,200})?\)?\s*(?::[^={}]{0,200})?(?=\{)/;
  const start = param ? param[1] : noParams(code, from, to);
  if (start < 0) return null;
  const rest = code.slice(start, Math.min(to, start + 400));
  const after = arrow.exec(rest) ?? block.exec(rest);
  if (!after) return null;
  const at = start + after[0].length;
  return [at, code[at] === '{'];
}

/** Just inside the brackets of a function that takes nothing. */
function noParams(code: string, from: number, to: number): number {
  const m = /\(\s*(?=\))/.exec(code.slice(from, Math.min(to, from + 500)));
  return m ? from + m.index + m[0].length : -1;
}

function rootsOf(source: SourceCode, component: FoundComponent, budget: ReadBudget): Root[] | null {
  const from = source.startOfLine(component.line);
  const to = source.startOfLine(component.end + 1);
  const found = signatureAt(source.code, from);
  const body = found && bodyFrom(source.code, found.param, from, to);
  if (!body) return null;
  const [at, isBlock] = body;
  if (!isBlock) return new Returns(source.code, to, budget).at(at).roots;
  return new Returns(source.code, Math.min(to, unitEnd(source.code, at) - 1), budget).inBody(at + 1);
}

/** Whether the instances of a component of a file can be counted by the marks of its elements. */
export function countableIn(
  file: string,
  source: SourceCode,
  component: FoundComponent,
  budget: ReadBudget,
): Countable {
  if (!MARKED_FILE.test(file)) return 'no';
  const roots = rootsOf(source, component, budget);
  const [from, to] = [source.startOfLine(component.line), source.startOfLine(component.end + 1)];
  if (budget.ranOut) return 'some';
  if (roots?.length && roots.every((r) => r === 'host')) return 'yes';
  if (roots?.length && roots.every((r) => r === 'component')) return 'no';
  // An element of its own may be behind a name (`return content`), or not.
  return HOST.test(source.code.slice(from, to)) ? 'some' : 'no';
}
