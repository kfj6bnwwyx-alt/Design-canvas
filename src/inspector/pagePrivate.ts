// Which elements a page marks private (SPEC.md, "What is left out of a copy of a page"): one with `data-canvas-private`,
// or a mark session recorders already use, and all that is under it, in its open shadow roots too. What is kept of them
// is src/shared/privacy.ts's to say. Their pictures and backgrounds are never fetched (pageImages.ts,
// pageBackgrounds.ts). A project can name more to leave out, without changing the page (`.canvas/private.json`,
// src/shared/privateSelectors.ts): what its selectors match is taken as marked.

import { MASKED, MASKED_CSS, PRIVATE_MARKS } from '../shared/privacy.ts';
import { isSelectorHere } from '../shared/selectorHere.ts';
import { real } from './unshadowed.ts';

/** What was masked in a snapshot stays private to the inspector that reads it there. */
const SELECTOR = [...PRIVATE_MARKS, `[${MASKED}]`].join(',');

/** `MASKED_CSS`, in the tree it's written in. */
export const MASKED_RULE = `<style data-canvas-masked-style>${MASKED_CSS}</style>`;

/** The project's selectors, and those of them this browser takes, which are all that is ever asked of `matches`. */
let project: { given: readonly string[]; valid: string } = { given: [], valid: '' };

/** Leave out what these match too, in place of the last ones given; whether they differ from those. */
export function leaveOut(selectors: readonly string[]): boolean {
  if (selectors.join('\n') === project.given.join('\n')) return false;
  project = { given: [...selectors], valid: selectors.filter(isSelectorHere).join(',') };
  return true;
}

/** The project's selectors being left out: those this browser takes, so a page never says it left out one it couldn't. */
export const leavingOut = (): string[] => project.given.filter(isSelectorHere);

/** All that is left out, as one selector. */
export const privateSelector = (): string => (project.valid ? `${SELECTOR},${project.valid}` : SELECTOR);

/** Whether an element carries one of the marks itself, or is what the project leaves out. */
export function markedPrivate(el: Element): boolean {
  try {
    // From the prototype: a form's field named `matches` is what `form.matches` gives.
    const { matches } = Element.prototype;
    return matches.call(el, SELECTOR) || (project.valid !== '' && matches.call(el, project.valid));
  } catch {
    return false;
  }
}

/** Whether an element, or one of those it is in (through the shadow roots it is in too), carries a mark. */
export function underPrivate(el: Element): boolean {
  for (let at: Element | null = el; at; ) {
    if (markedPrivate(at)) return true;
    const root = real(at, 'getRootNode')();
    at = real(at, 'parentElement') ?? (root instanceof ShadowRoot ? root.host : null);
  }
  return false;
}

/** Whether anything in an element, or in the document, is marked; not what is in a shadow root of it. */
export function holdsPrivate(at: ParentNode): boolean {
  return at.querySelector(SELECTOR) !== null || (project.valid !== '' && at.querySelector(project.valid) !== null);
}
