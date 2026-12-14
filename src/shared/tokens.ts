// Design tokens as the canvas means them: a CSS custom property declared on the page's root, read from the live page.
// Changing a token's own value is not phase 6's use of tokens as values on an element (SPEC.md section 3, "Tokens").

/** A custom property's name: the `--`, then plain word characters, so it is safe in a rule and in a file. */
export const TOKEN_NAME = /^--[\w-]{1,100}$/;
/** The longest value a token carries, as a change's value is. */
export const MAX_TOKEN_VALUE = 500;
/** The most tokens one page reports. */
export const MAX_TOKENS = 500;
/** The most files one token is said to be declared in. */
export const MAX_DECLARED_IN = 10;

/** What a value may not hold: what ends the declaration, opens a rule or a comment, marks it important or fetches. */
const UNSAFE_VALUE = /[{};<>\\]|\/\*|!|\b(?:url|src|image|image-set|cross-fade|element|paint)\s*\(|expression/i;

const CLOSER: Record<string, string> = { '(': ')', '[': ']' };

/** Where a scan of a value stands: the closers still owed, innermost last, and the quote it is inside, if any. */
interface Scan {
  owed: string[];
  quote: string | null;
}

/** One character on: false once a closer comes that nothing is waiting for. */
function scanStep(scan: Scan, ch: string): boolean {
  if (scan.quote) {
    if (ch === scan.quote) scan.quote = null;
  } else if (ch === '"' || ch === "'") {
    scan.quote = ch;
  } else if (CLOSER[ch]) {
    scan.owed.push(CLOSER[ch]);
  } else if (ch === ')' || ch === ']') {
    return scan.owed.pop() === ch;
  }
  return true;
}

/** Whether every bracket and quote in `text` is closed by its own kind, in order: what a browser needs to read it as one value. */
export function isBalanced(text: string): boolean {
  const scan: Scan = { owed: [], quote: null };
  for (const ch of text) if (!scanStep(scan, ch)) return false;
  return scan.quote === null && scan.owed.length === 0;
}

/** Why a value can't be a token's, as a sentence for the person typing it; null when it can. */
export function tokenValueProblem(v: unknown): string | null {
  if (typeof v !== 'string' || v.trim().length === 0) return 'Type a value.';
  if (v.length > MAX_TOKEN_VALUE) return `That’s longer than ${MAX_TOKEN_VALUE} characters.`;
  if (UNSAFE_VALUE.test(v)) return 'A token can’t hold ; { } < > ! \\ /* or url().';
  if (!isBalanced(v)) return 'A bracket or quote isn’t closed.';
  return null;
}

/** A value fit to put in a rule the canvas writes: text that stays one declaration, closes what it opens and fetches nothing. */
export const isTokenValue = (v: unknown): v is string => tokenValueProblem(v) === null;

/** A token as one page shows it now: its name, what the page computes it to, and the text of its declaration when known. */
export interface LiveToken {
  name: string;
  value: string;
  /** The declaration's own text, from the last rule on the root outside any theme: `var(--blue-500)` where `value` is `#3b82f6`. */
  declared?: string;
}

/**
 * Whether a rule's selector names the root: `:root`, `html`, or either in a list (`:root, :host`,
 * `:root, [data-theme=light]`). A theme's own rule (`.dark`, `:root.dark`, `[data-theme=dark]`) doesn't.
 */
export function isRootSelector(selector: string): boolean {
  return selector.split(',').some((part) => {
    const s = part.trim().toLowerCase();
    return s === ':root' || s === 'html';
  });
}

/** A path in the project as the canvas names one: relative, with no `..` part, no backslash, no NUL, and not too long. */
export function isProjectPath(v: unknown): v is string {
  if (typeof v !== 'string' || v.length === 0 || v.length > 300) return false;
  if (v.startsWith('/') || v.includes('\\') || v.includes('\0') || /^[a-z]:/i.test(v)) return false;
  return !v.split('/').includes('..');
}

/** Where the canvas puts a token's edit in the list: one per token, whatever the page. */
export const tokenElementId = (name: string): string => `token:${name}`;

export const isTokenName = (v: unknown): v is string => typeof v === 'string' && TOKEN_NAME.test(v);
