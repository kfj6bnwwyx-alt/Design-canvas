// Which design token each of an element's values comes from (SPEC.md, "Tokens on an element"). A value counts as a
// token's when a declaration that reaches the element is, whole, one `var(--name)`, and the browser agrees: that
// `var(--name)` tried on the element computes to what the property computes to now. The page's cascade is never
// reimplemented, so a rule that loses, or a value the page sets another way, can't be mistaken for the source.

import { STYLE_PROPS, type StyleProp } from '../shared/protocol.ts';
import { tokenUse } from '../shared/tokens.ts';
import { matchingStyles, sheetsFor } from './matchingStyles.ts';
import { valueHolds } from './probe.ts';
import { sourcesOf } from './tokenSources.ts';

/** The most rules one element's walk looks at, as a read of the tokens' own is bounded. */
export const MAX_RULES = 20_000;
/** The most candidates one prop has confirmed, latest declared first. */
const MAX_TRIES = 8;

/** What the page says: whether a value holds on the element, whether a token is defined for it, and how far to look. */
export interface Env {
  /** Whether `value` tried on `prop` of the element computes to what it computes to now (probe.ts). */
  holds: (el: Element, prop: StyleProp, value: string) => boolean;
  /** Whether the custom property has a value on the element: a `var()` of one that doesn't is its fallback's, not its. */
  defined: (el: Element, name: string) => boolean;
  maxRules: number;
}

const pageEnv: Env = {
  holds: valueHolds,
  defined: (el, name) => getComputedStyle(el).getPropertyValue(name).trim() !== '',
  maxRules: MAX_RULES,
};

/** A declaration whose whole value is one token: for which prop, the token's name, and the value as written. */
interface Candidate {
  prop: StyleProp;
  name: string;
  value: string;
  /** Written inline with `!important`, as a preview is: nothing outranks it, and no animation can move what it holds. */
  sure?: boolean;
}

/** The declarations in a block whose whole value is one token, for each prop they can set. */
function candidatesIn(style: CSSStyleDeclaration): Candidate[] {
  const found: Candidate[] = [];
  for (const prop of STYLE_PROPS) {
    for (const source of sourcesOf(prop)) {
      const use = tokenUse(style.getPropertyValue(source), true);
      if (use) found.push({ prop, name: use.name, value: use.value });
    }
  }
  return found;
}

/** What the page's rules give the element: every candidate, in the order the page declares them. */
function ruleCandidates(el: Element, maxRules: number): Candidate[] {
  return matchingStyles(el, maxRules).flatMap(candidatesIn);
}

let sheetIds = new WeakMap<CSSStyleSheet, number>();
let nextSheet = 0;

function sheetKey(sheet: CSSStyleSheet): string {
  const id = sheetIds.get(sheet) ?? ++nextSheet;
  sheetIds.set(sheet, id);
  try {
    return `${id}:${sheet.cssRules.length}`;
  } catch {
    return `${id}:?`;
  }
}

const attributesOf = (el: Element): string =>
  Array.from(el.attributes)
    .filter((a) => a.name !== 'style')
    .map((a) => `${a.name}=${a.value}`)
    .join(' ');

/** What decides which rules the element matches that this walk can see: the sheets, the window, and the classes up the tree. */
function stamp(el: Element): string {
  const classes: string[] = [];
  for (let node: Element | null = el; node && classes.length < 40; node = node.parentElement) {
    classes.push(node.getAttribute('class') ?? '');
  }
  const view = el.ownerDocument.defaultView;
  return [
    sheetsFor(el).map(sheetKey).join(','),
    view?.innerWidth ?? '',
    attributesOf(el),
    attributesOf(el.ownerDocument.documentElement),
    classes.join('|'),
  ].join('\n');
}

/** How long a walk is kept: a rule changed in place (no new sheet, no rule added) is seen once it has passed. */
export const KEEP_MS = 1000;

interface Remembered {
  at: number;
  stamp: string;
  maxRules: number;
  candidates: Candidate[];
}

let remembered = new WeakMap<Element, Remembered>();

/** Forget every walk (tests, and a page whose styles are known to have changed). */
export function clearUsedTokenCache(): void {
  remembered = new WeakMap();
  sheetIds = new WeakMap();
}

/**
 * The rules' candidates for this element, walked once and kept while nothing the walk depends on has changed: a
 * re-measure of the selection (every step of a preview) reads the rules once, not each time.
 */
function candidatesFor(el: Element, maxRules: number): Candidate[] {
  const now = stamp(el);
  const at = performance.now();
  const known = remembered.get(el);
  if (known && known.stamp === now && known.maxRules === maxRules && at - known.at < KEEP_MS) return known.candidates;
  const candidates = ruleCandidates(el, maxRules);
  remembered.set(el, { at, stamp: now, maxRules, candidates });
  return candidates;
}

/** The element's own inline declarations, which win over any rule: a token, or `'plain'` for any other value. */
function inlineFor(el: Element, prop: StyleProp): Candidate | 'plain' | null {
  const style = (el as HTMLElement).style;
  if (!style) return null;
  for (const source of sourcesOf(prop)) {
    const value = style.getPropertyValue(source);
    if (!value) continue;
    const use = tokenUse(value, true);
    if (!use) return 'plain';
    return { prop, name: use.name, value: use.value, sure: style.getPropertyPriority(source) === 'important' };
  }
  return null;
}

/** The first candidate, latest declared first, that the page confirms is what the prop is now. */
function confirmed(el: Element, prop: StyleProp, from: Candidate[], env: Env): string | undefined {
  const tries = from.filter((c) => c.prop === prop).slice(-MAX_TRIES);
  for (let i = tries.length - 1; i >= 0; i--) {
    const { name, value, sure } = tries[i];
    // The probe can't tell anything about an `!important` declaration (it holds against any value tried), and
    // doesn't need to: an inline one is the value the prop has.
    if (env.defined(el, name) && (sure || env.holds(el, prop, value))) return name;
  }
  return undefined;
}

function tokenOf(el: Element, prop: StyleProp, rules: Candidate[], env: Env): string | undefined {
  const inline = inlineFor(el, prop);
  // A value written inline that is no token's hides every rule's.
  if (inline === 'plain') return undefined;
  return confirmed(el, prop, inline ? [inline] : rules, env);
}

/**
 * For each style prop whose value comes from one custom property, that property's name. Bounded to `env.maxRules`
 * rules and kept for an element while its sheets, its window and the classes up its tree stay as they were.
 */
export function usedTokens(el: Element, env: Env = pageEnv): Partial<Record<StyleProp, string>> {
  const rules = candidatesFor(el, env.maxRules);
  const used: Partial<Record<StyleProp, string>> = {};
  for (const prop of STYLE_PROPS) {
    const name = tokenOf(el, prop, rules, env);
    if (name) used[prop] = name;
  }
  return used;
}
