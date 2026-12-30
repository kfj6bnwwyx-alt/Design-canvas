// Where a component's first argument is written, and what type it is given where that is said beside it
// (`const A: FC<P>`, `forwardRef<El, P>(…)`). Read from the code and never run.

import { unitEnd } from '../detect/jsLiteral.ts';
import { type Span, splitTop, trimmed } from './codeSpans.ts';

export interface Signature {
  /** The first parameter, or null when there is none. */
  param: Span | null;
  /** The type the declaration gives the props, when the parameter itself has none. */
  hint: Span | null;
}

/** Just past a `<…>` that starts at `at`, or `at`. */
function pastGenerics(code: string, at: number): number {
  if (code[at] !== '<') return at;
  let depth = 0;
  for (let i = at; i < code.length && i < at + 2000; i++) {
    if (code[i] === '<') depth++;
    else if (code[i] === '>' && code[i - 1] !== '=' && --depth === 0) return i + 1;
  }
  return at;
}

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

/** What a constant or a default export is set to, through the wrappers around the function. */
function valueAt(code: string, from: number, hint: Span | null): Signature {
  let at = skip(code, from, SPACE);
  let type = hint;
  for (let n = 0; n < 4; n++) {
    WRAPPER.lastIndex = at;
    const m = WRAPPER.exec(code);
    if (!m) break;
    const open = pastGenerics(code, WRAPPER.lastIndex);
    if (m[1] === 'forwardRef' && open > WRAPPER.lastIndex) {
      type ??= splitTop(code, [WRAPPER.lastIndex + 1, open - 1], ',')[1] ?? null;
    }
    at = skip(code, skip(code, open, SPACE) + 1, SPACE);
  }
  return paramsAt(code, skip(code, skip(code, at, FUNCTION), /async\s+/y), type);
}

function paramsAt(code: string, from: number, hint: Span | null): Signature {
  const at = skip(code, pastGenerics(code, from), SPACE);
  if (code[at] === '(') return { param: firstOf(code, at), hint };
  const bare = /^[A-Za-z_$][\w$]*(?=\s*=>)/.exec(code.slice(at, at + 120));
  return { param: bare ? [at, at + bare[0].length] : null, hint };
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

/** `: Type = value`, after a constant's name. */
function setTo(code: string, at: number): Signature | null {
  const head = code.slice(at, at + 500);
  const equals = /=(?!>)/.exec(head);
  if (!equals) return null;
  const annotated = head.startsWith(':') ? trimmed(code, [at + 1, at + equals.index]) : null;
  const generic = annotated && /(?:FC|FunctionComponent|VFC|ComponentType)\s*</.exec(code.slice(...annotated));
  const hint: Span | null =
    annotated && generic ? [annotated[0] + generic.index + generic[0].length, annotated[1] - 1] : null;
  return valueAt(code, at + equals.index + 1, hint);
}
