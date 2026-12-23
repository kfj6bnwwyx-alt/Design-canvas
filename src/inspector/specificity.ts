// Selector specificity, enough to tell which of two rules that both reach an element wins (usedTokens.ts). A selector
// is read as text; the page's own cascade is still the browser's, this only breaks a tie between values that agree.

/** Ids, then classes (with attributes and pseudo-classes), then types (with pseudo-elements). */
export type Weight = [number, number, number];

const NONE: Weight = [0, 0, 0];
/** Pseudo-classes whose weight is that of their most specific argument. */
const OF_ARGUMENT = new Set(['is', 'not', 'has', 'matches', '-webkit-any', '-moz-any']);
/** Pseudo-elements still written with one colon. */
const LEGACY_ELEMENTS = new Set(['before', 'after', 'first-line', 'first-letter']);
const IDENT = /(?:[\w-]|\\.|[\u0080-\uffff])+/y;

export const compareWeight = (a: Weight, b: Weight): number => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

const most = (weights: Weight[]): Weight => weights.reduce((top, w) => (compareWeight(w, top) > 0 ? w : top), NONE);
const plus = (a: Weight, b: Weight): Weight => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** The index after the name starting at `from`. */
function skipIdent(text: string, from: number): number {
  IDENT.lastIndex = from;
  return IDENT.exec(text) ? IDENT.lastIndex : from;
}

/** The index after the quoted text that starts at `open`. */
function skipQuote(text: string, open: number): number {
  for (let i = open + 1; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text[i] === text[open]) return i + 1;
  }
  return text.length;
}

/** The index just past the bracket closing the one at `open`, quotes and nested brackets passed over. */
export function closeOf(text: string, open: number): number {
  const opener = text[open];
  const closer = opener === '(' ? ')' : ']';
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' || ch === "'") {
      i = skipQuote(text, i) - 1;
    } else if (ch === opener) {
      depth++;
    } else if (ch === closer && --depth === 0) {
      return i + 1;
    }
  }
  return text.length;
}

/** The parts of a selector list, split on the commas that are not inside a bracket or a quote. */
export function splitList(text: string): string[] {
  const parts: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === ',') {
      parts.push(text.slice(start, i));
      start = i + 1;
    } else if (text[i] === '(' || text[i] === '[') {
      i = closeOf(text, i) - 1;
    } else if (text[i] === '"' || text[i] === "'") {
      i = skipQuote(text, i) - 1;
    }
  }
  parts.push(text.slice(start));
  return parts.map((p) => p.trim()).filter(Boolean);
}

function pseudo(text: string, at: number): [Weight, number] {
  const element = text[at + 1] === ':';
  const start = at + (element ? 2 : 1);
  const end = skipIdent(text, start);
  const name = text.slice(start, end).toLowerCase();
  const args = text[end] === '(';
  const after = args ? closeOf(text, end) : end;
  if (element || LEGACY_ELEMENTS.has(name)) return [[0, 0, 1], after];
  if (name === 'where') return [NONE, after];
  if (args && OF_ARGUMENT.has(name)) return [most(splitList(text.slice(end + 1, after - 1)).map(specificity)), after];
  return [[0, 1, 0], after];
}

function step(text: string, at: number): [Weight, number] {
  const ch = text[at];
  if (ch === '#') return [[1, 0, 0], skipIdent(text, at + 1)];
  if (ch === '.') return [[0, 1, 0], skipIdent(text, at + 1)];
  if (ch === '[') return [[0, 1, 0], closeOf(text, at)];
  if (ch === ':') return pseudo(text, at);
  const end = skipIdent(text, at);
  return end > at ? [[0, 0, 1], end] : [NONE, at + 1];
}

/** The specificity of one complex selector. */
export function specificity(selector: string): Weight {
  let weight = NONE;
  for (let at = 0; at < selector.length; ) {
    const [added, next] = step(selector, at);
    weight = plus(weight, added);
    at = next;
  }
  return weight;
}

/** The weight of a rule's selector list for this element: its most specific part that the element matches. */
export function matchedWeight(el: Element, selectorList: string): Weight {
  const parts = splitList(selectorList);
  const matching = parts.filter((part) => {
    try {
      return el.matches(part);
    } catch {
      return false;
    }
  });
  return most((matching.length ? matching : parts).map(specificity));
}
