// React Router's `<Route path="about" element={...}>` elements, read from source text and never run. Only the Route
// tags are followed (open, self-closing, close), so whatever is around them (Routes, a provider, plain markup) is
// stepped over.

import { stringAt, unitEnd } from './jsLiteral.ts';
import type { RouteNode } from './routeTree.ts';

const MAX_TAGS = 2000;
const MAX_DEPTH = 12;

interface Tag {
  path: string | null;
  unreadablePath: boolean;
  index: boolean;
  redirects: boolean;
  selfClosing: boolean;
  /** Just after the tag's `>`. */
  end: number;
}

const isSpace = (c: string | undefined) => c !== undefined && /\s/.test(c);

/** An attribute's value from `at`: its text if it's a plain string (quoted, or alone in braces), and where it ends. */
function attributeValue(src: string, at: number): { text: string | null; raw: string; end: number } {
  if (src[at] === '{') {
    const end = unitEnd(src, at);
    const raw = src.slice(at + 1, end - 1);
    const inner = raw.trim();
    const read = stringAt(inner, 0);
    return {
      text: read && read.end === inner.length ? read.text : null,
      raw,
      end,
    };
  }
  const read = stringAt(src, at);
  if (read) return { text: read.text, raw: read.text, end: read.end };
  return { text: null, raw: '', end: Math.max(unitEnd(src, at), at + 1) };
}

interface Attribute {
  name: string;
  /** What follows the `=`, when something does: the string it is (null when it's code) and its text. */
  value: { text: string | null; raw: string } | null;
  end: number;
}

/** The attribute at `at`, or null when what's there isn't one. */
function readAttribute(src: string, at: number): Attribute | null {
  const name = /^[\w:.-]+/.exec(src.slice(at, at + 80))?.[0];
  if (!name) return null;
  const after = at + name.length;
  if (src[after] !== '=') return { name, value: null, end: after };
  const { text, raw, end } = attributeValue(src, after + 1);
  return { name, value: { text, raw }, end };
}

function applyAttribute(tag: Tag, { name, value }: Attribute): void {
  if (name === 'index') tag.index = true;
  else if (name === 'path') {
    tag.path = value?.text ?? null;
    tag.unreadablePath = value?.text == null;
  } else if (value && /<Navigate\b|\bredirect\s*\(/.test(value.raw)) tag.redirects = true;
}

/** A `<Route` tag from its `<`: its attributes read one by one, with `path` and `index` kept. */
function readTag(src: string, from: number): Tag {
  const tag: Tag = { path: null, unreadablePath: false, index: false, redirects: false, selfClosing: false, end: from };
  let at = from + '<Route'.length;
  while (at < src.length && src[at] !== '>' && !src.startsWith('/>', at)) {
    if (src[at] === '{') at = unitEnd(src, at);
    else {
      const attribute = isSpace(src[at]) ? null : readAttribute(src, at);
      if (attribute) applyAttribute(tag, attribute);
      at = attribute ? attribute.end : at + 1;
    }
  }
  tag.selfClosing = src.startsWith('/>', at);
  tag.end = Math.min(at + (tag.selfClosing ? 2 : 1), src.length);
  return tag;
}

const nodeOf = (tag: Tag): RouteNode => ({
  path: tag.path,
  index: tag.index || undefined,
  unknown: tag.unreadablePath || tag.redirects || undefined,
  children: [],
});

/**
 * The routes the `<Route>` elements in `src` make, nested as they're written. A route whose path isn't a plain string,
 * or whose element redirects, is `unknown`. Unbalanced tags leave what was read so far.
 */
export function readRouteElements(src: string): RouteNode[] {
  const roots: RouteNode[] = [];
  const stack: RouteNode[] = [];
  const pattern = /<Route(?=[\s/>])|<\/Route\s*>/g;
  for (let n = 0, m = pattern.exec(src); m && n < MAX_TAGS; m = pattern.exec(src), n++) {
    if (m[0].startsWith('</')) {
      stack.pop();
      continue;
    }
    const tag = readTag(src, m.index);
    const node = nodeOf(tag);
    (stack[stack.length - 1]?.children ?? roots).push(node);
    pattern.lastIndex = tag.end;
    if (!tag.selfClosing) {
      stack.push(node);
      if (stack.length > MAX_DEPTH) return roots;
    }
  }
  return roots;
}
