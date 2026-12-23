// A selector a rule has only in context, written out so the browser can be asked whether an element matches it: a rule
// nested in a style rule (`.card { &:hover { … } .title { … } }`). Rules that reach through a shadow root are read by
// shadowSelectors.ts.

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
