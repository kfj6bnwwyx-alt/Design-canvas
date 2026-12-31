// Whether a component's own file may use it, for telling a change to the component from one to a use of it: the index
// goes by imports (server/components), which a use in the same file has none of. Read as text, and any doubt is a yes.

import { SourceCode } from './components/sourceCode.ts';
import { readSourceFile } from './sourceFile.ts';

/** What names it without using it: `Button.displayName = …`, `export { Button }`, `export default Button`. */
const NO_USE = /\bexport\s*(?:type\s*)?\{[^{}]*\}|\bexport\s+default\s+[\w$]+\s*(?:;|$)/gm;

/** Whether `text` names the component on the lines `line` to `end` anywhere but there. */
export function namesItself(text: string, name: string, line: number, end: number): boolean {
  const source = new SourceCode(text);
  const code = source.code.replace(NO_USE, (all) => ' '.repeat(all.length));
  // A template literal or a pattern may hide code from the reader.
  if (source.unsure.length) return true;
  const word = new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}(?![\\w$])(?!\\s*\\.\\s*displayName\\b)`, 'g');
  return Array.from(code.matchAll(word)).some((m) => {
    const at = source.line(m.index);
    return at < line || at > end;
  });
}

export async function usedInOwnFile(
  root: string,
  { file, name, line, end }: { file: string; name: string; line: number; end: number },
): Promise<boolean> {
  const read = await readSourceFile(root, file);
  return !('text' in read) || namesItself(read.text, name, line, end);
}
