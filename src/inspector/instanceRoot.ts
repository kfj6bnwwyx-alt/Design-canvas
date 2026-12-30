// The root of the component instance an element is in, by the marks a build puts on elements (sourcePlace.ts).

import { parseSourcePlace, SOURCE_ATTRIBUTE } from '../shared/sourcePlace.ts';

/** A component's own lines in its file: another component of the same file is no part of it. */
export interface Lines {
  file: string;
  from: number;
  to: number;
}

function writtenIn(el: Element, { file, from, to }: Lines): boolean {
  const at = parseSourcePlace(el.getAttribute(SOURCE_ATTRIBUTE));
  return at !== null && at.file === file && at.line >= from && at.line <= to;
}

/** The outermost element around `el` written in the component's lines, with nothing else in between. */
export function instanceRoot(el: Element, lines: Lines): Element {
  let root = el;
  while (root.parentElement && writtenIn(root.parentElement, lines)) root = root.parentElement;
  return root;
}
