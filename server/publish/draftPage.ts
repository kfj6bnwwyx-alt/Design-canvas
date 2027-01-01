import { type DefaultTreeAdapterMap, html as html5, serialize, defaultTreeAdapter as tree } from 'parse5';
import { BOARD_ATTRIBUTE, PUBLISHED_INSPECTOR, SAME_SITE } from '../../src/shared/published.ts';
import { disarmedDraft, WHY_NOT } from '../draftHtml.ts';
import { pageShare, parsePage } from '../parsePage.ts';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];
type Attr = { name: string; value: string };

/**
 * What `draftCsp` (server/drafts.ts) gives a draft over HTTP, as far as a `<meta>` can carry it. A static host sends no
 * headers, so this goes in the page. `sandbox` and `frame-ancestors` are ignored in a meta: the viewer sandboxes its
 * frame instead. There's no app to borrow a look from, so the app's origin is gone. `'self'` here is the whole host,
 * which on `someone.github.io` is every site of that account, so the policy is only the second line: the draft's own
 * scripts, handlers and `javascript:` addresses are taken out before the inspector's tag goes in.
 */
export const PUBLISHED_DRAFT_CSP = [
  "default-src 'self' data: blob:",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "frame-src 'none'",
  "object-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

/** First in the head, so it covers everything after it; `disarmedDraft` has already turned off any the draft had. */
const POLICY: Attr[] = [
  { name: 'http-equiv', value: 'Content-Security-Policy' },
  { name: 'content', value: PUBLISHED_DRAFT_CSP },
];
const NO_PREFETCH: Attr[] = [
  { name: 'http-equiv', value: 'x-dns-prefetch-control' },
  { name: 'content', value: 'off' },
];
/** The read-only inspector, beside the board's page: a draft is in `drafts/`, so one folder up. */
const INSPECTOR: Attr[] = [
  { name: 'src', value: `../${PUBLISHED_INSPECTOR}` },
  { name: BOARD_ATTRIBUTE, value: SAME_SITE },
  { name: 'defer', value: '' },
];

const element = (name: string, attrs: Attr[]) =>
  tree.createElement(
    name,
    html5.NS.HTML,
    attrs.map((a) => ({ ...a })),
  );

/** The nodes a published draft's head starts with: the policy, then the inspector's tag. */
const headNodes = () => [element('meta', POLICY), element('meta', NO_PREFETCH), element('script', INSPECTOR)];

const escapeAttr = (v: string) => v.replaceAll('&', '&amp;').replaceAll('"', '&quot;');

/** Published in place of a draft whose page didn't come out as it was checked: its policy and a line, and no script. */
const notShown = (why: string) =>
  `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${escapeAttr(PUBLISHED_DRAFT_CSP)}">` +
  '<title>Draft</title></head><body><p>This draft couldn’t be shown: ' +
  `${why}</p>` +
  '</body></html>';

export const DRAFT_NOT_SHOWN = notShown('its page didn’t come out as it was checked.');

const isElement = (node: Node): node is Element => 'attrs' in node;

function scriptsIn(node: Node, out: Element[] = []): Element[] {
  if (node.nodeName === 'script' && isElement(node)) out.push(node);
  if ('childNodes' in node) for (const child of node.childNodes) scriptsIn(child, out);
  if ('content' in node) scriptsIn(node.content, out);
  return out;
}

/** Exactly these attributes, in this order, on an HTML element of this name. */
const isExactly = (node: Node | undefined, name: string, attrs: Attr[]): boolean =>
  !!node &&
  isElement(node) &&
  node.tagName === name &&
  node.namespaceURI === html5.NS.HTML &&
  node.attrs.length === attrs.length &&
  node.attrs.every((a, i) => a.name === attrs[i].name && a.value === attrs[i].value && !a.prefix && !a.namespace);

/**
 * Whether the page reads as it was checked: written out again, it's the same text, its one script is the inspector's
 * tag in the head, and the head starts with the policy. Anything else means what was checked isn't what would be sent.
 */
export function asChecked(text: string): boolean {
  const doc = parsePage(text);
  if (serialize(doc) !== text) return false;
  const scripts = scriptsIn(doc);
  if (scripts.length !== 1 || !isExactly(scripts[0], 'script', INSPECTOR)) return false;
  const head = scripts[0].parentNode;
  const inHead = !!head && isElement(head) && head.tagName === 'head' && head.namespaceURI === html5.NS.HTML;
  return inHead && isExactly(head.childNodes[0], 'meta', POLICY);
}

/**
 * A draft as published: disarmed as the canvas serves it and with no script left, its protections and the inspector's
 * tag put in the same tree, and checked again as written.
 */
export function publishedDraft(html: string): string {
  const made = pageShare(() => {
    const out = disarmedDraft(html, { scripts: true, publish: true, head: headNodes });
    return asChecked(out) ? out : null;
  });
  if (!made.read) return notShown(WHY_NOT[made.by]);
  return made.value ?? DRAFT_NOT_SHOWN;
}
