// The props of one component, read from its file as text and never run (SPEC.md "The Components view"): a destructured
// first argument, its type or interface in the same file, defaults, `cva` variants, and what Vue, Svelte and Astro
// write instead. What can't be read is said to be unread, with no guess.

import type { FoundComponent } from '../../src/shared/components.ts';
import { unitEnd } from '../detect/jsLiteral.ts';
import { readJsxTag } from '../detect/jsxTag.ts';
import { afterEquals, type Span, splitTop, trimmed } from './codeSpans.ts';
import { cvaNames, cvaVariants } from './cvaProps.ts';
import { signatureAt } from './signature.ts';
import { SourceCode } from './sourceCode.ts';
import { type Declared, Props, TypeReader } from './typeProps.ts';
import { vueProps } from './vueProps.ts';

export type { Declared };

export interface Declaration {
  props: Declared[];
  /** There may be others. */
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
  const kind =
    name === 'children'
      ? 'slot'
      : fallback === undefined
        ? 'other'
        : !quoted && /^(true|false)$/.test(fallback)
          ? 'state'
          : 'content';
  return { name, kind, ...(fallback !== undefined && { fallback }) };
}

/** `key`, `key = default`, `key: local = default`, `'a-b': local` or `...rest`. */
function destructured(source: SourceCode, span: Span, out: Props): void {
  const { code } = source;
  const [from, to] = trimmed(code, span);
  const text = code.slice(from, to);
  if (text.startsWith('...')) {
    // Where the type is read it says all there is; with none, whatever comes is passed on unseen.
    if (!out.list().length) out.unread = true;
    return;
  }
  const m = /^(?:(["'])[^"']*\1|([A-Za-z_$][\w$]*))/.exec(text);
  if (!m) return;
  const name = m[2] ?? source.string(from);
  const at = afterEquals(code, [from + m[0].length, to]);
  const fallback = at ? fallbackOf(source, at) : undefined;
  if (!out.has(name)) out.add(untyped(name, fallback, !!at && /["'`]/.test(code[at[0]])));
  else if (fallback !== undefined) out.set(name, { fallback });
}

/** The entries of `{ … }` at `from`, each taken as a prop. */
export function takeDestructured(source: SourceCode, from: number, out: Props): void {
  const close = unitEnd(source.code, from) - 1;
  for (const span of splitTop(source.code, [from + 1, close], ',')) destructured(source, span, out);
}

/** Variants of a `cva` the component calls, for names it takes that nothing typed. */
function calledVariants(source: SourceCode, body: string, out: Props): void {
  for (const name of cvaNames(source)) {
    if (!new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}(?![\\w$])`).test(body)) continue;
    const variants = new Props();
    cvaVariants(source, name, variants, (key) => out.has(key));
    for (const { name: key, ...said } of variants.list()) {
      if (out.list().find((p) => p.name === key)?.kind === 'other') out.set(key, said);
    }
  }
}

/** The props a first parameter and its type declare. */
function fromParam(source: SourceCode, [from, to]: Span, hint: Span | null, out: Props): void {
  const { code } = source;
  const isPattern = code[from] === '{';
  const patternEnd = isPattern ? unitEnd(code, from) : from + (/^[\w$]*/.exec(code.slice(from, to))?.[0].length ?? 0);
  const colon = /^\s*\??\s*:/.exec(code.slice(patternEnd, to));
  const type: Span | null = colon ? [patternEnd + colon[0].length, to] : hint;
  if (type) new TypeReader(source, out).take(trimmed(code, type));
  else if (!isPattern) out.unread = true;
  if (isPattern) takeDestructured(source, from, out);
}

function reactProps(source: SourceCode, component: FoundComponent): Declaration {
  const out = new Props();
  const from = source.startOfLine(component.line);
  const found = signatureAt(source.code, from);
  if (!found) return { props: [], unread: true };
  if (found.param) fromParam(source, found.param, found.hint, out);
  calledVariants(source, source.code.slice(from, source.startOfLine(component.end + 1)), out);
  return { props: out.list(), unread: out.unread };
}

/** The `<slot>`s of a template: the unnamed one is what goes between the tags. */
export function takeSlots(source: SourceCode, out: Props): void {
  const { code } = source;
  for (const m of code.matchAll(/<slot(?=[\s/>])/g)) {
    const { parts } = readJsxTag(code.slice(m.index + 5, m.index + 505), 0);
    const named = parts.find((p) => !p.spread && p.name === 'name');
    const at = named && !named.spread && named.value !== null ? m.index + 5 + named.value : null;
    out.add({ name: at === null ? 'children' : source.string(at), kind: 'slot' });
  }
}

/** `export let name: Type = default`, from just after its name. */
function exportLet(source: SourceCode, name: string, at: number, types: TypeReader): Declared {
  const { code } = source;
  const stops = [code.indexOf(';', at), code.indexOf('\n', at)].filter((i) => i >= 0);
  const to = Math.min(code.length, ...stops);
  const typedFrom = code[at] === ':' ? at + 1 : null;
  const given = afterEquals(code, [typedFrom ?? at, to]);
  const fallback = given ? fallbackOf(source, given) : undefined;
  const own = untyped(name, fallback, !!given && /["'`]/.test(code[given[0]]));
  if (typedFrom === null) return own;
  const [type] = splitTop(code, [typedFrom, to], '=');
  return type ? { ...own, ...types.kindOf(name, trimmed(code, type)) } : own;
}

/** Svelte's `export let` and `$props()`. */
function svelteProps(source: SourceCode): Declaration {
  const out = new Props();
  const types = new TypeReader(source, out);
  for (const m of source.code.matchAll(/(?<![\w$.])export\s+let\s+([A-Za-z_$][\w$]*)\s*/g)) {
    out.add(exportLet(source, m[1], m.index + m[0].length, types));
  }
  runes(source, out);
  takeSlots(source, out);
  return { props: out.list(), unread: out.unread };
}

function runes(source: SourceCode, out: Props): void {
  const { code } = source;
  const call = /=\s*\$props\s*\(/.exec(code);
  if (!call) return;
  const head = /(?<![\w$.])(?:let|const)\s+(?=\{)/g;
  let at = -1;
  for (const m of code.slice(0, call.index).matchAll(head)) at = m.index + m[0].length;
  if (at < 0) {
    out.unread = true;
    return;
  }
  const after = unitEnd(code, at);
  const colon = /^\s*:/.exec(code.slice(after, call.index));
  if (colon) new TypeReader(source, out).take(trimmed(code, [after + colon[0].length, call.index]));
  takeDestructured(source, at, out);
}

/** Astro's `interface Props` and `Astro.props`. */
function astroProps(source: SourceCode): Declaration {
  const { code } = source;
  const out = new Props();
  const types = new TypeReader(source, out);
  if (/(?<![\w$.])(?:interface|type)\s+Props(?![\w$])/.test(code)) {
    const at = code.search(/(?<![\w$.])(?:interface|type)\s+Props(?![\w$])/);
    types.take([at + code.slice(at).indexOf('Props'), at + code.slice(at).indexOf('Props') + 5]);
  }
  const taken = /(?<![\w$.])const\s+(?=\{)/g;
  for (const m of code.matchAll(taken)) {
    const at = m.index + m[0].length;
    if (/^\s*=\s*Astro\.props/.test(code.slice(unitEnd(code, at), unitEnd(code, at) + 40))) {
      takeDestructured(source, at, out);
    }
  }
  takeSlots(source, out);
  return { props: out.list(), unread: out.unread };
}

export function propsOf(file: string, text: string, component: FoundComponent): Declaration {
  const source = new SourceCode(text);
  if (file.endsWith('.vue')) return vueProps(source);
  if (file.endsWith('.svelte')) return svelteProps(source);
  if (file.endsWith('.astro')) return astroProps(source);
  if (/\.component\.ts$/.test(file)) return { props: [], unread: true };
  return reactProps(source, component);
}
