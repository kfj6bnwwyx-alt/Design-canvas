// Which design token each of an element's values comes from (SPEC.md, "Tokens on an element"). A value counts as a
// token's when a declaration that reaches the element is, whole, one `var(--name)`, and the browser agrees: that
// `var(--name)` tried on the element computes to what the property computes to now.
//
// What this can get wrong: the browser's agreement is about the value, not the declaration, so when several tokens
// compute to the same value (`--card: var(--surface)`) more than one holds. Those are told apart as the cascade does
// (cascade.ts): `!important`, then `@layer` order, then the weight of the selector that matched, then the order
// declared. And a winning literal that happens to equal a token's value (`#feffee` beside `--surface: #feffee`) still names that token if any rule
// that reaches the element uses it. Claude reads the source, which is what settles it (docs/gaps.md).

import { CORNERS, type Corner } from '../shared/corners.ts';
import { type NameProp, PAINT_PROPS, STYLE_PROPS } from '../shared/protocol.ts';
import { tokenUse } from '../shared/tokens.ts';
import { compareStanding, type Standing } from './cascade.ts';
import { fontParts } from './fontShorthand.ts';
import { HeldValues } from './heldValues.ts';
import { hostSheets, type Matched, matchingStyles, sheetsFor, slotSheets } from './matchingStyles.ts';
import { valueHolds } from './probe.ts';
import { parentOf } from './snapshot.ts';
import type { Weight } from './specificity.ts';
import { partsFor, sourcesOf, type TokenProp } from './tokenSources.ts';

/** The props a token may be named for: the panel's, a shape's paint, and a radius's corners. */
const TOKEN_PROPS: readonly TokenProp[] = [...STYLE_PROPS, ...PAINT_PROPS, ...CORNERS];

/** The most rules one element's walk looks at, as a read of the tokens' own is bounded. */
export const MAX_RULES = 20_000;
/** The most candidates one prop has confirmed, strongest first. */
const MAX_TRIES = 8;

/** What the page says: whether a value holds on the element, whether a token is defined for it, and how far to look. */
export interface Env {
  /** Whether `value` tried on `prop` of the element computes to what it computes to now (probe.ts). */
  holds: (el: Element, prop: TokenProp, value: string) => boolean;
  /** Whether the custom property has a value on the element: a `var()` of one that doesn't is its fallback's, not its. */
  defined: (el: Element, name: string) => boolean;
  /** Whether the token's value on the element is one `prop` takes (a `16px` is no colour, `8px 16px` no padding). */
  fits: (el: Element, prop: TokenProp, name: string) => boolean;
  /** Whether the token's value on the element is one `font` takes (a `16px` is no font). */
  fitsFont?: (el: Element, name: string) => boolean;
  maxRules: number;
}

/** What an answer of the probe depends on besides the value: the prop and the token as the element computes them, and its inline style for the prop. */
function stateOf(el: Element, prop: TokenProp, value: string): string {
  const cs = getComputedStyle(el);
  const name = tokenUse(value, true)?.name;
  const inline = (el as HTMLElement).style;
  const set = sourcesOf(prop).map((s) => `${inline?.getPropertyValue(s)}${inline?.getPropertyPriority(s)}`);
  return [cs.getPropertyValue(prop), name ? cs.getPropertyValue(name) : '', ...set].join('\n');
}

const held = new HeldValues(valueHolds, stateOf);

const pageEnv: Env = {
  holds: (el, prop, value) => held.holds(el, prop, value),
  defined: (el, name) => getComputedStyle(el).getPropertyValue(name).trim() !== '',
  fits: (el, prop, name) => CSS.supports(prop, getComputedStyle(el).getPropertyValue(name).trim()),
  fitsFont: (el, name) => CSS.supports('font', getComputedStyle(el).getPropertyValue(name).trim()),
  maxRules: MAX_RULES,
};

/** A declaration, or the part of a shorthand's value that lands in the prop, that is one token: for which prop, the token's name, and the value as written. */
interface Candidate extends Standing {
  prop: TokenProp;
  name: string;
  value: string;
  /** Written inline, as the prop's own declaration, with `!important`, as a preview is: nothing outranks it. */
  sure?: boolean;
}

const INLINE: Weight = [Number.MAX_SAFE_INTEGER, 0, 0];

