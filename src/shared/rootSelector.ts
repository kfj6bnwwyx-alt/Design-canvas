// Whether a selector could name the page's root by itself (SPEC.md, "Tokens"): `.dark`, `html[data-theme="dark"]`,
// `:root.dark`, `html:has(#dark:checked)`. A theme is a rule like that, so a token it declares is set again for the whole
// page once the root takes its class or attribute. A selector with a combinator (`.dark .card`), another element's type
// (`body.dark`), a pseudo-element or a state the root is only in for a moment (`:hover`) can't be one. Read as text,
// never built into anything.

/** Pseudo-classes a theme's selector may use on the root: what it is, and what its own attributes or contents say. */
const THEME_PSEUDO = new Set(['root', 'is', 'where', 'not', 'has', 'lang', 'dir']);

/** Where a reading of a selector stands: how deep in brackets and parentheses, and the quote it is in, if any. */
interface Depth {
  depth: number;
  quote: string | null;
}

/** Moves the reading on by one character; whether that character stands outside every bracket and quote. */
function step(at: Depth, ch: string): boolean {
  if (at.quote) {
    if (ch === at.quote) at.quote = null;
    return false;
  }
  if (ch === '"' || ch === "'") at.quote = ch;
  else if (ch === '(' || ch === '[') at.depth++;
  else if (ch === ')' || ch === ']') at.depth--;
  else return at.depth === 0;
  return false;
}

/**
 * The selector's top-level parts (split at its own commas, not those inside `:is(a, b)`), each with what is inside
 * brackets, parentheses and quotes taken out, so a combinator in them isn't one of its own. Null when it doesn't close.
 */
function outerParts(selector: string): string[] | null {
  const at: Depth = { depth: 0, quote: null };
  const parts = [''];
  for (const ch of selector) {
    const outside = step(at, ch);
    if (at.depth < 0) return null;
    if (outside && ch === ',') parts.push('');
    else if (outside) parts[parts.length - 1] += ch;
  }
  return at.depth === 0 && !at.quote ? parts : null;
}

/** Whether one selector of a list is a compound the root could match: no combinator, no other type, no passing state. */
function compoundNamesRoot(outer: string): boolean {
  if (/[\s>+~]/.test(outer) || outer.includes('::')) return false;
  const type = /^[a-z][\w-]*/i.exec(outer)?.[0];
  if (type && type.toLowerCase() !== 'html') return false;
  return Array.from(outer.matchAll(/:([\w-]+)/g)).every((m) => THEME_PSEUDO.has(m[1].toLowerCase()));
}

/** Whether a rule's selector could name the root alone: one selector of its list that is a compound fit for it. */
export function couldNameRoot(selector: string): boolean {
  // A part that is only brackets (`[data-theme=dark]`) reads as empty outside them, which is no reason to refuse it.
  const outer = selector.trim() ? outerParts(selector) : null;
  return !!outer && outer.some((part) => compoundNamesRoot(part.trim()));
}

/** One compound of the body's own type (`body`, `body.night`, `body[data-x]`), after root compounds only (`html.dark body`). */
function compoundNamesBody(outer: string): boolean {
  const compounds = outer.trim().split(/[\s>]+/);
  const subject = compounds.pop() ?? '';
  if (/[+~]/.test(outer) || subject.includes('::') || !/^body(?![\w-])/i.test(subject)) return false;
  if (!Array.from(subject.matchAll(/:([\w-]+)/g)).every((m) => THEME_PSEUDO.has(m[1].toLowerCase()))) return false;
  return compounds.every(compoundNamesRoot);
}

/** Whether a rule's selector names the page's body by its own type, so what it declares is the body's. Read as text. */
export function couldNameBody(selector: string): boolean {
  const outer = selector.trim() ? outerParts(selector) : null;
  return !!outer && outer.some(compoundNamesBody);
}
