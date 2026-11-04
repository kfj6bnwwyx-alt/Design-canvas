import { type DefaultTreeAdapterMap, parse, serialize } from 'parse5';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];

/** All a draft needs a `<link>` for. The rest fetch something, and `prerender` does so past every policy. */
const LINK_TYPES = new Set(['stylesheet', 'icon']);

const isElement = (node: Node): node is Element => 'attrs' in node;

function turnOff(el: Element, name: string): void {
  for (const attr of el.attrs) if (attr.name === name) attr.name = `data-off-${name}`;
}

function disarm(el: Element): void {
  if (el.tagName === 'meta') turnOff(el, 'http-equiv');
  if (el.tagName !== 'link') return;
  const rel = el.attrs.find((a) => a.name === 'rel')?.value ?? '';
  const types = rel.toLowerCase().split(/\s+/).filter(Boolean);
  if (types.some((t) => !LINK_TYPES.has(t))) turnOff(el, 'rel');
}

function walk(node: Node): void {
  if (isElement(node)) disarm(node);
  if ('childNodes' in node) node.childNodes.forEach(walk);
  if ('content' in node) walk(node.content);
}

function pass(html: string): string {
  const doc = parse(html);
  walk(doc);
  return serialize(doc);
}

const NOT_STABLE = '<!doctype html><title>Draft</title><p>This draft couldn’t be shown safely.</p>';

/**
 * A draft with nothing left in it that sends its page elsewhere or fetches on its own: `<meta http-equiv>`, since
 * `allow-scripts` lifts the sandbox's block on a refresh, and `<link>`s like `prerender`, which no policy stops.
 * It goes by the parsed page, as the browser will see it, since entities and stray quotes fool anything less. Markup
 * can parse differently once written back out, so this runs until nothing changes: what's sent is then what was checked.
 */
export function disarmedDraft(html: string): string {
  let out = pass(html);
  for (let i = 0; i < 3; i++) {
    const again = pass(out);
    if (again === out) return out;
    out = again;
  }
  return NOT_STABLE;
}
