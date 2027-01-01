// The routes a file writes as tags (`<Route path="/orders" element={<Orders />} />`), read as text and never run: what
// each shows, whether others are inside it, and its address where it is written whole.

import { unitEnd } from '../detect/jsLiteral.ts';
import { goesAround, type RouteShown, type RouteValue, shownValue } from './routeValue.ts';
import type { SourceCode } from './sourceCode.ts';

/** `<Route`, a tag of the project's own that ends the same (`<PrivateRoute`), and where either closes. */
const TAGS = /<(\/?)((?:[A-Z][\w$]*\.)?\w*Route)(?=[\s/>])/g;
const ATTRIBUTE = /([\w:.-]+)(\s*=\s*)?/y;
const SHOWS = ['element', 'component', 'Component', 'render', 'lazy', 'children'];

interface OpenTag {
  /** React Router's own, whose `element` is what it says; what another does with it isn't known. */
  known: boolean;
  shown: RouteValue[];
  address: string | null;
  closesItself: boolean;
  /** Just past its `>`. */
  end: number;
  /** Another route is inside it. */
  holds: boolean;
}

/** The attributes of the tag whose name ends at `from`, one after another. */
function readTag(source: SourceCode, name: string, from: number): OpenTag {
  const { code } = source;
  const known = name === 'Route';
  const tag: OpenTag = { known, shown: [], address: null, closesItself: false, end: from, holds: false };
  let at = from;
  while (at < code.length && code[at] !== '>' && code[at] !== '<') {
    if (code.startsWith('/>', at)) tag.closesItself = true;
    ATTRIBUTE.lastIndex = at;
    const m = ATTRIBUTE.exec(code);
    if (!m) at = code[at] === '{' ? unitEnd(code, at) : at + 1;
    else at = m[2] ? pastValue(source, tag, m[1], at + m[0].length) : at + m[0].length;
  }
  tag.end = Math.min(at + 1, code.length);
  return tag;
}

/** Take one attribute whose value starts at `at`, and give where it ends. */
function pastValue(source: SourceCode, tag: OpenTag, name: string, at: number): number {
  const { code } = source;
  const end = unitEnd(code, at);
  if (name === 'path' && /["'`]/.test(code[at])) tag.address = source.string(at);
  if (SHOWS.includes(name) && code[at] === '{') tag.shown.push(shownValue(source, at + 1, end - 1));
  return end;
}

/** What is between a route's tag and the next: `<Route path="/"><Home /></Route>` shows that. */
function takeContent(source: SourceCode, tag: OpenTag, to: number): void {
  if (tag.closesItself || !source.code.slice(tag.end, to).trim()) return;
  const value = shownValue(source, tag.end, to);
  if (value.kind === 'one' || value.kind === 'among') tag.shown.push(value);
}

/** The route tags of a file. */
export function routeTags(source: SourceCode): RouteShown[] {
  const found: OpenTag[] = [];
  const open: OpenTag[] = [];
  let last: OpenTag | null = null;
  TAGS.lastIndex = 0;
  for (let m = TAGS.exec(source.code); m; m = TAGS.exec(source.code)) {
    if (last) takeContent(source, last, m.index);
    last = null;
    if (m[1]) {
      open.pop();
      continue;
    }
    last = readTag(source, m[2], TAGS.lastIndex);
    TAGS.lastIndex = last.end;
    const around = open.at(-1);
    if (around) around.holds = true;
    if (!last.closesItself) open.push(last);
    found.push(last);
  }
  return found.flatMap(({ shown, known, holds, address }) =>
    shown.map((value) => ({ value, alone: known && !holds, around: known ? goesAround(value, holds) : null, address })),
  );
}
