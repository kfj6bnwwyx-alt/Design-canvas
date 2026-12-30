// What one option of a type is by its words alone, where no name of the project's own has to be looked up. Its strings
// are blanked (sourceCode.ts).

/** What a component shows as it is given. */
const SLOT = /^(?:React\.)?(ReactNode|ReactElement|ReactPortal|JSX\.Element|Snippet|VNode)\s*(<[^{}]*>)?\s*(\[\s*\])*$/;
const WORD = /^(boolean|true|false|string|number|undefined|null|object|unknown|any|void|symbol|bigint)$/;
/** Names that say what a value is, and that it isn't something to show. */
const THING =
  /^(React\.)?(CSSProperties|Ref|RefObject|Key|Date|RegExp|URL|File|Blob)(?![\w$])|^[\w$.]*(Handler|Ref)\s*(<|$)/;
/** Names that say what a value is, whatever is in it. */
const MAKER = /^(React\.)?(ElementType|ComponentType|Function|Array|ReadonlyArray|Record|Promise|Set|Map)(?![\w$])/;
/** `Props['size']`, which is whatever that is. A list ends in empty brackets, and a tuple is all there is. */
function isIndexed(word: string): boolean {
  if (!word.endsWith(']')) return false;
  let depth = 0;
  for (let at = word.length - 1; at > 0; at--) {
    if (word[at] === ']') depth++;
    else if (word[at] === '[' && --depth === 0) return word.slice(at + 1, -1).trim() !== '';
  }
  return false;
}

export const isSlotOption = (word: string): boolean => SLOT.test(word);

/** Whether a word says all there is to know of it: that it is none of the kinds a designer chooses from. */
export function isKnownOption(word: string): boolean {
  if (isIndexed(word) || /(?<![\w$])(extends|infer|keyof|typeof)(?![\w$])/.test(word)) return false;
  return WORD.test(word) || THING.test(word) || MAKER.test(word) || /^[{[(]/.test(word) || /\[\s*\]$/.test(word);
}

/** `{ a: string; b?: number }`: nothing in it is an element. */
const isPlainObject = (word: string): boolean =>
  /^\{.*\}$/s.test(word) &&
  word
    .slice(1, -1)
    .split(/[;,\n]/)
    .every((member) => !member.trim() || /:\s*(string|number|boolean)\s*$/.test(member));

/** Whether a value of this may be put on the page by the component: an element, a list of them or what makes one. */
export function holds(word: string): boolean {
  if (isPlainObject(word)) return false;
  if (/^[{[(]/.test(word)) return !/=>\s*(void|boolean|string|number)$/.test(word);
  if (/^(string|number|boolean)\s*(\[\s*\])+$/.test(word)) return false;
  return !THING.test(word) && (!WORD.test(word) || /^(object|unknown|any)$/.test(word));
}
