// React Router's `<Route path="about" element={...}>` elements, read from source text and never run. Only the Route
// tags are followed (open, self-closing, close), so whatever is around them (Routes, a provider, plain markup) is
// stepped over.

import { stringAt } from './jsLiteral.ts';
import { readJsxTag } from './jsxTag.ts';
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

/** An attribute's value as written from `at`: its text if it's a plain string (quoted, or alone in braces). */
function attributeValue(src: string, at: number, end: number): { text: string | null; raw: string } {
  if (src[at] === '{') {
    const raw = src.slice(at + 1, end - 1);
    const inner = raw.trim();
    const read = stringAt(inner, 0);
    return { text: read && read.end === inner.length ? read.text : null, raw };
  }
  const read = stringAt(src, at);
  return read ? { text: read.text, raw: read.text } : { text: null, raw: '' };
}

function applyAttribute(tag: Tag, name: string, value: { text: string | null; raw: string } | null): void {
  if (name === 'index') tag.index = true;
  else if (name === 'path') {
    tag.path = value?.text ?? null;
    tag.unreadablePath = value?.text == null;
  } else if (value && /<Navigate\b|\bredirect\s*\(/.test(value.raw)) tag.redirects = true;
}

/** A `<Route` tag from its `<`: its attributes read one by one, with `path` and `index` kept. */
function readTag(src: string, from: number): Tag {
  const { parts, selfClosing, end } = readJsxTag(src, from + '<Route'.length);
  const tag: Tag = { path: null, unreadablePath: false, index: false, redirects: false, selfClosing, end };
  for (const part of parts) {
    if (part.spread) continue;
    applyAttribute(tag, part.name, part.value === null ? null : attributeValue(src, part.value, part.end));
  }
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
