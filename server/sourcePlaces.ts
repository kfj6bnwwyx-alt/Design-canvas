// Taking out of a page what says where its elements are written in the project's source (SPEC.md section 4): paths that
// mean nothing in a draft made from it, and are nobody else's to read once it is published.

import type { DefaultTreeAdapterMap } from 'parse5';
import { SOURCE_ATTRIBUTE } from '../src/shared/sourcePlace.ts';

type Node = DefaultTreeAdapterMap['node'];

export function withoutSourcePlaces(node: Node): void {
  if ('attrs' in node) node.attrs = node.attrs.filter((a) => a.name.toLowerCase() !== SOURCE_ATTRIBUTE);
  if ('childNodes' in node) for (const child of node.childNodes) withoutSourcePlaces(child);
  if ('content' in node) withoutSourcePlaces(node.content);
}
