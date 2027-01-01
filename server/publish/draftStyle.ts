// A draft with the unsent edits' stylesheet in its head, put in the parsed tree rather than into the text, where it
// could land inside an attribute or a comment. It's done before the draft is disarmed for publishing, which then
// checks the whole page as it does any other.

import { type DefaultTreeAdapterMap, html as html5, serialize, defaultTreeAdapter as tree } from 'parse5';
import { parsePage } from '../parsePage.ts';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];

const isElement = (node: Node): node is Element => 'attrs' in node;

function headOf(node: Node): Element | null {
  if (isElement(node) && node.tagName === 'head') return node;
  if (!('childNodes' in node)) return null;
  for (const child of node.childNodes) {
    const found = headOf(child);
    if (found) return found;
  }
  return null;
}

/** The draft's HTML with this stylesheet last in its head, so that it follows the draft's own. */
export function withStyle(html: string, css: string): string {
  if (!css) return html;
  const doc = parsePage(html);
  const head = headOf(doc);
  if (!head) return html;
  const style = tree.createElement('style', html5.NS.HTML, [{ name: 'data-canvas-unsent', value: '' }]);
  tree.insertText(style, css);
  tree.appendChild(head, style);
  return serialize(doc);
}
