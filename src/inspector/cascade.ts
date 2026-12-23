// Which of two declarations of a property the cascade takes, for the rules a walk of the page's sheets found
// (matchingStyles.ts): what names the class (setByClass.ts) and the token (usedTokens.ts) behind a value. The order,
// as CSS Cascade 5 has it for one origin: `!important` beats normal; then a shadow root's `:host` rules lose to the
// page around the host for normal declarations and beat it for important ones; then layers, where for normal
// declarations unlayered beats layered and a later layer beats an earlier one, and for important ones both reverse;
// then the selector's weight; then the order declared. Plain data, so it is tested on its own (cascade.test.ts).

import { compareWeight, type Weight } from './specificity.ts';

/** A declaration's place in the cascade. */
export interface Standing {
  important: boolean;
  /** From a shadow root's `:host` rule, styling its host from inside. */
  host?: boolean;
  /**
   * The layer it was declared in, from the outermost down, each as the order its layer was first named in
   * (layerOrder.ts); empty when unlayered. `[]` beats `[3]` for normal declarations, `[2, 0]` beats `[1]`.
   */
  layer: readonly number[];
  weight: Weight;
  /** Where it came in the page: of two otherwise alike, the later wins. */
  order: number;
}

/**
 * Of two layers, which wins for a normal declaration: > 0 when `a` does. They are walked from the outermost down; at
 * the first level they differ, a declaration whose layer ends there (unlayered at that level) beats one in a sublayer,
 * and of two sublayers the one named later wins.
 */
export function compareLayers(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; ; i++) {
    const endA = i >= a.length;
    const endB = i >= b.length;
    if (endA || endB) return endA === endB ? 0 : endA ? 1 : -1;
    if (a[i] !== b[i]) return a[i] - b[i];
  }
}

/** > 0 when the cascade takes `a` over `b`, < 0 when `b`, 0 when they are alike in every way it weighs. */
export function compareStanding(a: Standing, b: Standing): number {
  if (a.important !== b.important) return a.important ? 1 : -1;
  // Normal: the page around the host wins; important: the host's own rules do.
  const flip = a.important ? -1 : 1;
  if (!!a.host !== !!b.host) return (a.host ? -1 : 1) * flip;
  return compareLayers(a.layer, b.layer) * flip || compareWeight(a.weight, b.weight) || a.order - b.order;
}

/** The one the cascade takes, of these; null when there are none. */
export function winnerOf<T extends Standing>(all: readonly T[]): T | null {
  return all.reduce<T | null>((top, s) => (!top || compareStanding(s, top) > 0 ? s : top), null);
}
