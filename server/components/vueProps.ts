// A Vue component's `defineProps` in each of its forms, with `withDefaults`, and its `<slot>`s. Read as text.

import { unitEnd } from '../detect/jsLiteral.ts';
import { type Span, splitTop, trimmed } from './codeSpans.ts';
import { type Declaration, fallbackOf, takeDestructured, takeSlots } from './propsOf.ts';
import type { SourceCode } from './sourceCode.ts';
import { type Declared, Props, TypeReader } from './typeProps.ts';

/** `String`, `Boolean`, `[String, Number]`: what Vue checks a value is. */
function kindOfChecks(text: string): Declared['kind'] {
  const names = text
    .replace(/[[\]\s]/g, '')
    .split(',')
    .filter(Boolean);
  if (names.length && names.every((n) => n === 'Boolean')) return 'state';
  return names.length && names.every((n) => n === 'String' || n === 'Number') ? 'content' : 'other';
}

/** The `key: value` entries of the object that opens at `at`. */
function entries(source: SourceCode, at: number): { key: string; value: Span }[] {
  const { code } = source;
  return splitTop(code, [at + 1, unitEnd(code, at) - 1], ',').flatMap((span) => {
    const [from, to] = trimmed(code, span);
    const m = /^(?:(["'])[^"']*\1|([A-Za-z_$][\w$-]*))\s*:/.exec(code.slice(from, to));
    if (!m) return [];
    return [{ key: m[2] ?? source.string(from), value: trimmed(code, [from + m[0].length, to]) }];
  });
}

/** `name: String` or `name: { type: Boolean, default: false }`. */
function declaredAs(source: SourceCode, name: string, [from, to]: Span): Declared {
  const { code } = source;
  if (code[from] !== '{') return { name, kind: kindOfChecks(code.slice(from, to)) };
  const of = new Map(entries(source, from).map((e) => [e.key, e.value]));
  const type = of.get('type');
  const given = of.get('default');
  const fallback = given && fallbackOf(source, given);
  return {
    name,
    kind: type ? kindOfChecks(code.slice(...type)) : 'other',
    ...(fallback !== undefined && { fallback }),
  };
}

/** `defineProps(['a'])` or `defineProps({ … })`. */
function fromValue(source: SourceCode, at: number, out: Props): void {
  const { code } = source;
  if (code[at] === '{') {
    for (const { key, value } of entries(source, at)) out.add(declaredAs(source, key, value));
  } else if (code[at] === '[') {
    for (const span of splitTop(code, [at + 1, unitEnd(code, at) - 1], ',')) {
      const [from] = trimmed(code, span);
      if (/["'`]/.test(code[from])) out.add({ name: source.string(from), kind: 'other' });
    }
  } else if (code[at] !== ')') out.unread = true;
}

/** Past `<Type>` after `defineProps`, giving the type to the reader. */
function fromType(source: SourceCode, at: number, out: Props): number {
  const { code } = source;
  let depth = 0;
  for (let i = at; i < code.length; i++) {
    if (code[i] === '<') depth++;
    else if (code[i] === '>' && code[i - 1] !== '=' && --depth === 0) {
      new TypeReader(source, out).take(trimmed(code, [at + 1, i]));
      return i + 1;
    }
  }
  out.unread = true;
  return code.length;
}

/** The second argument of `withDefaults`, and a destructured `const { a = 1 } = defineProps()`. */
function defaults(source: SourceCode, call: number, out: Props): void {
  const { code } = source;
  const wrapped = /withDefaults\s*\(\s*$/.exec(code.slice(Math.max(0, call - 40), call));
  if (wrapped) {
    const open = code.lastIndexOf('(', call);
    const second = splitTop(code, [open + 1, unitEnd(code, open) - 1], ',')[1];
    const [at] = second ? trimmed(code, second) : [-1];
    for (const { key, value } of at >= 0 && code[at] === '{' ? entries(source, at) : []) {
      const fallback = fallbackOf(source, value);
      if (fallback !== undefined) out.set(key, { fallback });
    }
  }
  const taken = /(?<![\w$.])(?:const|let)\s+(\{[^{}]*\})\s*=\s*(?:withDefaults\s*\(\s*)?$/.exec(
    code.slice(Math.max(0, call - 500), call),
  );
  if (taken) takeDestructured(source, Math.max(0, call - 500) + taken.index + taken[0].indexOf('{'), out);
}

export function vueProps(source: SourceCode): Declaration {
  const { code } = source;
  const out = new Props();
  const call = /(?<![\w$.])defineProps(?![\w$])\s*/.exec(code);
  if (call) {
    let at = call.index + call[0].length;
    if (code[at] === '<') at = fromType(source, at, out);
    const open = code.indexOf('(', at);
    const [arg] = trimmed(code, [open + 1, code.length]);
    if (open >= 0) fromValue(source, arg, out);
    defaults(source, call.index, out);
    // The options form (`props: { … }`) of a component with a script of its own.
  } else if (/(?<![\w$.])props\s*:\s*(?=[{[])/.test(code)) {
    const m = /(?<![\w$.])props\s*:\s*(?=[{[])/.exec(code);
    if (m) fromValue(source, m.index + m[0].length, out);
  }
  takeSlots(source, out);
  return { props: out.list(), unread: out.unread };
}
