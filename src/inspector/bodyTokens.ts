// A token the page declares on its body (SPEC.md, "Tokens"): `body { --x }`, `body.night { --x }`. The body's own
// declaration is what its content uses, over anything on the root, so it is read, previewed and edited on the body.
// A page's selector is only ever asked of `matches()`.

import { splitList } from './specificity.ts';

/** Whether the body matches a rule's selector for the body's sake: `*` reaches every element, so it says nothing of it. */
export function matchesBody(doc: Document, selector: string): boolean {
  try {
    return !!doc.body && !splitList(selector).includes('*') && doc.body.matches(selector);
  } catch {
    return false;
  }
}
