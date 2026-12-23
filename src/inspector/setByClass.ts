// Which class of an element set a value the panel shows: the winning declaration among the page's rules the element
// matches, when its selector ends in one class of the element's own (`.p-3`, or `.card .title`), not two (`.btn.primary`)
// and not a tag with one (`button.primary`). Reading only. The winner is the cascade's (cascade.ts): `!important`, then
// `@layer` order, then weight and order; an inline style that sets the value hides every rule but an `!important` one,
// and an inline `!important` hides them all.

import type { StyleProp } from '../shared/protocol.ts';
import { type Standing, winnerOf } from './cascade.ts';
import { type Matched, matchingStyles } from './matchingStyles.ts';
import { splitList } from './specificity.ts';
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

/** How this block declares the prop, itself or by a shorthand: `'important'`, `'normal'`, or null when it doesn't. */
function declared(style: CSSStyleDeclaration, prop: StyleProp): 'important' | 'normal' | null {
  const source = sourcesOf(prop).find((s) => style.getPropertyValue(s).trim() !== '');
  if (source === undefined) return null;
  return style.getPropertyPriority(source) === 'important' ? 'important' : 'normal';
}

/** How the element's own inline style sets the prop: normal hides every normal rule, important hides every rule. */
export function inline(el: Element, prop: StyleProp): 'important' | 'normal' | null {
  const style = (el as HTMLElement).style;
  return style ? declared(style, prop) : null;
}

type Declared = Matched & Standing;

/** The declarations of the prop in these rules that can still win over the element's own inline style. */
export function contenders(
  rules: (Matched & { order: number })[],
  prop: StyleProp,
  own: 'important' | 'normal' | null,
) {
  const found: Declared[] = [];
  if (own === 'important') return found;
  for (const r of rules) {
    const how = declared(r.style, prop);
    if (how && (own === null || how === 'important')) found.push({ ...r, important: how === 'important' });
  }
  return found;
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
    // The rule the cascade takes, `!important` and layers weighed; a `:host` rule takes part but names no class.
    const winner = winnerOf(contenders(rules, prop, inline(el, prop)));
    const cls = winner?.selector === undefined ? undefined : endingClasses(el, winner.selector)[0];
    if (cls) out[prop] = cls;
  }
  return out;
}
