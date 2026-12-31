// Design tokens as the canvas means them: a CSS custom property declared on the page's root, read from the live page.
// Changing a token's own value is not phase 6's use of tokens as values on an element (SPEC.md section 3, "Tokens").

import { isObject } from './guards.ts';
import type { TripletFn } from './tripletColors.ts';

/** A custom property's name: the `--`, then plain word characters, so it is safe in a rule and in a file. */
export const TOKEN_NAME = /^--[\w-]{1,100}$/;
/** The longest value a token carries, as a change's value is. */
export const MAX_TOKEN_VALUE = 500;
/** The most tokens one page reports. */
export const MAX_TOKENS = 500;
/** The most hosts of unreadable stylesheets one page reports, and the longest a host is carried. */
export const MAX_UNREADABLE = 5;
export const MAX_HOST = 100;
/** The most files one token is said to be declared in. */
export const MAX_DECLARED_IN = 10;
/** The most themes (selectors other than the root's) one token is read as declared under. */
export const MAX_THEMES = 8;
/** The longest selector a theme is named by. */
const MAX_SELECTOR = 120;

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

/** What a selector may not hold to stay one in a file and a message: what ends or opens a rule or a comment. */
const UNSAFE_SELECTOR = /[{};<>\\]|\/\*/;

/** Whether the text holds a control character: below a space, or DEL. */
const hasControl = (v: string): boolean =>
  Array.from(v).some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127);

/** A theme's selector as an edit names it (`.dark`, `[data-theme="dark"]`): text that stays one selector. It is only ever asked of `matches()`. */
export const isThemeSelector = (v: unknown): v is string =>
  typeof v === 'string' &&
  v.trim().length > 0 &&
  v.length <= MAX_SELECTOR &&
  !UNSAFE_SELECTOR.test(v) &&
  !hasControl(v);

/** The most media-query conditions one token is said to be declared again under. */
export const MAX_MEDIA = 4;
/** The longest condition a media query is named by. */
const MAX_CONDITION = 120;

/**
 * A media query's condition as an edit carries it (`(min-width: 768px)`, `print`, an outer one `→` an inner): text for
 * Claude to read, so what ends or opens a rule or a comment is not in it.
 */
export const isMediaCondition = (v: unknown): v is string =>
  typeof v === 'string' &&
  v.trim().length > 0 &&
  v.length <= MAX_CONDITION &&
  !UNSAFE_SELECTOR.test(v) &&
  !hasControl(v);

/** The conditions of a list of them: at most `MAX_MEDIA`, each one safe. */
export const isMediaList = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length > 0 && v.length <= MAX_MEDIA && v.every(isMediaCondition);

/** What a token is declared as under one of its media queries: text the panel shows, and nothing else uses. */
export interface MediaValue {
  media: string;
  declared: string;
}

/** What a page may say of a token's values in its media queries: at most one for each condition it may name. */
export const isMediaValues = (v: unknown): v is MediaValue[] =>
  Array.isArray(v) &&
  v.length <= MAX_MEDIA &&
  v.every((m) => isObject(m) && isMediaCondition(m.media) && isTokenValue(m.declared));

/** A declaration of a token under a selector the root can match, as the page declares it. */
export interface ThemeDeclaration {
  /** The rule's selector as the browser writes it (`.dark`, `[data-theme="dark"]`). */
  selector: string;
  /** The text of the declaration under it. */
  declared: string;
  /** Whether the page's root or body matches the selector now, so the rule reaches the page. */
  applies: boolean;
  /** The rule is the body's (`body`, `body.night`): what the page's content uses, over anything on the root. */
  body?: boolean;
}

