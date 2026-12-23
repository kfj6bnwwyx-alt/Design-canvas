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
import { nestedSelector } from './nestedSelector.ts';
import { type From, reach } from './ruleReach.ts';
import { composeNested, reachesAcross } from './shadowSelectors.ts';
import type { Weight } from './specificity.ts';

/** A matching rule's declarations, the weight of the selector that matched, and its layer. */
export interface Matched {
  style: CSSStyleDeclaration;
  weight: Weight;
  /** The cascade layer it is in, as cascade.ts weighs it: empty when unlayered. */
  layer: readonly number[];
  /** A shadow root's `:host` or `::slotted` rule, styling an element of the tree around it from inside. */
  host?: boolean;
  /** The rule's selector as it reads for the element (a nested rule's made whole), for naming the class that set a value; none for a rule of another tree. */
  selector?: string;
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
  /** Which tree the sheets being walked are in, and for a slot's root, the slot. */
  from: From;
  slot?: Element;
}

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

/** The slots an element is shown through, one inside another; a closed root's aren't said. */
export function slotsOf(el: Element): HTMLSlotElement[] {
  const slots: HTMLSlotElement[] = [];
  for (let slot = el.assignedSlot; slot; slot = slot.assignedSlot) slots.push(slot);
  return slots;
}

/** The sheets of the roots whose `::slotted` rules reach the element. */
export const slotSheets = (el: Element): CSSStyleSheet[] => slotsOf(el).flatMap(sheetsAround);

function sheetsAround(slot: Element): CSSStyleSheet[] {
  const root = slot.getRootNode();
  return root instanceof ShadowRoot ? sheetsIn(root) : [];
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

type Grouping = CSSRule & { cssRules: CSSRuleList; media?: MediaList; conditionText?: string; containerName?: string };

/** Whether to look inside a rule that holds rules: `@layer` always, `@supports` when it holds, `@media` when it matches now. */
function opensUp(rule: Grouping, view: Window | null): boolean {
  if (rule.media) return matchesMedia(view, rule.media.mediaText);
  // A container query is followed whatever its container: the browser's own reading confirms what comes of it.
  if (rule.conditionText !== undefined && rule.containerName === undefined) return supports(rule.conditionText);
  return true;
}

/** What a rule whose full selector is `selector` gives the element, if it reaches it. */
function note(style: CSSStyleDeclaration, selector: string, w: Walk, layer: LayerAt): void {
  const found = reach(w.el, selector, w.from, w.slot);
  if (found) w.found.push({ style, ...found, layer: layer.order, ...(w.from !== 'own' && { host: true }) });
}

/** A nested rule's selector made whole under its parent's. */
const wholeSelector = (parent: string, child: string): string =>
  reachesAcross(parent) ? composeNested(parent, child) : nestedSelector(parent, child);

/** The rules nested in a style rule whose full selector is `parent`: a nested rule, or the bare declarations of a nested `@media`. */
function walkNested(rules: CSSRuleList | undefined, parent: string, w: Walk, layer: LayerAt): void {
  for (let i = 0; rules && i < rules.length && w.left > 0; i++) {
    const rule = rules[i] as CSSRule;
    w.left--;
    if ('selectorText' in rule) {
      noteStyleRule(rule as CSSStyleRule, wholeSelector(parent, String(rule.selectorText)), w, layer);
    } else if ('style' in rule) {
      // Declarations written straight in a nested group are the parent's own.
      note((rule as CSSStyleRule).style, parent, w, layer);
    } else if ('cssRules' in rule && opensUp(rule as Grouping, w.view)) {
      walkNested((rule as Grouping).cssRules, parent, w, inLayer(rule, w, layer));
    }
  }
}

/** What a style rule, read as `selector`, gives the element: its own declarations when it reaches it, and its nested rules'. */
function noteStyleRule(rule: CSSStyleRule, selector: string, w: Walk, layer: LayerAt): void {
  note(rule.style, selector, w, layer);
  if (rule.cssRules?.length) walkNested(rule.cssRules, selector, w, layer);
}

/** The layer a grouping rule's rules are in: a layer block's own, inside the one the walk is in; any other's, that one. */
function inLayer(rule: CSSRule, w: Walk, layer: LayerAt): LayerAt {
  const name = layerBlockName(rule as never);
  return name === null ? layer : w.layers.enter(layer, name);
}

/** An `@import`'s sheet, in the layer it names inside the one the walk is in. */
function walkImport(rule: CSSImportRule, w: Walk, layer: LayerAt): void {
  const name = importLayerName(rule as never);
  walkSheet(rule.styleSheet as CSSStyleSheet, w, name === null ? layer : w.layers.enter(layer, name));
}

function walkRule(rule: CSSRule, w: Walk, layer: LayerAt): void {
  if ('selectorText' in rule) {
    noteStyleRule(rule as CSSStyleRule, String(rule.selectorText), w, layer);
    return;
  }
  if ('styleSheet' in rule && rule.styleSheet) {
    walkImport(rule as CSSImportRule, w, layer);
    return;
  }
  const statement = layerStatementNames(rule as never);
  // `@layer a, b;` gives its layers their places, and holds no rules.
  if (statement) for (const name of statement) w.layers.enter(layer, name);
  else if ('cssRules' in rule && opensUp(rule as Grouping, w.view))
    walkRules((rule as Grouping).cssRules, w, inLayer(rule, w, layer));
}

function walkRules(rules: CSSRuleList, w: Walk, layer: LayerAt): void {
  for (let i = 0; i < rules.length && w.left > 0; i++) {
    w.left--;
    walkRule(rules[i] as CSSRule, w, layer);
  }
}

function walkSheet(sheet: CSSStyleSheet, w: Walk, layer: LayerAt = UNLAYERED): void {
  if (sheet.disabled || !matchesMedia(w.view, sheet.media?.mediaText ?? '')) return;
  try {
    walkRules(sheet.cssRules, w, layer);
  } catch {
    // Not readable (another origin's without CORS, or still loading): passed over.
  }
}

/** Walk one tree's sheets for the element; its layers are that tree's own. */
function walkTree(sheets: CSSStyleSheet[], w: Walk, from: From, slot?: Element): void {
  Object.assign(w, { from, slot, layers: new LayerOrder() });
  for (const sheet of sheets) {
    if (w.left <= 0) break;
    walkSheet(sheet, w);
  }
}

/**
 * The style declarations (with their selectors' weights and layers) of the rules in the page's readable stylesheets that `el` matches, in the order declared,
 * looking at no more than `maxRules` rules. A rule in a layer, an `@supports` that holds, a container query, or a
 * `@media` that matches now counts, and so does a rule nested in another (its selector is the browser's own reading of `&`). An
 * element inside a shadow root also gets its root's rules that start at the `:host`; one that hosts an open root, that
 * root's `:host` rules that name the host; one shown through a slot, the slot root's `::slotted` rules. The last two
 * lose to the page around them for normal declarations (cascade.ts).
 */
export function matchingStyles(el: Element, maxRules: number): Matched[] {
  const view = el.ownerDocument.defaultView;
  const walk: Walk = { el, view, left: maxRules, found: [], layers: new LayerOrder(), from: 'own' };
  walkTree(sheetsFor(el), walk, 'own');
  walkTree(hostSheets(el), walk, 'host');
  for (const slot of slotsOf(el)) walkTree(sheetsAround(slot), walk, 'slot', slot);
  return walk.found;
}
