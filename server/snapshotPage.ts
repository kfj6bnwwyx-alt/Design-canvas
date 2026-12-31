// A snapshot's page with the inspector that only reads put in (SPEC.md, "Last-seen snapshots"): the board can then
// select and comment on it while the app is down. The page itself runs nothing: every script, handler and
// `javascript:` address is out of it (`disarmedDraft`), and the policy it's served under (`snapshotCsp`) allows the
// one script made here, which is in the page itself and allowed by its own hash. A snapshot's origin is its own
// (a sandbox), and some browsers refuse every request from a page like that, a script's included, so the inspector
// asks for nothing.

import { createHash } from 'node:crypto';
import { type DefaultTreeAdapterMap, html as html5, serialize, defaultTreeAdapter as tree } from 'parse5';
import { BOARD_ATTRIBUTE, SNAPSHOT_ATTRIBUTE } from '../src/shared/published.ts';
import { disarmedDraft } from './draftHtml.ts';
import { pageShare, parsePage } from './parsePage.ts';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];
type Attr = { name: string; value: string };

/** A snapshot is flatter than a draft is long, so it may have more tags than one. */
export const MAX_SNAPSHOT_TAGS = 40_000;

/** The inspector that reads, as the text of an inline script and the hash that allows it (`snapshotCsp`). */
export interface ReaderScript {
  /** What goes between the tags, written so the parser reads it back as it is. */
  code: string;
  /** The `script-src` source for exactly `code`: `'sha256-…'`. */
  hash: string;
}

/**
 * `source` as an inline script, or null where it can't be one that reads back as itself (a NUL). `</script` and `<!--`
 * are written so the HTML parser takes neither for markup, as string and regular expression escapes that mean what they
 * did (`<\/script`, `<\x21--`), and line ends the parser would change are made `\n` first. The hash is of these bytes,
 * as UTF-8.
 */
export function readerScript(source: string): ReaderScript | null {
  if (source.includes('\0')) return null;
  const code = source
    .replace(/\r\n?/g, '\n')
    .replace(/<\/(script)/gi, '<\\/$1')
    .replace(/<!--/g, '<\\x21--');
  return { code, hash: `'sha256-${createHash('sha256').update(code, 'utf8').digest('base64')}'` };
}

/** What a snapshot's inspector is, and which board may switch it on: the origin the request itself came in on. */
export interface SnapshotInspector {
  script: ReaderScript;
  /** The board's origin: the canvas's, on the host the request came in on. */
  board: string;
}

/** The tag's attributes, in this order: what `asChecked` looks for in the page. */
const tagAttrs = ({ board }: SnapshotInspector): Attr[] => [
  { name: BOARD_ATTRIBUTE, value: board },
  { name: SNAPSHOT_ATTRIBUTE, value: '' },
];

const makeTag = (inspector: SnapshotInspector) => {
  const tag = tree.createElement(
    'script',
    html5.NS.HTML,
    tagAttrs(inspector).map((a) => ({ ...a })),
  );
  tree.insertText(tag, inspector.script.code);
  return tag;
};

const isElement = (node: Node): node is Element => 'attrs' in node;

function scriptsIn(node: Node, out: Element[] = []): Element[] {
  if (node.nodeName === 'script' && isElement(node)) out.push(node);
  if ('childNodes' in node) for (const child of node.childNodes) scriptsIn(child, out);
  if ('content' in node) scriptsIn(node.content, out);
  return out;
}

/** Exactly these attributes, in this order, on an HTML `<script>` whose text is the inspector's, as hashed. */
function isInspectorTag(node: Element, inspector: SnapshotInspector): boolean {
  const want = tagAttrs(inspector);
  const [text, ...more] = node.childNodes;
  return (
    node.tagName === 'script' &&
    node.namespaceURI === html5.NS.HTML &&
    node.attrs.length === want.length &&
    node.attrs.every((a, i) => a.name === want[i].name && a.value === want[i].value && !a.prefix && !a.namespace) &&
    more.length === 0 &&
    !!text &&
    tree.isTextNode(text) &&
    text.value === inspector.script.code
  );
}

/**
 * Whether the page reads as it was checked: written out again it's the same text, and its one script is the
 * inspector's, first in the head, with its text as it was hashed. Anything else means what was checked isn't what would be sent.
 */
export function asChecked(text: string, inspector: SnapshotInspector): boolean {
  const doc = parsePage(text);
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
  const made = pageShare(html, () => {
    const out = disarmedDraft(html, {
      scripts: true,
      maxTags: MAX_SNAPSHOT_TAGS,
      snapshot: true,
      head: () => [makeTag(inspector)],
    });
    return asChecked(out, inspector) ? out : null;
  });
  return made.read ? made.value : null;
}