/** A token as one page shows it now: its name, what the page computes it to, and the text of its declaration when known. */
export interface LiveToken {
  name: string;
  value: string;
  /** The declaration's own text, from the last rule on the root outside any theme: `var(--blue-500)` where `value` is `#3b82f6`. */
  declared?: string;
  /** What a colour the value names comes to (`rgb(102, 51, 153)` for `rebeccapurple`), when the browser says it is one. */
  color?: string;
  /** For a bare triplet (`222 47% 11%`): the colour function the page's stylesheets wrap it in, which makes it a colour. */
  triplet?: TripletFn;
  /**
   * Where a rule other than the root's declares it too and the root or body matches it now (a `.dark` theme, a `body`
   * rule), or the canvas asked for the selector (an edit of it): the root's themes in the order the rules come, then the
   * body's from the weakest to the strongest, so the last that applies is in force.
   */
  themes?: ThemeDeclaration[];
  /**
   * The conditions of the media queries that declare the token on the root again, so it has another value at some
   * widths (or in print): told, never edited. A token declared only inside a query is not read at all.
   */
  media?: string[];
  /** What it is declared as under those of them where that can be said: shown in its row, never edited. */
  mediaValues?: MediaValue[];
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

/** One place the project's stylesheets declare a token. */
export interface TokenDeclaration {
  file: string;
  value: string;
  /** Set where this isn't the root's own declaration: the theme, media query or rule it is in. */
  where?: string;
}

/** The server's answer read as untrusted data: null where it isn't a list of declarations. */
export function parseDeclared(v: unknown): TokenDeclaration[] | null {
  if (!isObject(v) || !Array.isArray(v.declared)) return null;
  return v.declared.flatMap((d: unknown) =>
    isObject(d) && isProjectPath(d.file) && typeof d.value === 'string'
      ? [
          {
            file: d.file,
            value: d.value,
            ...(typeof d.where === 'string' && d.where && { where: d.where.slice(0, 120) }),
          },
        ]
      : [],
  );
}

/** A path in the project as the canvas names one: relative, with no `..` part, no backslash, no NUL, and not too long. */
export function isProjectPath(v: unknown): v is string {
  if (typeof v !== 'string' || v.length === 0 || v.length > 300) return false;
  if (v.startsWith('/') || v.includes('\\') || v.includes('\0') || /^[a-z]:/i.test(v)) return false;
  return !v.split('/').includes('..');
}

/** Where the canvas puts a token's edit in the list: one for each declaration of it, the base one or a theme's (`selector`). */
export const tokenElementId = (name: string, selector?: string): string =>
  selector ? `token:${name}@${selector}` : `token:${name}`;

export const isTokenName = (v: unknown): v is string => typeof v === 'string' && TOKEN_NAME.test(v);

/** Tailwind's own working variables, which no one designs with. */
const WORKING = /^--tw-/;

/** A token a value uses: its name, and the value as written (`var(--surface)`). */
export interface TokenUse {
  name: string;
  value: string;
}

/** Where the `(` of a leading `var(` closes: the index of its `)`, or -1 when it never does. */
function closeOf(text: string): number {
  let depth = 0;
  for (let i = 3; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return i;
  }
  return -1;
}

/**
 * The token a CSS value is when the whole of it is one `var(--name)`, or with `fallback` allowed, `var(--name, fallback)`.
 * A `calc()` of one, two values or anything after the `)` is no token's. Tailwind's `--tw-*` and a name that couldn't
 * be written into a rule are not tokens.
 */
export function tokenUse(value: string, fallback = false): TokenUse | null {
  const text = value.trim();
  if (!text.startsWith('var(') || closeOf(text) !== text.length - 1) return null;
  const inner = text.slice(4, -1);
  const comma = inner.indexOf(',');
  const name = (comma < 0 ? inner : inner.slice(0, comma)).trim();
  const rest = comma < 0 ? null : inner.slice(comma + 1).trim();
  if (!TOKEN_NAME.test(name) || WORKING.test(name)) return null;
  if (rest !== null && (!fallback || rest === '' || !isBalanced(rest))) return null;
  return { name, value: rest === null ? `var(${name})` : `var(${name}, ${rest})` };
}

/** The token a person typed into a field: `--card-pad` or `var(--card-pad)`, no fallback; else null. */
export function typedToken(text: string): string | null {
  const t = text.trim();
  return TOKEN_NAME.test(t) && !WORKING.test(t) ? t : (tokenUse(t)?.name ?? null);
}

/** The theme namespaces a Tailwind 4 class is written from instead of the variable (`--color-brand` is `bg-brand`). */
export const THEMED: ReadonlySet<string> = new Set(['color', 'radius', 'text', 'spacing', 'leading', 'shadow']);

/**
 * Whether a change's `to` is how the token it names is written: `var(--x)` (with no framework, or Bootstrap), the
 * arbitrary forms Tailwind takes for a variable (`bg-(--x)`, `bg-[var(--x)]`, `[display:var(--x)]`, an underscore
 * escaped), or, for a theme token, the class the theme names it by (`--color-brand` as `bg-brand`).
 */
export function tokenAgrees(to: string, token: string): boolean {
  const written = to.replaceAll('\\', '');
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`).test(written)) return true;
  const [namespace, ...rest] = token.slice(2).split('-');
  const name = rest.join('-');
  if (!THEMED.has(namespace) || !name) return false;
  return written.split(/\s+/).some((c) => (c.split(':').pop() ?? '').replace(/^[!-]/, '').endsWith(`-${name}`));
}
