// The declarations of the page's own style rules that an element matches, in the order the page declares them. Reading
// only: nothing in the page changes. Used to say which token a value comes from (usedTokens.ts).

import { isOwnSheet } from './embedShield.ts';
import { matchedWeight, type Weight } from './specificity.ts';

/** A matching rule's declarations, and the weight of the selector that matched. */
export interface Matched {
  style: CSSStyleDeclaration;
  weight: Weight;
}

/** What a walk has left to look at and what it has found. */
interface Walk {
  el: Element;
  view: Window | null;
  /** Rules still to look at: a huge sheet is read as far as this and no further. */
  left: number;
  found: Matched[];
}

/** The sheets whose rules can match this element, in cascade order: its document's, or its open shadow root's. */
export function sheetsFor(el: Element): CSSStyleSheet[] {
  const root = el.getRootNode();
  const scope = root instanceof ShadowRoot ? root : el.ownerDocument;
  return [...Array.from(scope.styleSheets ?? []), ...(scope.adoptedStyleSheets ?? [])].filter(
    (s) => !isOwnSheet(s) && !s.disabled,
  );
}

const matchesMedia = (view: Window | null, text: string): boolean => {
  if (!text.trim() || !view?.matchMedia) return true;
  try {
    return view.matchMedia(text).matches;
  } catch {
    return false;
  }
};

/** Whether an `@supports` condition holds here; one a browser can't be asked about is taken to. */
function supports(condition: string): boolean {
  try {
    return typeof CSS === 'undefined' || !CSS.supports ? true : CSS.supports(condition);
  } catch {
    return true;
  }
}

function matches(el: Element, selector: string): boolean {
  try {
    return el.matches(selector);
  } catch {
    // A selector this browser can't read, or one a script made odd: it matches nothing.
    return false;
  }
}

type Grouping = CSSRule & { cssRules: CSSRuleList; media?: MediaList; conditionText?: string; containerName?: string };

/** Whether to look inside a rule that holds rules: `@layer` always, `@supports` when it holds, `@media` when it matches now. */
function opensUp(rule: Grouping, view: Window | null): boolean {
  if (rule.media) return matchesMedia(view, rule.media.mediaText);
  // A container query is followed whatever its container: the browser's own reading confirms what comes of it.
  if (rule.conditionText !== undefined && rule.containerName === undefined) return supports(rule.conditionText);
  return true;
}

function walkRules(rules: CSSRuleList, w: Walk): void {
  for (let i = 0; i < rules.length && w.left > 0; i++) {
    const rule = rules[i] as CSSRule;
    w.left--;
    if ('selectorText' in rule) {
      const { selectorText, style } = rule as CSSStyleRule;
      if (matches(w.el, String(selectorText)))
        w.found.push({ style, weight: matchedWeight(w.el, String(selectorText)) });
    } else if ('styleSheet' in rule && rule.styleSheet) {
      walkSheet(rule.styleSheet as CSSStyleSheet, w);
    } else if ('cssRules' in rule && opensUp(rule as Grouping, w.view)) {
      walkRules((rule as Grouping).cssRules, w);
    }
  }
}

function walkSheet(sheet: CSSStyleSheet, w: Walk): void {
  if (sheet.disabled || !matchesMedia(w.view, sheet.media?.mediaText ?? '')) return;
  try {
    walkRules(sheet.cssRules, w);
  } catch {
    // Not readable (another origin's without CORS, or still loading): passed over.
  }
}

/**
 * The style declarations (with their selectors' weights) of the rules in the page's readable stylesheets that `el` matches, in the order declared,
 * looking at no more than `maxRules` rules. A rule in a layer, an `@supports` that holds, a container query, or a
 * `@media` that matches now counts; a nested rule doesn't.
 */
export function matchingStyles(el: Element, maxRules: number): Matched[] {
  const walk: Walk = { el, view: el.ownerDocument.defaultView, left: maxRules, found: [] };
  for (const sheet of sheetsFor(el)) {
    if (walk.left <= 0) break;
    walkSheet(sheet, walk);
  }
  return walk.found;
}
