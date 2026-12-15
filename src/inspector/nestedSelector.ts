// Selectors a rule has only in context, written out so the browser can be asked whether an element matches them: a rule
// nested in a style rule (`.card { &:hover { … } .title { … } }`), and a `:host` rule of a shadow root, which matches the
// host from inside.

import { isBalanced } from '../shared/tokens.ts';
import { splitList } from './specificity.ts';

/**
 * A nested rule's selector as the browser reads it: each part with `&` made `:is(parent)`, and a part with no `&` taken as a
 * descendant (`.title` is `:is(parent) .title`; a part that starts with a combinator keeps it). `:is()` has the weight of
 * its most specific argument, as a nested rule's `&` does.
 */
export function nestedSelector(parent: string, child: string): string {
  const outer = `:is(${parent})`;
  return splitList(child)
    .map((part) => (part.includes('&') ? part.replaceAll('&', outer) : `${outer} ${part}`))
    .join(', ');
}

const HOST = /^:host(?:\((.*)\)|-context\((.*)\))?$/is;

/**
 * What the parts of a `:host` rule's selector that name the host and nothing inside it come to, as a selector to ask the
 * host element itself: `:host` any element, `:host(.x)` one that is `.x`, `:host-context(.dark)` one that is or has
 * an ancestor that is `.dark`. A part with anything else in it (`:host .inner`, `:host(.x):hover`) is about something
 * else, or can't be read here, and is left out. Empty when no part is left.
 */
export function hostSelector(selector: string): string {
  const parts: string[] = [];
  for (const part of splitList(selector)) {
    const m = HOST.exec(part);
    if (!m) continue;
    const [, inner, context] = m;
    if (inner !== undefined && isBalanced(inner)) parts.push(`:is(${inner})`);
    else if (context !== undefined && isBalanced(context)) parts.push(`:is(${context}, ${context} *)`);
    else if (inner === undefined && context === undefined) parts.push(':is(*)');
  }
  return parts.join(', ');
}
