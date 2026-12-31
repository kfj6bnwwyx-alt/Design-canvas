// Whether the text of one file's change says more than that: a patch can move, delete or add files by lines of its own,
// and the tool it goes to may do what they say.

/**
 * Lines that name a file or say what becomes of one, in the patches Codex and git write. A draft that has such a line in
 * its own words is asked about too, which costs a click.
 */
const FILE_LINE =
  /^\s*(?:\*\*\* (?:Begin Patch|Update File|Add File|Delete File|Move to|Rename)|diff --(?:git|cc|combined) |(?:rename|copy) (?:from|to) |(?:new|deleted) file mode |(?:old|new) mode |similarity index |Binary files |GIT binary patch|Moved to: )/;

const linesOf = (text: string) => text.split(/\r\n?|[\n\u2028\u2029]/);

const isFileHeader = (line: string, next = '') => line.startsWith('--- ') && next.startsWith('+++ ');

/** Whether a text has a line of a patch that is about a file, and so could be about another. */
export function namesFiles(text: string): boolean {
  const lines = linesOf(text);
  return lines.some((line, i) => FILE_LINE.test(line) || isFileHeader(line, lines[i + 1]));
}

/** Whether a text is the changed lines of one file and nothing else. An empty one shows no change. */
export const isPlainDiff = (text: string): boolean =>
  text !== '' && !namesFiles(text) && linesOf(text).every((line) => line === '' || /^[ +\-@\\]/.test(line));
