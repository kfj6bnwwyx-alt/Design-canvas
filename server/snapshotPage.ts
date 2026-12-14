// A snapshot's page with the inspector that only reads put in (SPEC.md, "Last-seen snapshots"): the board can then
// select and comment on it while the app is down. The page itself runs nothing: every script, handler and
// `javascript:` address is out of it (`disarmedDraft`), and the policy it's served under (`snapshotCsp`) allows the
// one script tag made here, by its whole address.

import { type DefaultTreeAdapterMap, html as html5, parse, serialize, defaultTreeAdapter as tree } from 'parse5';
import { BOARD_ATTRIBUTE, SNAPSHOT_ATTRIBUTE } from '../src/shared/published.ts';
import { disarmedDraft } from './draftHtml.ts';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];
type Attr = { name: string; value: string };

/** A snapshot is flatter than a draft is long, so it may have more tags than one. */
export const MAX_SNAPSHOT_TAGS = 40_000;

/** Where the inspector is loaded from, and which board may switch it on: both origins the request itself came in on. */
export interface SnapshotInspector {
  /** The inspector's whole address, as `snapshotCsp` allows it. */
  script: string;
  /** The board's origin: the canvas's, on the host the request came in on. */
  board: string;
}

/** The tag's attributes, in this order: what `asChecked` looks for in the page. */
const tagAttrs = ({ script, board }: SnapshotInspector): Attr[] => [
  { name: 'src', value: script },
  { name: BOARD_ATTRIBUTE, value: board },
  { name: 'defer', value: '' },
  { name: SNAPSHOT_ATTRIBUTE, value: '' },
];

const makeTag = (inspector: SnapshotInspector) =>
  tree.createElement(
    'script',
    html5.NS.HTML,
    tagAttrs(inspector).map((a) => ({ ...a })),
  );

const isElement = (node: Node): node is Element => 'attrs' in node;

function scriptsIn(node: Node, out: Element[] = []): Element[] {
  if (node.nodeName === 'script' && isElement(node)) out.push(node);
  if ('childNodes' in node) for (const child of node.childNodes) scriptsIn(child, out);
  if ('content' in node) scriptsIn(node.content, out);
  return out;
}

/** Exactly these attributes, in this order, on an HTML `<script>`. */
function isInspectorTag(node: Element, inspector: SnapshotInspector): boolean {
  const want = tagAttrs(inspector);
  return (
    node.tagName === 'script' &&
    node.namespaceURI === html5.NS.HTML &&
    node.attrs.length === want.length &&
    node.attrs.every((a, i) => a.name === want[i].name && a.value === want[i].value && !a.prefix && !a.namespace)
  );
}

/**
 * Whether the page reads as it was checked: written out again it's the same text, and its one script is the
 * inspector's tag, first in the head. Anything else means what was checked isn't what would be sent.
 */
export function asChecked(text: string, inspector: SnapshotInspector): boolean {
  const doc = parse(text);
  if (serialize(doc) !== text) return false;
  const scripts = scriptsIn(doc);
  if (scripts.length !== 1 || !isInspectorTag(scripts[0], inspector)) return false;
  const head = scripts[0].parentNode;
  return !!head && isElement(head) && head.tagName === 'head' && head.childNodes[0] === scripts[0];
}

/**
 * A snapshot as it's served to a board that can inspect it: disarmed, with the inspector's tag put in the tree of the
 * last pass (as a published draft's is, server/publish/draftPage.ts), and checked again as written. Null when it
 * didn't come out as checked, so the caller serves it with no script at all.
 */
export function inspectableSnapshot(html: string, inspector: SnapshotInspector): string | null {
  const out = disarmedDraft(html, {
    scripts: true,
    maxTags: MAX_SNAPSHOT_TAGS,
    snapshot: true,
    head: () => [makeTag(inspector)],
  });
  return asChecked(out, inspector) ? out : null;
}
