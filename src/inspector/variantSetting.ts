// Which class of the element under a variant (`dark:p-6`, `hover:bg-brand`) is the one the cascade takes for a property
// right now: what the page shows is that class's value, so a change to the base class can't be seen to land here. The
// page's own rules are asked, so whatever the variant depends on (a class on the root, a media query, the pointer) is
// answered by the browser. Reading only. Widths (`md:`) are told apart by the shell, which knows the breakpoints.

import type { StyleProp } from '../shared/protocol.ts';
import { winnerOf } from './cascade.ts';
import { matchingStyles } from './matchingStyles.ts';
import { contenders, inline } from './setByClass.ts';

/** A class name with a variant prefix: a `:` outside brackets. */
const VARIANT = /:(?![^[]*\])/;

/** A variant that lasts only as long as someone is doing something: not what the page rests at. */
const INTERACTION = /(hover|focus|active|visited|target)[^:]*:/;

/** Whether a selector names the class: `.dark\:p-6` in `.dark\:p-6:where(.dark *)`, but not inside a longer name. */
function mentions(selector: string, cls: string): boolean {
  const name = `.${CSS.escape(cls)}`;
  for (let at = selector.indexOf(name); at >= 0; at = selector.indexOf(name, at + 1)) {
    if (!/[\w\\-]/.test(selector[at + name.length] ?? '')) return true;
  }
  return false;
}

/**
 * For each of these props, the class under a variant whose rule the cascade takes; none where the winner names none.
 * `resting` leaves out what only the pointer or the focus brings about. A canvas preview (an inline `!important`) is
 * passed over; the page's own inline style hides every class.
 */
export function variantClassesSetting(
  el: Element,
  props: readonly StyleProp[],
  maxRules: number,
  resting = false,
): Partial<Record<StyleProp, string>> {
  const all = Array.from(el.classList ?? []).filter((c) => VARIANT.test(c));
  const mine = resting ? all.filter((c) => !INTERACTION.test(c)) : all;
  if (!mine.length) return {};
  const rules = matchingStyles(el, maxRules)
    .map((m, order) => ({ ...m, order }))
    .filter((m) => !resting || !all.some((c) => INTERACTION.test(c) && mentions(m.selector ?? '', c)));
  const out: Partial<Record<StyleProp, string>> = {};
  for (const prop of props) {
    if (inline(el, prop) === 'normal') continue;
    const selector = winnerOf(contenders(rules, prop, null))?.selector;
    const cls = selector && mine.find((c) => mentions(selector, c));
    if (cls) out[prop] = cls;
  }
  return out;
}
