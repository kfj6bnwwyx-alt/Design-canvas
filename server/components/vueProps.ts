// A Vue component's `defineProps` in each of its forms, with `withDefaults`, and its `<slot>`s. Read as text.

import { unitEnd } from '../detect/jsLiteral.ts';
import { pastAngles, type Span, splitTop, trimmed } from './codeSpans.ts';
import type { Declared, Props } from './props.ts';
import { fallbackOf, takeDestructured, takeSlots } from './propsOf.ts';
import type { ReadBudget } from './readBudget.ts';
import type { SourceCode } from './sourceCode.ts';
import { TypeReader } from './typeProps.ts';

const CHECKS = /^(String|Number|Boolean|Array|Object|Date|Function|Symbol|BigInt|null)$/;

/** `String`, `Boolean`, `[String, Number]`: what Vue checks a value is. False with anything else, `PropType` included. */
function kindOfChecks(text: string): { said: Omit<Declared, 'name'>; sure: boolean } {
  const names = text
    .replace(/[[\]\s]/g, '')
    .split(',')
    .filter(Boolean);
  const sure = names.length > 0 && names.every((n) => CHECKS.test(n));
  if (sure && names.every((n) => n === 'Boolean')) return { said: { kind: 'state' }, sure };
  if (sure && names.every((n) => n === 'String' || n === 'Number')) return { said: { kind: 'content' }, sure };
  // A function is what it calls back; any other may be, or have in it, something to show.
  return { said: { kind: 'other', ...(names.join() !== 'Function' && { mayHold: true }) }, sure };
}

interface Entries {
  found: { key: string; value: Span }[];
  /** Nothing else is in it: a spread, a method. */
  whole: boolean;
}

/** The `key: value` entries of the object that opens at `at`. */
function entries(source: SourceCode, at: number): Entries {
  const { code } = source;
  const end = unitEnd(code, at);
  const out: Entries = { found: [], whole: code[end - 1] === '}' };
  for (const span of splitTop(code, [at + 1, end - 1], ',')) {
    const [from, to] = trimmed(code, span);
    const m = /^(?:(["'])[^"']*\1|([A-Za-z_$][\w$]*))\s*:/.exec(code.slice(from, to));
    if (m) out.found.push({ key: m[2] ?? source.string(from), value: trimmed(code, [from + m[0].length, to]) });
    else out.whole = false;
  }
  return out;
}

/** `name: String` or `name: { type: Boolean, default: false }`. */
function declaredAs(source: SourceCode, name: string, [from, to]: Span, out: Props): boolean {
  const { code } = source;
  if (code[from] !== '{') {
    const { said, sure } = kindOfChecks(code.slice(from, to));
    out.add({ name, ...said });
    return sure;
  }
  const { found } = entries(source, from);
  const of = new Map(found.map((e) => [e.key, e.value]));
  const type = of.get('type');
  const given = of.get('default');
  const fallback = given && fallbackOf(source, given);
  const { said, sure } = kindOfChecks(type ? code.slice(...type) : '');
  out.add({ name, ...said, ...(fallback !== undefined && { fallback }) });
  return sure;
}

/** `defineProps(['a'])` or `defineProps({ … })`, from the argument: whether all of it was read. */
function fromValue(source: SourceCode, at: number, out: Props, budget: ReadBudget): boolean {
  const { code } = source;
  if (code[at] !== '{' && code[at] !== '[') return false;
  const end = unitEnd(code, at);
  if (!budget.spend((end - at) * 3)) return false;
  if (code[at] === '{') {
    const { found, whole } = entries(source, at);
    return found.map(({ key, value }) => declaredAs(source, key, value, out)).every(Boolean) && whole;
  }
  const names = splitTop(code, [at + 1, end - 1], ',').map((span) => trimmed(code, span)[0]);
  const written = names.filter((from) => /["'`]/.test(code[from]));
  for (const from of written) out.add({ name: source.string(from), kind: 'other', mayHold: true });
  return written.length === names.length;
}

/** The second argument of `withDefaults`, and a destructured `const { a = 1 } = defineProps()`. */
function defaults(source: SourceCode, call: number, out: Props): boolean {
  const { code } = source;
  const wrapped = /withDefaults\s*\(\s*$/.exec(code.slice(Math.max(0, call - 40), call));
  if (wrapped) {
    const open = code.lastIndexOf('(', call);
    const second = splitTop(code, [open + 1, unitEnd(code, open) - 1], ',')[1];
    const [at] = second ? trimmed(code, second) : [-1];
    for (const { key, value } of at >= 0 && code[at] === '{' ? entries(source, at).found : []) {
      const fallback = fallbackOf(source, value);
      if (fallback !== undefined) out.set(key, { fallback });
    }
  }
  const before = Math.max(0, call - 500);
  const taken = /(?<![\w$.])(?:const|let)\s+(\{[^{}]*\})\s*=\s*(?:withDefaults\s*\(\s*)?$/.exec(
    code.slice(before, call),
  );
  return !taken || takeDestructured(source, before + taken.index + taken[0].indexOf('{'), out, true);
}

/** `defineProps<Type>()` or `defineProps(value)`, from just after its name. */
function fromCall(source: SourceCode, at: number, out: Props, budget: ReadBudget): boolean {
  const { code } = source;
  if (code[at] !== '<')
    return code[at] === '(' && fromValue(source, trimmed(code, [at + 1, code.length])[0], out, budget);
  const past = pastAngles(code, at, code.length);
  const isRead = past > 0 && new TypeReader(source, budget).take(trimmed(code, [at + 1, past - 1]), out);
  return isRead && /^\s*\(\s*\)/.test(code.slice(past, past + 40));
}

/** The options of a component with a script of its own. */
function fromOptions(source: SourceCode, out: Props, budget: ReadBudget): boolean {
  const { code } = source;
  const all = [...code.matchAll(/(?<![\w$.])props\s*:\s*/g)];
  const read = all.length > 0 && fromValue(source, all[0].index + all[0][0].length, out, budget);
  if (all.length) return read && all.length === 1;
  // With none declared it takes none, where its script is one that would say so.
  if (!/<script(?=[\s>])/.test(code)) return true;
  return (
    /<script[^>]{0,500}\ssetup(?=[\s>])/.test(code) || /export\s+default\s+(?:defineComponent\s*\(\s*)?\{/.test(code)
  );
}

/** What may give it props that aren't written with the rest, or passes on what it is given unseen. */
const ELSEWHERE =
  /(?<![\w$.])(?:defineModel|useAttrs)(?![\w$])|(?<![\w$.])(?:mixins|extends)\s*:|<script[^>]{0,500}\ssrc\s*=/;

/** The props and slots of a Vue component: whether they are all it has. */
export function vueProps(source: SourceCode, out: Props, budget: ReadBudget): boolean {
  const { code } = source;
  const call = /(?<![\w$.])defineProps(?![\w$])\s*/.exec(code);
  // A template's bindings are strings to the code, so what they pass on is looked for in the file.
  let whole = !ELSEWHERE.test(code) && !/\$attrs(?![\w$])/.test(source.written(0, code.length));
  if (call) {
    whole = fromCall(source, call.index + call[0].length, out, budget) && whole;
    whole = defaults(source, call.index, out) && whole;
  } else whole = fromOptions(source, out, budget) && whole;
  return takeSlots(source, out, budget) && whole;
}
