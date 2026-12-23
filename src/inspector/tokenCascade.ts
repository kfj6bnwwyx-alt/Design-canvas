// Which of a page's declarations of a token is in force (SPEC.md, "Tokens"), weighed as the cascade does (cascade.ts):
// `!important`, then `@layer`, then the weight of the selector, then the order declared. Which tree a rule belongs to
// and whether it applies is asked of `matches()`; nothing is built from a page's selector.

import { compareStanding, type Standing, winnerOf } from './cascade.ts';
import {
  importLayerName,
  type LayerAt,
  LayerOrder,
  layerBlockName,
  layerStatementNames,
  UNLAYERED,
} from './layerOrder.ts';
import { matchedWeight } from './specificity.ts';
import { sheetsOf } from './tokenSheets.ts';

/** The most rules one walk goes through. */
const MAX_RULES = 20_000;

/** A rule that declares a token: what of the cascade is fixed, whatever the page's elements match now. */
export interface Place {
  selector: string;
  important: boolean;
  layer: readonly number[];
  order: number;
}

export type RuleVisit = (rule: CSSStyleRule, layer: readonly number[], order: number) => void;

interface Walk {
  left: number;
  order: number;
  layers: LayerOrder;
  visit: RuleVisit;
}

/** A layer's place is where its name first appears: a block, an `@layer a, b;` statement or an `@import … layer(a)`. */
function walkRule(rule: CSSRule, w: Walk, layer: LayerAt): void {
  if ('selectorText' in rule) {
    w.visit(rule as CSSStyleRule, layer.order, w.order++);
    return;
  }
  const statement = layerStatementNames(rule as never);
  const imported = 'styleSheet' in rule ? importLayerName(rule as never) : null;
  if (statement) for (const name of statement) w.layers.enter(layer, name);
  else if (imported !== null) w.layers.enter(layer, imported);
  else if ('cssRules' in rule && !('media' in rule))
    walkRules((rule as CSSGroupingRule).cssRules, w, inLayer(rule, w, layer));
}

function inLayer(rule: CSSRule, w: Walk, layer: LayerAt): LayerAt {
  const name = layerBlockName(rule as never);
  return name === null ? layer : w.layers.enter(layer, name);
}

function walkRules(rules: CSSRuleList, w: Walk, layer: LayerAt): void {
  for (const rule of Array.from(rules)) {
    if (w.left-- <= 0) return;
    walkRule(rule, w, layer);
  }
}

/** Calls `visit` for every style rule of the page: in a layer or `@supports`, never in a media query or nested. */
export function eachStyleRule(doc: Document, visit: RuleVisit): void {
  const w: Walk = { left: MAX_RULES, order: 0, layers: new LayerOrder(), visit };
  for (const sheet of sheetsOf(doc)) {
    try {
      walkRules(sheet.cssRules, w, UNLAYERED);
    } catch {
      // Not readable (another origin's, or still loading): its rules are the page's own business.
    }
  }
}

const standingFor = (el: Element, p: Place): Standing & Place => ({ ...p, weight: matchedWeight(el, p.selector) });

/** The places from the weakest on this element to the strongest, as the cascade weighs them. */
export function byStanding<T extends Place>(el: Element, places: readonly T[]): T[] {
  return [...places].sort((a, b) => compareStanding(standingFor(el, a), standingFor(el, b)));
}

/** The one the cascade takes on this element, of those that pass `applies`; null when none do. */
export function winnerOn<T extends Place>(el: Element, places: readonly T[], applies: (p: T) => boolean): T | null {
  const top = winnerOf(places.filter(applies).map((place) => ({ ...standingFor(el, place), place })));
  return top ? top.place : null;
}
