// The declarations of the page's own style rules that an element matches, in the order the page declares them. Reading
// only: nothing in the page changes. Used to say which token a value comes from (usedTokens.ts).

import { isOwnSheet } from './embedShield.ts';
import {
  importLayerName,
  type LayerAt,
  LayerOrder,
  layerBlockName,
  layerStatementNames,
  UNLAYERED,
} from './layerOrder.ts';
import { hostSelector, nestedSelector } from './nestedSelector.ts';
import { matchedWeight, type Weight } from './specificity.ts';

/** A matching rule's declarations, the weight of the selector that matched, and its layer. */
export interface Matched {
  style: CSSStyleDeclaration;
  weight: Weight;
  /** The cascade layer it is in, as cascade.ts weighs it: empty when unlayered. */
  layer: readonly number[];
  /** A shadow root's `:host` rule, styling the host from inside. */
  host?: boolean;
  /** The rule's selector as written (a nested rule's made whole), for naming the class that set a value; none for a `:host` rule. */
  selector?: string;
  /** Inside a `@container` or `@scope` rule, which the walk doesn't evaluate: it may or may not reach the element. */
  unsure?: boolean;
}

/** What a walk has left to look at and what it has found. */
interface Walk {
  el: Element;
  view: Window | null;
  /** Rules still to look at: a huge sheet is read as far as this and no further. */
  left: number;
  found: Matched[];
  /** The order of the layers met so far, in this tree's scope. */
  layers: LayerOrder;
  /** How many `@container` or `@scope` rules the walk is inside. */
  unsure: number;
  /** A sheet couldn't be read, so what it says of the element isn't known. */
  unread: boolean;
}

/** A `:host` rule loses to every rule from the page around the host, whatever the selectors weigh. */
const HOST_WEIGHT: Weight = [-1, 0, 0];

/** The sheets whose rules can match this element, in cascade order: its document's, or its open shadow root's. */
export function sheetsFor(el: Element): CSSStyleSheet[] {
  const root = el.getRootNode();
  return sheetsIn(root instanceof ShadowRoot ? root : el.ownerDocument);
}

function sheetsIn(scope: Document | ShadowRoot): CSSStyleSheet[] {
  return [...Array.from(scope.styleSheets ?? []), ...(scope.adoptedStyleSheets ?? [])].filter(
    (s) => !isOwnSheet(s) && !s.disabled,
  );
}

/** The sheets of the open shadow root an element hosts, whose `:host` rules reach the element itself. */
export const hostSheets = (el: Element): CSSStyleSheet[] => (el.shadowRoot ? sheetsIn(el.shadowRoot) : []);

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

const note = (w: Walk, matched: Matched): void => {
  w.found.push(w.unsure > 0 ? { ...matched, unsure: true } : matched);
};

/** Whether the walk can't say a grouping rule applies: a container query, a scope or a starting style. */
const unevaluated = (rule: CSSRule): boolean =>
  'containerName' in rule || /^\s*@(scope|starting-style)\b/.test(rule.cssText ?? '');

/** Walk inside a grouping rule, marking what is found there when the rule isn't one the walk evaluates. */
function within(rule: CSSRule, w: Walk, walk: () => void): void {
  const step = unevaluated(rule) ? 1 : 0;
  w.unsure += step;
  walk();
  w.unsure -= step;
}

/** The rules nested in a style rule whose full selector is `parent`: a nested rule, or the bare declarations of a nested `@media`. */
function walkNested(rules: CSSRuleList | undefined, parent: string, w: Walk, layer: LayerAt): void {
  for (let i = 0; rules && i < rules.length && w.left > 0; i++) {
    const rule = rules[i] as CSSRule;
    w.left--;
    if ('selectorText' in rule) {
      const { selectorText, style, cssRules } = rule as CSSStyleRule;
      const selector = nestedSelector(parent, String(selectorText));
      if (matches(w.el, selector))
        note(w, { style, weight: matchedWeight(w.el, selector), selector, layer: layer.order });
      walkNested(cssRules, selector, w, layer);
    } else if ('style' in rule) {
      // Declarations written straight in a nested group are the parent's own.
      if (matches(w.el, parent)) {
        const { style } = rule as CSSStyleRule;
        note(w, { style, weight: matchedWeight(w.el, parent), selector: parent, layer: layer.order });
      }
    } else if ('cssRules' in rule && opensUp(rule as Grouping, w.view)) {
      within(rule, w, () => walkNested((rule as Grouping).cssRules, parent, w, inLayer(rule, w, layer)));
    }
  }
}

