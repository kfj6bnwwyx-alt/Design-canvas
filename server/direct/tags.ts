// Where an attribute sits in a file's text: the tag it is on, whether that is in a comment, and what the tag holds first.
// Read from the text round it, with no parser (SPEC.md section 6b). Pure.

/** The longest tag, and comment, looked through, and the most `<` tried as the tag's start. */
const MAX_BACK = 20_000;
const MAX_OPENINGS = 50;

/** The end of the string that starts at `i`: just past its closing quote. A template's values can hold quotes too. */
export function pastString(text: string, i: number, end: number): number {
  let at = i + 1;
  while (at < end && text[at] !== text[i]) {
    if (text[i] === '`' && text.startsWith('${', at)) at = pastBraces(text, at + 1, end);
    else at += text[at] === '\\' ? 2 : 1;
  }
  return at + 1;
}

/** The end of the braces that open at `i`, whatever is in them. */
export function pastBraces(text: string, i: number, end: number): number {
  let depth = 0;
  let at = i;
  while (at < end) {
    const ch = text[at];
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    if (depth === 0) return at + 1;
    at = `"'\``.includes(ch) ? pastString(text, at, end) : at + 1;
  }
  return end + 1;
}

/** Whether the attributes that start at `from` go on, one after another, to one that starts at `to`. */
function reaches(text: string, from: number, to: number): boolean {
  let at = from;
  while (at < to) {
    const ch = text[at];
    // The tag ended, or this is no tag: a comparison in a script, or a type.
    if ('<>;,&|+'.includes(ch)) return false;
    if (ch === '{') at = pastBraces(text, at, to);
    else at = ch === '"' || ch === "'" ? pastString(text, at, to) : at + 1;
  }
  return at === to;
}

/** A tag as it is opened: where its `<` is, its name, and where that ends. */
interface OpenTag {
  start: number;
  name: string;
  end: number;
}

/** The tag an attribute that starts at `at` is on, or null if it can't be told to be on one. */
export function tagRound(text: string, at: number): OpenTag | null {
  const start = Math.max(0, at - MAX_BACK);
  const before = text.slice(start, at);
  let open = before.lastIndexOf('<');
  for (let n = 0; open >= 0 && n < MAX_OPENINGS; n++) {
    const name = /^<([A-Za-z][\w.:-]*)/.exec(before.slice(open, open + 200));
    if (name && reaches(before, open + name[0].length, before.length)) {
      return { start: start + open, name: name[1], end: start + open + name[0].length };
    }
    open = open > 0 ? before.lastIndexOf('<', open - 1) : -1;
  }
  return null;
}

/** Whether `at` looks to be in a comment. `accept="image/*"` before it makes it look so too, which only refuses more. */
export function isCommented(text: string, at: number): boolean {
  const before = text.slice(Math.max(0, at - MAX_BACK), at);
  const line = before.slice(before.lastIndexOf('\n') + 1);
  return (
    before.lastIndexOf('<!--') > before.lastIndexOf('-->') ||
    before.lastIndexOf('/*') > before.lastIndexOf('*/') ||
    /^\s*\/\//.test(line)
  );
}

/** An HTML tag's name, as against a component's (`Card`, `motion.div`), which renders what it likes. */
const HTML_TAG = /^[a-z][a-z0-9-]*$/;

/** The tag an element's markup starts with, or null. */
export const ownTag = (html: string): string | null => /^\s*<([a-z][\w.-]*)/i.exec(html)?.[1].toLowerCase() ?? null;

/** Whether a tag in the source can be what the page shows as `own`. */
export const fitsTag = (tag: string, own: string | null): boolean =>
  own !== null && (!HTML_TAG.test(tag) || tag === own);

/** Where what a tag holds starts: just past the `>` of one whose name ends at `from`. Null for one that holds nothing. */
export function contentStart(text: string, from: number): number | null {
  const end = Math.min(text.length, from + MAX_BACK);
  let at = from;
  while (at < end && text[at] !== '>') {
    const ch = text[at];
    if (ch === '{') at = pastBraces(text, at, end);
    else at = ch === '"' || ch === "'" ? pastString(text, at, end) : at + 1;
  }
  return at < end && text[at - 1] !== '/' ? at + 1 : null;
}
