import { type DefaultTreeAdapterMap, html as html5, parse, serialize, defaultTreeAdapter as tree } from 'parse5';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];
type Document = DefaultTreeAdapterMap['document'];
type ChildNode = DefaultTreeAdapterMap['childNode'];

/** All a draft needs a `<link>` for. The rest fetch something, and `prerender` does so past every policy. */
const LINK_TYPES = new Set(['stylesheet', 'icon']);

/** A frame's `srcdoc` is a page of its own that no check here looks into, and a draft has no use for any of these. */
const FRAMES = new Set(['iframe', 'frame', 'frameset', 'object', 'embed', 'portal', 'fencedframe']);

/** Parsing takes longer the deeper a page goes, and everything waits for it: 20,000 nested tags takes over a second. */
const MAX_TAGS = 20_000;

const isElement = (node: Node): node is Element => 'attrs' in node;

function turnOff(el: Element, name: string): void {
  for (const attr of el.attrs) if (attr.name === name) attr.name = `data-off-${name}`;
}

function disarm(el: Element): void {
  if (FRAMES.has(el.tagName)) el.tagName = 'x-frame-off';
  if (el.tagName === 'meta') turnOff(el, 'http-equiv');
  if (el.tagName !== 'link') return;
  const rel = el.attrs.find((a) => a.name === 'rel')?.value ?? '';
  const types = rel.toLowerCase().split(/\s+/).filter(Boolean);
  if (types.some((t) => !LINK_TYPES.has(t))) turnOff(el, 'rel');
}

/** Attributes a browser follows as an address, where `javascript:` runs script. `xlink:href` is `href` to parse5. */
const URL_ATTRIBUTES = new Set(['href', 'src', 'action', 'formaction', 'xlink:href']);
/** What an SVG `<set>` or `<animate>` gives an attribute, which can be an `href`. */
const ANIMATED_VALUES = new Set(['to', 'from', 'by', 'values']);

/** As a browser reads a URL: tabs and newlines anywhere dropped, and control characters and spaces at the start. */
export function runsScript(url: string): boolean {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: these are what a browser skips
  const read = url.replace(/[\t\n\r]/g, '').replace(/^[\u0000-\u0020]+/, '');
  return /^javascript:/i.test(read);
}

/** What an attribute could set as an address: `values` is a list separated by `;`, and the animation sets each in turn. */
const addressesIn = (name: string, value: string): string[] => (name === 'values' ? value.split(';') : [value]);

function scriptAttribute(attr: { name: string; value: string }): boolean {
  const name = attr.name.toLowerCase();
  if (name.startsWith('on')) return true;
  if (!URL_ATTRIBUTES.has(name) && !ANIMATED_VALUES.has(name)) return false;
  return addressesIn(name, attr.value).some(runsScript);
}

function removeScriptAttributes(el: Element): void {
  el.attrs = el.attrs.filter((a) => !scriptAttribute(a));
}

/**
 * How far a pass goes. `scripts` also takes out every script, handler and `javascript:` address. `head` makes nodes to
 * put first in the head of the page that's written out, after the last pass has checked everything else.
 */
export interface DisarmOptions {
  scripts?: boolean;
  head?: () => ChildNode[];
}

function walk(node: Node, o: DisarmOptions): void {
  if (o.scripts && 'childNodes' in node) node.childNodes = node.childNodes.filter((c) => c.nodeName !== 'script');
  if (isElement(node)) {
    disarm(node);
    if (o.scripts) removeScriptAttributes(node);
  }
  if ('childNodes' in node) for (const child of node.childNodes) walk(child, o);
  if ('content' in node) walk(node.content, o);
}

function pass(html: string, o: DisarmOptions): string {
  const doc = parse(html);
  walk(doc, o);
  return serialize(doc);
}

const named =
  (name: string) =>
  (node: Node): node is Element =>
    isElement(node) && node.tagName === name;

/** The document's head, made if the tree somehow has none, as a browser would: first in `html`. */
function headOf(doc: Document): Element {
  let root = doc.childNodes.find(named('html'));
  if (!root) {
    root = tree.createElement('html', html5.NS.HTML, []);
    tree.appendChild(doc, root);
  }
  let head = root.childNodes.find(named('head'));
  if (!head) {
    head = tree.createElement('head', html5.NS.HTML, []);
    const first = root.childNodes[0];
    if (first) tree.insertBefore(root, head, first);
    else tree.appendChild(root, head);
  }
  return head;
}

/** Put these nodes first in the document's head, in order. */
export function putFirstInHead(doc: Document, nodes: ChildNode[]): void {
  const head = headOf(doc);
  for (const node of [...nodes].reverse()) {
    const first = head.childNodes[0];
    if (first) tree.insertBefore(head, node, first);
    else tree.appendChild(head, node);
  }
}

/** The last pass, over markup that no longer changes: the same checks, then the head's own nodes, written out once. */
function lastPass(html: string, o: DisarmOptions & { head: () => ChildNode[] }): string {
  const doc = parse(html);
  walk(doc, o);
  putFirstInHead(doc, o.head());
  return serialize(doc);
}

const NOT_SHOWN = (why: string) => `<!doctype html><title>Draft</title><p>This draft couldn’t be shown: ${why}</p>`;

function tooManyTags(html: string): boolean {
  let tags = 0;
  for (let at = html.indexOf('<'); at !== -1; at = html.indexOf('<', at + 1)) {
    if (++tags > MAX_TAGS) return true;
  }
  return false;
}

/** Markup can parse differently once written back out, so this runs until nothing changes. */
function untilStable(html: string, o: DisarmOptions): string | null {
  let out = pass(html, o);
  for (let i = 0; i < 3; i++) {
    const again = pass(out, o);
    if (again === out) return out;
    out = again;
  }
  return null;
}

/**
 * A draft with nothing left in it that sends its page elsewhere or fetches on its own: `<meta http-equiv>`, since
 * `allow-scripts` lifts the sandbox's block on a refresh, `<link>`s like `prerender`, which no policy stops, and frames,
 * whose `srcdoc` gets past the policy and this check. It goes by the parsed page, as the browser will see it, since
 * entities and stray quotes fool anything less, and what's sent is what was checked.
 *
 * The canvas serves drafts with a policy that lets only its own origin's scripts run, and that origin is the canvas's.
 * A published draft can't count on that: on a host shared by many sites, its own origin is all of them. So publishing
 * asks for `scripts` too, and gives `head` the policy and the inspector's tag, which go into the tree of the last pass:
 * added to the text, they could land wherever `<head>` is written, an attribute's value included.
 */
export function disarmedDraft(html: string, o: DisarmOptions = {}): string {
  const out = disarmed(html, o);
  return o.head ? lastPass(out, { ...o, head: o.head }) : out;
}

function disarmed(html: string, o: DisarmOptions): string {
  if (tooManyTags(html)) return NOT_SHOWN('it has too many tags.');
  try {
    return untilStable(html, o) ?? NOT_SHOWN('its markup keeps changing.');
  } catch {
    return NOT_SHOWN('its markup goes too deep.'); // The parser and writer recurse, so a deep enough page runs out of stack.
  }
}
