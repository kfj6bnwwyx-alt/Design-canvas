// The order of a page's cascade layers, as a walk of its sheets meets them (matchingStyles.ts): a layer's place is
// where its name first appears, in an `@layer a, b;` statement, an `@layer a { }` block or an `@import … layer(a)`,
// and a nested layer is named inside its parent (`a.b` is `b` in `a`). An unnamed layer is a layer of its own each
// time. What a declaration's layer is, as cascade.ts weighs it: the order of each layer from the outermost down.

/** Where a walk is: the full names of the layers it is inside, outermost first, and their orders. */
export interface LayerAt {
  names: readonly string[];
  order: readonly number[];
}

export const UNLAYERED: LayerAt = { names: [], order: [] };

export class LayerOrder {
  private readonly named = new Map<string, number>();
  private unnamed = 0;

  /** The order of a layer by its full name, given one the first time it is met. */
  private orderOf(full: string): number {
    let order = this.named.get(full);
    if (order === undefined) {
      order = this.named.size;
      this.named.set(full, order);
    }
    return order;
  }

  /** Inside the layer `name` (dotted for nested ones, empty for an unnamed one) declared where the walk is. */
  enter(at: LayerAt, name: string): LayerAt {
    // An unnamed layer can't be named again, so no other declaration shares it.
    const parts = name.trim() ? name.split('.').map((p) => p.trim()) : [`\u0000${this.unnamed++}`];
    const names = [...at.names];
    const order = [...at.order];
    for (const part of parts) {
      const full = names.length ? `${names[names.length - 1]}.${part}` : part;
      names.push(full);
      order.push(this.orderOf(full));
    }
    return { names, order };
  }
}

type Ruleish = { type?: number; name?: unknown; nameList?: unknown; layerName?: unknown; cssRules?: unknown };

/** `CSSRule.KEYFRAMES_RULE`: keyframes have a name and rules too, but are no layer. */
const KEYFRAMES = 7;

/** The name of an `@layer` block (`''` for an unnamed one), or null when the rule isn't one. */
export function layerBlockName(rule: Ruleish): string | null {
  const block = typeof rule.name === 'string' && rule.cssRules !== undefined && rule.type !== KEYFRAMES;
  return block ? (rule.name as string) : null;
}

/** The names an `@layer a, b;` statement gives their places, or null when the rule isn't one. */
export function layerStatementNames(rule: Ruleish): string[] | null {
  const list = rule.nameList;
  if (!list || typeof list !== 'object' || typeof (list as ArrayLike<unknown>).length !== 'number') return null;
  return Array.from(list as ArrayLike<unknown>).filter((n): n is string => typeof n === 'string');
}

/** The layer an `@import` puts its sheet in (`''` for `layer` alone), or null when it puts it in none. */
export const importLayerName = (rule: Ruleish): string | null =>
  typeof rule.layerName === 'string' ? rule.layerName : null;