/** The declarations in a block whose whole value is one token, for each prop they can set. */
function candidatesIn({ style, weight, layer, host }: Matched, order: number): Candidate[] {
  const found: Candidate[] = [];
  for (const prop of TOKEN_PROPS) {
    for (const source of sourcesOf(prop)) {
      const important = style.getPropertyPriority(source) === 'important';
      for (const part of partsFor(prop, source, style.getPropertyValue(source))) {
        const use = tokenUse(part, true);
        if (use) found.push({ prop, name: use.name, value: use.value, weight, layer, host, important, order });
      }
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

/** A sheet as it is now: which one it is, and how many rules it has. */
export function sheetKey(sheet: CSSStyleSheet): string {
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

const STATES = [':hover', ':active', ':focus-within'];

/** The elements of a tree now in each pointer or focus state, which decide whether a state's rules reach them. */
const statesIn = (root: Document | ShadowRoot): Set<Element>[] =>
  STATES.map((state) => new Set(root.querySelectorAll?.(state) ?? []));

/** The classes and pointer states of the element and what is around it, through the hosts of its shadow roots. */
function upTheTree(el: Element): string[] {
  const trees = new Map<Node, Set<Element>[]>();
  const found: string[] = [];
  for (let node: Element | null = el; node && found.length < 40; node = parentOf(node)) {
    const root = node.getRootNode() as Document | ShadowRoot;
    const states = trees.get(root) ?? statesIn(root);
    trees.set(root, states);
    found.push(`${node.getAttribute('class') ?? ''} ${states.map((s) => (s.has(node as Element) ? 1 : 0)).join('')}`);
  }
  return found;
}

/** What decides which rules the element matches that this walk can see: the sheets, the window, and the classes and pointer states up the tree. */
function stamp(el: Element): string {
  const view = el.ownerDocument.defaultView;
  return [
    sheetsFor(el).map(sheetKey).join(','),
    hostSheets(el).map(sheetKey).join(','),
    slotSheets(el).map(sheetKey).join(','),
    view?.innerWidth ?? '',
    attributesOf(el),
    attributesOf(el.ownerDocument.documentElement),
    upTheTree(el).join('|'),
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
function inlineFor(el: Element, prop: TokenProp): Candidate | 'plain' | null {
  const style = (el as HTMLElement).style;
  if (!style) return null;
  for (const source of sourcesOf(prop)) {
    const value = style.getPropertyValue(source);
    if (!value) continue;
    const parts = partsFor(prop, source, value);
    const use = tokenUse(parts[0] ?? '', true);
    if (!use) return 'plain';
    // A corner's part of an inline radius is its own too: no animation can confirm one.
    const own = source === prop || (source === 'border-radius' && CORNERS.includes(prop as Corner));
    const sure = own && parts.length === 1 && style.getPropertyPriority(source) === 'important';
    const important = style.getPropertyPriority(source) === 'important';
    return { prop, name: use.name, value: use.value, weight: INLINE, layer: [], important, order: 0, sure };
  }
  return null;
}

/** Strongest first, as the cascade would take them (cascade.ts). */
const outranks = (a: Standing, b: Standing): number => compareStanding(b, a);

/** The first candidate, strongest first, that the page confirms is what the prop is now. */
function confirmed(el: Element, prop: TokenProp, from: Candidate[], env: Env): string | undefined {
  const tries = from
    .filter((c) => c.prop === prop)
    .sort(outranks)
    .slice(0, MAX_TRIES);
  for (const { name, value, sure } of tries) {
    if (!env.defined(el, name)) continue;
    // The probe can't tell anything about an `!important` declaration (it holds against any value tried), and
    // doesn't need to: an inline one is the prop's value, if it is a value the prop takes.
    if (sure ? env.fits(el, prop, name) : env.holds(el, prop, value)) return name;
  }
  return undefined;
}

function tokenOf(el: Element, prop: TokenProp, rules: Candidate[], env: Env): string | undefined {
  const inline = inlineFor(el, prop);
  // A value written inline that is no token's hides every rule's.
  if (inline === 'plain') return undefined;
  return confirmed(el, prop, inline ? [inline] : rules, env);
}

/**
 * For each style prop whose value comes from one custom property, that property's name. Bounded to `env.maxRules`
 * rules and kept for an element while its sheets, its window and the classes up its tree stay as they were.
 */
export function usedTokens(el: Element, env: Env = pageEnv): Partial<Record<NameProp, string>> {
  const rules = candidatesFor(el, env.maxRules);
  const used: Partial<Record<NameProp, string>> = {};
  for (const prop of [...STYLE_PROPS, ...PAINT_PROPS]) {
    const name = tokenOf(el, prop, rules, env);
    if (name) used[prop] = name;
  }
  return used;
}

/** The token each corner's radius comes from, where no one token is the whole radius (`usedTokens` names that). */
export function cornerTokensOf(el: Element, env: Env = pageEnv): Partial<Record<Corner, string>> {
  const rules = candidatesFor(el, env.maxRules);
  const used: Partial<Record<Corner, string>> = {};
  if (tokenOf(el, 'border-radius', rules, env)) return used;
  for (const corner of CORNERS) {
    const name = tokenOf(el, corner, rules, env);
    if (name) used[corner] = name;
  }
  return used;
}

/** The token that is the element's whole `font` (`font: var(--font-body)`), which no one longhand can be written from. */
export function fontTokenOf(el: Element, env: Env = pageEnv): string | undefined {
  const own = (el as HTMLElement).style?.getPropertyValue('font');
  const wholeToken = (value: string) => {
    const parts = fontParts(value);
    const use = parts.whole ? tokenUse(parts.whole, true) : null;
    const ok = use && env.defined(el, use.name) && (env.fitsFont?.(el, use.name) ?? true);
    return ok ? use.name : undefined;
  };
  // An inline `font` beats every rule's, a token or not.
  if (own) return wholeToken(own);
  const blocks = matchingStyles(el, env.maxRules)
    .filter((m) => m.style.getPropertyValue('font'))
    .map((m, order) => ({ ...m, order, important: m.style.getPropertyPriority('font') === 'important' }));
  const first = blocks.sort(outranks)[0];
  return first ? wholeToken(first.style.getPropertyValue('font')) : undefined;
}
