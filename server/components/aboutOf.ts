// The comment straight above a component in code, as its description. A licence, a lint directive and what follows the
// first `@tag` are no description, nor is code that was commented out.

const MAX_ABOUT = 300;
const MAX_LINES = 40;
const NOT_ABOUT = /copyright|licen[cs]e|SPDX|^\s*(eslint|biome-|prettier-|@ts-|ts-)/i;

/** Code left in a comment: a declaration, a statement's end or a tag. */
const CODE =
  /^\s*(export|import|const|let|var|function|return|type|interface|class|if|for)\b.*[({=;]|[;{]\s*$|^\s*[\])}]+\s*$|^\s*<\/?[A-Za-z][^>]*>/;

const isComment = (line: string) => /^\s*\/\//.test(line);

/** The lines of the comment that ends on the line before `line` (from 1), without their marks. */
function commentAbove(lines: string[], line: number): string[] {
  const end = line - 2;
  if (end < 0) return [];
  const least = Math.max(0, end - MAX_LINES);
  if (isComment(lines[end])) {
    let at = end;
    while (at > least && isComment(lines[at - 1])) at--;
    return lines.slice(at, end + 1).map((l) => l.replace(/^\s*\/\/+/, ''));
  }
  if (!/\*\/\s*$/.test(lines[end])) return [];
  let at = end;
  while (at > least && !lines[at].includes('/*')) at--;
  // Only a comment that has its lines to itself is about what is under it.
  if (!/^\s*\/\*/.test(lines[at])) return [];
  return lines.slice(at, end + 1).map((l) => l.replace(/^\s*(\/\*+|\*(?!\/))?/, '').replace(/\*\/\s*$/, ''));
}

export function aboutOf(text: string, line: number): string | null {
  const lines = commentAbove(text.split(/\r\n|\r|\n/), line);
  const tagged = lines.findIndex((l) => /^\s*@\w/.test(l));
  const kept = tagged < 0 ? lines : lines.slice(0, tagged);
  if (kept.some((l) => NOT_ABOUT.test(l) || CODE.test(l))) return null;
  const said = kept.join(' ').replace(/\s+/g, ' ').trim();
  return said ? said.slice(0, MAX_ABOUT) : null;
}
