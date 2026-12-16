// Which class of an element set a value the panel shows: the winning declaration among the page's rules the element
// matches, when its selector ends in one class of the element's own (`.p-3`, or `.card .title`), not two (`.btn.primary`)
// and not a tag with one (`button.primary`). Reading only. What it can get wrong: `!important` and `@layer` order are
// not weighed (as usedTokens.ts), and an inline style that sets the value hides every rule, as it does there.

import type { StyleProp } from '../shared/protocol.ts';
import { matchingStyles } from './matchingStyles.ts';
import { compareWeight, splitList } from './specificity.ts';
import { sourcesOf } from './tokenSources.ts';

/** The class a selector part ends in, alone: `.p-3` or `main .p-3`, but not `.a.b`, `div.a` or `.a:hover`. */
const ENDS_IN_CLASS = /(?:^|[\s>+~])\.((?:[\w-]|\\.)+)$/;

/** A class name as written in a selector (`md\:p-3`) as the class attribute has it (`md:p-3`). */
const unescaped = (name: string) => name.replace(/\\(.)/g, '$1');

/** The classes the element has that this selector ends in alone, for the parts of it the element matches. */
function endingClasses(el: Element, selectorList: string): string[] {
  const found: string[] = [];
  for (const part of splitList(selectorList)) {
    const name = ENDS_IN_CLASS.exec(part)?.[1];
    const cls = name && unescaped(name);
    if (cls && el.classList.contains(cls) && el.matches(part)) found.push(cls);
  }
  return found;
}

/** Whether this block declares the prop, itself or by a shorthand. */
const declares = (style: CSSStyleDeclaration, prop: StyleProp) =>
  sourcesOf(prop).some((source) => style.getPropertyValue(source).trim() !== '');

/** Whether the element's own inline style sets the prop, which no rule then does. */
function inline(el: Element, prop: StyleProp): boolean {
  const style = (el as HTMLElement).style;
  return !!style && declares(style, prop);
}

/** For each of these props, the class whose rule set it: at most one a prop, and none where nothing says. */
export function classesSetting(
  el: Element,
  props: readonly StyleProp[],
  maxRules: number,
): Partial<Record<StyleProp, string>> {
  const rules = matchingStyles(el, maxRules).map((m, order) => ({ ...m, order }));
  const out: Partial<Record<StyleProp, string>> = {};
  for (const prop of props) {
    if (inline(el, prop)) continue;
    // The rule the cascade takes: the heavier selector, and of two the same weight the one declared later.
    const winner = rules
      .filter((r) => r.selector !== undefined && declares(r.style, prop))
      .reduce<(typeof rules)[number] | null>(
        (top, r) =>
          !top ||
          compareWeight(r.weight, top.weight) > 0 ||
          (!compareWeight(r.weight, top.weight) && r.order > top.order)
            ? r
            : top,
        null,
      );
    const cls = winner?.selector === undefined ? undefined : endingClasses(el, winner.selector)[0];
    if (cls) out[prop] = cls;
  }
  return out;
}
