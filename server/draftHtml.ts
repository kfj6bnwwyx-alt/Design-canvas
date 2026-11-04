import { type DefaultTreeAdapterMap, parse, serialize } from 'parse5';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];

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

const NOT_SHOWN = (why: string) => `<!doctype html><title>Draft</title><p>This draft couldn’t be shown: ${why}</p>`;

function tooManyTags(html: string): boolean {
  let tags = 0;
  for (let at = html.indexOf('<'); at !== -1; at = html.indexOf('<', at + 1)) {
    if (++tags > MAX_TAGS) return true;
  }
  return false;
}

/** Markup can parse differently once written back out, so this runs until nothing changes. */
function untilStable(html: string): string | null {
  let out = pass(html);
  for (let i = 0; i < 3; i++) {
    const again = pass(out);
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
 */
export function disarmedDraft(html: string): string {
  if (tooManyTags(html)) return NOT_SHOWN('it has too many tags.');
  try {
    return untilStable(html) ?? NOT_SHOWN('its markup keeps changing.');
  } catch {
    return NOT_SHOWN('its markup goes too deep.'); // The parser and writer recurse, so a deep enough page runs out of stack.
  }
}