/** The layer a grouping rule's rules are in: a layer block's own, inside the one the walk is in; any other's, that one. */
function inLayer(rule: CSSRule, w: Walk, layer: LayerAt): LayerAt {
  const name = layerBlockName(rule as never);
  return name === null ? layer : w.layers.enter(layer, name);
}

/** What a style rule gives the element: its own declarations when its selector reaches it (or, in a shadow root, its `:host`), and its nested rules'. */
function noteStyleRule(rule: CSSStyleRule, w: Walk, host: boolean, layer: LayerAt): void {
  const { selectorText, style, cssRules } = rule;
  if (host) {
    const selector = hostSelector(String(selectorText));
    if (selector && matches(w.el, selector)) note(w, { style, weight: HOST_WEIGHT, layer: layer.order, host });
    return;
  }
  const selector = String(selectorText);
  if (matches(w.el, selector)) note(w, { style, weight: matchedWeight(w.el, selector), selector, layer: layer.order });
  if (cssRules?.length) walkNested(cssRules, selector, w, layer);
}

/** An `@import`'s sheet, in the layer it names inside the one the walk is in. */
function walkImport(rule: CSSImportRule, w: Walk, host: boolean, layer: LayerAt): void {
  const name = importLayerName(rule as never);
  walkSheet(rule.styleSheet as CSSStyleSheet, w, host, name === null ? layer : w.layers.enter(layer, name));
}

function walkRule(rule: CSSRule, w: Walk, host: boolean, layer: LayerAt): void {
  if ('selectorText' in rule) {
    noteStyleRule(rule as CSSStyleRule, w, host, layer);
    return;
  }
  if ('styleSheet' in rule && rule.styleSheet) {
    walkImport(rule as CSSImportRule, w, host, layer);
    return;
  }
  const statement = layerStatementNames(rule as never);
  // `@layer a, b;` gives its layers their places, and holds no rules.
  if (statement) for (const name of statement) w.layers.enter(layer, name);
  else if ('cssRules' in rule && opensUp(rule as Grouping, w.view))
    within(rule, w, () => walkRules((rule as Grouping).cssRules, w, host, inLayer(rule, w, layer)));
}

function walkRules(rules: CSSRuleList, w: Walk, host: boolean, layer: LayerAt): void {
  for (let i = 0; i < rules.length && w.left > 0; i++) {
    w.left--;
    walkRule(rules[i] as CSSRule, w, host, layer);
  }
}

function walkSheet(sheet: CSSStyleSheet, w: Walk, host = false, layer: LayerAt = UNLAYERED): void {
  if (sheet.disabled || !matchesMedia(w.view, sheet.media?.mediaText ?? '')) return;
  try {
    walkRules(sheet.cssRules, w, host, layer);
  } catch {
    // Not readable (another origin's without CORS, or still loading): passed over.
    w.unread = true;
  }
}

/**
 * The style declarations (with their selectors' weights and layers) of the rules in the page's readable stylesheets that `el` matches, in the order declared,
 * looking at no more than `maxRules` rules. A rule in a layer, an `@supports` that holds, a container query, or a
 * `@media` that matches now counts, and so does a rule nested in another (its selector is the browser's own reading of `&`). An
 * element that hosts an open shadow root also gets the `:host` rules of that root that name the host alone.
 */
export function matchingStyles(el: Element, maxRules: number): Matched[] {
  return matchingReport(el, maxRules).found;
}

/**
 * `matchingStyles`, and whether that is all of it: not when the rule budget ran out or a sheet couldn't be read.
 */
export function matchingReport(el: Element, maxRules: number): { found: Matched[]; complete: boolean } {
  const walk: Walk = {
    el,
    view: el.ownerDocument.defaultView,
    left: maxRules,
    found: [],
    layers: new LayerOrder(),
    unsure: 0,
    unread: false,
  };
  for (const sheet of sheetsFor(el)) {
    if (walk.left <= 0) break;
    walkSheet(sheet, walk);
  }
  // A shadow host is styled from inside by its own `:host` rules, which lose to the page around it for normal
  // declarations (cascade.ts); their layers are the shadow root's own.
  walk.layers = new LayerOrder();
  for (const sheet of hostSheets(el)) {
    if (walk.left <= 0) break;
    walkSheet(sheet, walk, true);
  }
  return { found: walk.found, complete: walk.left > 0 && !walk.unread };
}
