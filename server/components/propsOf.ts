// The props of one component, read from its file as text and never run (SPEC.md "The Components view"): a destructured
// first argument, its type or interface in the same file, defaults, `cva` variants, and what Vue, Svelte and Astro
// write instead. They are said to be all there are only where the whole of what declares them was in a form known here:
// a wrong list is worse than *See the file*.

import type { FoundComponent } from '../../src/shared/components.ts';
import { unitEnd } from '../detect/jsLiteral.ts';
import { readJsxTag } from '../detect/jsxTag.ts';
import { ReadBudget } from '../readBudget.ts';
import { afterEquals, beforeEquals, type Span, splitTop, statementSpan, trimmed } from './codeSpans.ts';
import { cvaNames, cvaVariants } from './cvaProps.ts';
import { type Declared, Props, untypedProp } from './props.ts';
import { signatureAt } from './signature.ts';
import { SourceCode } from './sourceCode.ts';
import { TypeReader } from './typeProps.ts';
import { vueProps } from './vueProps.ts';

export type { Declared };

export interface Declaration {
  props: Declared[];
  /** There may be others, or more to one of them than is said. */
  unread: boolean;
}

/** The literal a default is, as text; undefined for anything worked out. */
export function fallbackOf(source: SourceCode, [from, to]: Span): string | undefined {
  const text = source.code.slice(from, to);
  if (/^(true|false|-?\d+(\.\d+)?)$/.test(text)) return text;
  return /^(["'`])[^"'`]*\1$/.test(text) ? source.string(from).slice(0, 100) : undefined;
}

/** What a destructured name is where nothing types it, by its default alone. */
function untyped(name: string, fallback: string | undefined, quoted: boolean): Declared {
  if (name === 'children') return { name, kind: 'slot' };
  if (fallback === undefined) return untypedProp(name);
  return untypedProp(name, { kind: !quoted && /^(true|false)$/.test(fallback) ? 'state' : 'content', fallback });
}

/** `key`, `key = default`, `key: local = default` or `'a-b': local`: false for anything else. */
function destructured(source: SourceCode, [from, to]: Span, out: Props, typed: boolean): boolean {
  const { code } = source;
  const text = code.slice(from, to);
  // Where the type is read it says all there is; with none, whatever comes is passed on unseen.
  if (text.startsWith('...')) return typed;
  const m = /^(?:(["'])[^"']*\1|([A-Za-z_$][\w$]*))/.exec(text);
  if (!m) return false;
  const name = m[2] ?? source.string(from);
  const at = afterEquals(code, [from + m[0].length, to]);
  const fallback = at ? fallbackOf(source, at) : undefined;
  const had = out.has(name);
  if (!had) out.add(untyped(name, fallback, !!at && /["'`]/.test(code[at[0]])));
  else if (fallback !== undefined) out.set(name, { fallback });
  // One the type didn't have is a sign that it wasn't read as it is.
  return had || !typed;
}

/** The entries of `{ … }` at `from`, each taken as a prop: whether they are all there are, or the type has said. */
export function takeDestructured(source: SourceCode, from: number, out: Props, typed: boolean): boolean {
  const close = unitEnd(source.code, from) - 1;
  let whole = source.code[close] === '}';
  for (const span of splitTop(source.code, [from + 1, close], ',')) {
    whole = destructured(source, trimmed(source.code, span), out, typed) && whole;
  }
  return whole;
}

/** Variants of a `cva` the component calls, for names it takes that nothing typed: false when one can't be read. */
function calledVariants(source: SourceCode, [from, to]: Span, out: Props, budget: ReadBudget): boolean {
  const open = new Set(
    out
      .list()
      .filter((p) => p.kind === 'other')
      .map((p) => p.name),
  );
  const names = open.size ? cvaNames(source) : [];
  const words = new Set(names.length && budget.spend(to - from) ? source.code.slice(from, to).match(/[\w$]+/g) : []);
  return names
    .filter((name) => words.has(name))
    .every((name) => cvaVariants(source, name, out, budget, (key) => open.has(key)));
}

/** The props a first parameter and its type declare. */
function fromParam(source: SourceCode, [from, to]: Span, hint: Span | null, out: Props, types: TypeReader): boolean {
  const { code } = source;
  const isPattern = code[from] === '{';
  const patternEnd = isPattern ? unitEnd(code, from) : from + (/^[\w$]*/.exec(code.slice(from, to))?.[0].length ?? 0);
  const colon = /^\s*\??\s*:/.exec(code.slice(patternEnd, to));
  const type: Span | null = colon ? beforeEquals(code, [patternEnd + colon[0].length, to]) : hint;
  const whole = type ? types.take(type, out) : isPattern;
  return (!isPattern || takeDestructured(source, from, out, type !== null)) && whole;
}

const declaration = (out: Props, whole: boolean, budget: ReadBudget): Declaration => ({
  props: out.list(),
  unread: !whole || out.more || budget.ranOut,
});

function reactProps(source: SourceCode, component: FoundComponent, budget: ReadBudget): Declaration {
  const from = source.startOfLine(component.line);
  const found = signatureAt(source.code, from);
  if (!found) return { props: [], unread: true };
  const out = new Props();
  const types = new TypeReader(source, budget);
  let whole = found.sure && !isOverloaded(source, component.name, budget);
  if (found.param) whole = fromParam(source, found.param, found.hint, out, types) && whole;
  else if (found.hint) whole = types.take(found.hint, out) && whole;
  whole = calledVariants(source, [from, source.startOfLine(component.end + 1)], out, budget) && whole;
  return declaration(out, whole, budget);
}

/** Whether a function is written more than once: with overloads, the first says what one form of it takes. */
function isOverloaded({ code }: SourceCode, name: string, budget: ReadBudget): boolean {
  if (!budget.spend(code.length)) return true;
  let written = 0;
  for (const m of code.matchAll(/(?<![\w$.])function\s+([\w$]+)/g)) if (m[1] === name) written++;
  return written > 1;
}

const SLOT_TAG = /<slot(?=[\s/>])/g;
const SLOT_SAYS = 500;

/** The `<slot>`s of a template, the unnamed one being what goes between the tags: false where a name is worked out. */
export function takeSlots(source: SourceCode, out: Props, budget: ReadBudget): boolean {
  const { code } = source;
  let whole = !source.hides(SLOT_TAG);
  for (const m of code.matchAll(SLOT_TAG)) {
    const at = m.index + m[0].length;
    if (!budget.spend(SLOT_SAYS * 4)) return false;
    const { parts } = readJsxTag(code.slice(at, at + SLOT_SAYS), 0);
    const named = parts.find((p) => !p.spread && /^(?:name|:name|v-bind:name)$/.test(p.name));
    if (!named || named.spread) out.add({ name: 'children', kind: 'slot' });
    else if (named.name === 'name' && named.value !== null && /["']/.test(code[at + named.value])) {
      const name = source.string(at + named.value);
      out.add({ name: name === 'default' ? 'children' : name, kind: 'slot' });
    } else whole = false;
  }
  return whole;
}

/** `export let name: Type = default`, from just after its name: false for one whose type can't be read. */
function exportLet(source: SourceCode, name: string, [at, to]: Span, types: TypeReader, out: Props): boolean {
  const { code } = source;
  const typed = code[at] === ':';
  const given = afterEquals(code, [typed ? at + 1 : at, to]);
  const fallback = given ? fallbackOf(source, given) : undefined;
  const own = untyped(name, fallback, !!given && /["'`]/.test(code[given[0]]));
  if (!typed) {
    out.add(own);
    // `export let a, b` has another.
    return code[at] !== ',' && splitTop(code, [at, to], ',').length < 2;
  }
  const { said, sure } = types.kindOf(name, beforeEquals(code, [at + 1, to]));
  out.add({ name, ...(fallback !== undefined && { fallback }), ...said });
  return sure;
}

/** Svelte's `export let` and `$props()`. */
function svelteProps(source: SourceCode, budget: ReadBudget): Declaration {
  const { code } = source;
  const out = new Props();
  const types = new TypeReader(source, budget);
  // What it exports by a list, and what it passes on unseen.
  let whole = !/(?<![\w$.])export\s*\{|\$\$(?:rest)?[pP]rops(?![\w$])/.test(code);
  for (const m of code.matchAll(/(?<![\w$.])export\s+let\s+([A-Za-z_$][\w$]*)?\s*/g)) {
    const at = m.index + m[0].length;
    const [, to] = statementSpan(code, at);
    if (!budget.spend(to - at)) break;
    whole = m[1] !== undefined && exportLet(source, m[1], [at, to], types, out) && whole;
  }
  whole = runes(source, types, out) && whole;
  whole = takeSlots(source, out, budget) && whole;
  return declaration(out, whole, budget);
}

function runes(source: SourceCode, types: TypeReader, out: Props): boolean {
  const { code } = source;
  const all = code.match(/\$props(?![\w$])/g)?.length ?? 0;
  if (!all) return true;
  const call = /=\s*\$props\s*\(\s*\)/.exec(code);
  if (!call) return false;
  const head = /(?<![\w$.])(?:let|const)\s+(?=\{)/g;
  let at = -1;
  for (const m of code.slice(0, call.index).matchAll(head)) at = m.index + m[0].length;
  const after = at < 0 ? -1 : unitEnd(code, at);
  if (after < 0 || after > call.index) return false;
  const between = trimmed(code, [after, call.index]);
  const typed = code[between[0]] === ':' && between[1] > between[0];
  if (!typed && between[1] > between[0]) return false;
  const whole = !typed || types.take(trimmed(code, [between[0] + 1, between[1]]), out);
  return takeDestructured(source, at, out, typed) && whole && all === 1;
}

const PROPS_NAME = /(?<![\w$.])Props(?![\w$])/;

/** Astro's `interface Props` and `Astro.props`. */
function astroProps(source: SourceCode, budget: ReadBudget): Declaration {
  const { code } = source;
  const out = new Props();
  const named = PROPS_NAME.exec(code);
  let whole = !named || new TypeReader(source, budget).take([named.index, named.index + 5], out);
  /** The places `Astro.props` is taken apart, of all it is read at. */
  let taken = 0;
  for (const m of code.matchAll(/(?<![\w$.])const\s+(?=\{)/g)) {
    const at = m.index + m[0].length;
    const end = unitEnd(code, at);
    if (!budget.spend(end - at)) break;
    if (!/^\s*=\s*Astro\.props\s*(?:[;\n]|$)/.test(code.slice(end, end + 40))) continue;
    taken++;
    whole = takeDestructured(source, at, out, named !== null) && whole;
  }
  if (!named && taken < (code.match(/(?<![\w$.])Astro\.props(?![\w$])/g)?.length ?? 0)) whole = false;
  whole = takeSlots(source, out, budget) && whole;
  return declaration(out, whole, budget);
}

/** The props of a component of a file, within a budget that has begun on the file. */
export function propsIn(file: string, source: SourceCode, component: FoundComponent, budget: ReadBudget): Declaration {
  if (file.endsWith('.vue')) {
    const out = new Props();
    return declaration(out, vueProps(source, out, budget), budget);
  }
  if (file.endsWith('.svelte')) return svelteProps(source, budget);
  if (file.endsWith('.astro')) return astroProps(source, budget);
  if (/\.component\.ts$/.test(file)) return { props: [], unread: true };
  return reactProps(source, component, budget);
}

/** What `propsIn` says of a file's text; nothing read when there is no time for the file. */
export function propsOf(
  file: string,
  text: string,
  component: FoundComponent,
  budget: ReadBudget = new ReadBudget(),
): Declaration {
  if (!budget.file(text.length)) return { props: [], unread: true };
  return propsIn(file, new SourceCode(text), component, budget);
}
