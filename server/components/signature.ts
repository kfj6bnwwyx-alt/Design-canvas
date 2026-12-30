// Where a component's first argument is written, and what type it is given where that is said beside it
// (`const A: FC<P>`, `forwardRef<El, P>(…)`). Read from the code and never run.

import { unitEnd } from '../detect/jsLiteral.ts';
import { pastAngles, type Span, splitTop, trimmed } from './codeSpans.ts';

export interface Signature {
  /** The first parameter, or null when there is none. */
  param: Span | null;
  /** The type the declaration gives the props, when the parameter itself has none. */
  hint: Span | null;
  /** That is all there is to know: a function is written here, and no type stands on it that can't be read. */
  sure: boolean;
}

/** Just past a `<…>` that starts at `at`, or `at`. */
const pastGenerics = (code: string, at: number): number =>
  code[at] === '<' ? Math.max(at, pastAngles(code, at, Math.min(code.length, at + 2000))) : at;

const skip = (code: string, at: number, pattern: RegExp): number => {
  pattern.lastIndex = at;
  return pattern.exec(code) ? pattern.lastIndex : at;
};

const SPACE = /\s*/y;
const WRAPPER = /(?:React\.)?(forwardRef|memo|observer)\s*/y;
const FUNCTION = /(?:async\s+)?function\s*\*?\s*(?:[A-Za-z_$][\w$]*)?\s*/y;

/** The first parameter of the list that opens at `at`. */
function firstOf(code: string, at: number): Span | null {
  const first = splitTop(code, [at + 1, unitEnd(code, at) - 1], ',')[0];
  return first ? trimmed(code, first) : null;
}

/** What the generics of a wrapper say the props are: `forwardRef`'s second, and the others' first. */
function hintIn(code: string, wrapper: string, [from, to]: Span): Span | null {
  if (to <= from) return null;
  const given = splitTop(code, [from + 1, to - 1], ',')[wrapper === 'forwardRef' ? 1 : 0];
  return given ? trimmed(code, given) : null;
}

/** What a constant or a default export is set to, through the wrappers around the function. */
function valueAt(code: string, from: number, hint: Span | null): Signature {
  let at = skip(code, from, SPACE);
  let type = hint;
  for (let n = 0; n < 4; n++) {
    WRAPPER.lastIndex = at;
    const m = WRAPPER.exec(code);
    if (!m) break;
    const open = pastGenerics(code, WRAPPER.lastIndex);
    type ??= hintIn(code, m[1], [WRAPPER.lastIndex, open]);
    at = skip(code, skip(code, open, SPACE) + 1, SPACE);
  }
  return paramsAt(code, skip(code, skip(code, at, FUNCTION), /async\s+/y), type);
}

/** The parameters at `from`. Where something else is (`memo(Inner)`), what it takes isn't written here. */
function paramsAt(code: string, from: number, hint: Span | null): Signature {
  const at = skip(code, pastGenerics(code, from), SPACE);
  if (code[at] === '(') return { param: firstOf(code, at), hint, sure: true };
  const bare = /^[A-Za-z_$][\w$]*(?=\s*=>)/.exec(code.slice(at, at + 120));
  return { param: bare ? [at, at + bare[0].length] : null, hint, sure: bare !== null || hint !== null };
}

const DECLARED_FUNCTION = /(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s*\*?\s*(?:[A-Za-z_$][\w$]*)?\s*/y;
const CONSTANT = /(?:export\s+)?(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*/y;
const DEFAULT = /export\s+default\s+/y;

/** The signature of the declaration that starts at `at`; null for one that isn't a function (a class). */
export function signatureAt(code: string, at: number): Signature | null {
  const from = skip(code, at, SPACE);
  const declared = skip(code, from, DECLARED_FUNCTION);
  if (declared !== from) return paramsAt(code, declared, null);
  const constant = skip(code, from, CONSTANT);
  if (constant !== from) return setTo(code, constant);
  const byDefault = skip(code, from, DEFAULT);
  return byDefault !== from ? valueAt(code, byDefault, null) : null;
}

const GIVES_PROPS = /^(?:React\.)?(?:FC|VFC|FunctionComponent|VoidFunctionComponent|ComponentType)\s*/;

/** The props a constant's own type gives, null for one that gives none, and whether it is a type known here. */
function annotated(code: string, [from, to]: Span): Pick<Signature, 'hint' | 'sure'> {
  const known = GIVES_PROPS.exec(code.slice(from, to));
  const at = from + (known?.[0].length ?? 0);
  if (known && at === to) return { hint: null, sure: true };
  if (!known || code[at] !== '<' || pastAngles(code, at, to) !== to) return { hint: null, sure: false };
  return { hint: [at + 1, to - 1], sure: true };
}

/** `: Type = value`, after a constant's name. */
function setTo(code: string, at: number): Signature | null {
  const equals = /=(?!>)/.exec(code.slice(at, at + 500));
  if (!equals) return null;
  const own =
    code[at] === ':' ? annotated(code, trimmed(code, [at + 1, at + equals.index])) : { hint: null, sure: true };
  const value = valueAt(code, at + equals.index + 1, own.hint);
  return { ...value, sure: value.sure && own.sure };
}
