import { type DefaultTreeAdapterMap, html as html5, serialize, defaultTreeAdapter as tree } from 'parse5';
import { pageShare, parsePage } from './parsePage.ts';
import { type RanOutOf, spend } from './readBudget.ts';
import { withoutSourcePlaces } from './sourcePlaces.ts';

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

/**
 * `<plaintext>` has no end tag: everything after it is its text, and it is written with a `</plaintext>` that a
 * browser reads as more of that text, so every writing adds one and the markup never settles. A `<pre>` shows the same
 * text, and written out its text is escaped, so no tag in it can come alive.
 */
function plaintextToPre(el: Element): void {
  el.tagName = 'pre';
  el.nodeName = 'pre';
}

/** Elements whose parser drops a line break right after the start tag, so one that's there needs another to be kept. */
const DROPS_FIRST_BREAK = new Set(['pre', 'listing', 'textarea']);

/** Written out, a leading line break in the text would be dropped when the page is read again: put one more in front. */
function keepFirstBreak(el: Element): void {
  const first = el.childNodes[0];
  if (first && 'value' in first && first.nodeName === '#text' && first.value.startsWith('\n'))
    first.value = `\n${first.value}`;
}

function disarm(el: Element): void {
  if (el.tagName === 'plaintext' && el.namespaceURI === html5.NS.HTML) plaintextToPre(el);
  if (DROPS_FIRST_BREAK.has(el.tagName) && el.namespaceURI === html5.NS.HTML) keepFirstBreak(el);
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
interface DisarmOptions {
  scripts?: boolean;
  head?: () => ChildNode[];
  /** More tags than a draft may have: a snapshot of a page (server/snapshots.ts), which is flatter than it is long. */
  maxTags?: number;
  /**
   * A snapshot (server/snapshots.ts), which is to look at: links that go nowhere when clicked, and no `<noscript>`,
   * which parses as text here but as markup in a frame where scripts don't run.
   */
  snapshot?: boolean;
  /** For a page that is published: what says where its elements are written in the project (SPEC.md section 4) goes. */
  publish?: boolean;
}

/** What has an address someone could click through to, and `<base>`, which would move every other. */
const LINKS = new Set(['a', 'area', 'base']);

/** A snapshot's links go nowhere, and a frame (already renamed so it loads nothing) keeps no page of its own. */
function makeInert(el: Element): void {
  if (LINKS.has(el.tagName)) turnOff(el, 'href');
  if (el.tagName === 'x-frame-off') turnOff(el, 'srcdoc');
}

const leftOut = (node: Node, o: DisarmOptions) =>
  node.nodeName === 'script' || (!!o.snapshot && node.nodeName === 'noscript');

/** What looking at a node and writing it out again cost of the page's share. */
const PER_NODE = 5;

function walk(node: Node, o: DisarmOptions): void {
  spend(PER_NODE);
  if (o.scripts && 'childNodes' in node) node.childNodes = node.childNodes.filter((c) => !leftOut(c, o));
  if (isElement(node)) {
    disarm(node);
    if (o.scripts) removeScriptAttributes(node);
    if (o.snapshot) makeInert(node);
  }
  if ('childNodes' in node) for (const child of node.childNodes) walk(child, o);
  if ('content' in node) walk(node.content, o);
}

function pass(html: string, o: DisarmOptions): string {
  const doc = parsePage(html);
  walk(doc, o);
  if (o.publish) withoutSourcePlaces(doc);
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
function putFirstInHead(doc: Document, nodes: ChildNode[]): void {
  const head = headOf(doc);
  for (const node of [...nodes].reverse()) {
    const first = head.childNodes[0];
    if (first) tree.insertBefore(head, node, first);
    else tree.appendChild(head, node);
  }
}

/** The last pass, over markup that no longer changes: the same checks, then the head's own nodes, written out once. */
function lastPass(html: string, o: DisarmOptions & { head: () => ChildNode[] }): string {
  const doc = parsePage(html);
  walk(doc, o);
  putFirstInHead(doc, o.head());
  return serialize(doc);
}

const NOT_SHOWN = (why: string, o: DisarmOptions = {}) => {
  const [title, what] = o.snapshot ? ['Snapshot', 'snapshot'] : ['Draft', 'draft'];
  return `<!doctype html><title>${title}</title><p>This ${what} couldn’t be shown: ${why}</p>`;
};

function tooManyTags(html: string, max = MAX_TAGS): boolean {
  let tags = 0;
  for (let at = html.indexOf('<'); at !== -1; at = html.indexOf('<', at + 1)) {
    if (++tags > max) return true;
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
  const { head } = o;
  const whole = (page: string) => (head ? lastPass(page, { ...o, head }) : page);
  const made = pageShare(() => {
    const out = disarmed(html, o);
    return 'why' in out ? out : { page: whole(out.page) };
  });
  // In a share of someone else's, running out ends all of that one's work.
  if (!made.read) return whole(notGoneThrough(made.by, o));
  return 'why' in made.value ? whole(NOT_SHOWN(made.value.why, o)) : made.value.page;
}

/** What is shown for a page whose share ran out. The parser and writer recurse, so a deep enough one is out of stack. */
export const notGoneThrough = (by: RanOutOf, o: DisarmOptions = {}): string => NOT_SHOWN(WHY_NOT[by], o);

/** Only tags deep in each other, or marks left open that are made again in each part after them, take all of a page's steps. */
export const WHY_NOT: Record<RanOutOf, string> = {
  steps: 'its tags, left open or deep inside each other, make too much to go through.',
  clock: 'its markup takes too long to go through.',
  depth: 'its markup goes too deep.',
};

function disarmed(html: string, o: DisarmOptions): { page: string } | { why: string } {
  if (tooManyTags(html, o.maxTags)) return { why: 'it has too many tags.' };
  const page = untilStable(html, o);
  return page === null ? { why: 'its markup keeps changing.' } : { page };
}
