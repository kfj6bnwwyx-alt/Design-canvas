// A text's line endings, for the parts of the canvas that read a file as lines of LF and write it back as it was: a
// text whose every line ends CR LF (Windows), or some with one and some with the other, is read as LF with the places
// of its carriage returns kept, so what's found in the LF text is found in the file at its own offset. A carriage
// return that doesn't end a line with a line feed is not a line ending the canvas reads: such a text isn't read.

/** Whether the text has a carriage return that isn't followed by a line feed. */
export const hasLoneCr = (text: string): boolean => /\r(?!\n)/.test(text);

/** The text with each CR LF as LF. */
export const withoutCr = (text: string): string => text.replace(/\r\n/g, '\n');

/** The ending a text's lines mostly have: CR LF when more end so than with LF alone, else LF. */
export const mostlyEnds = (text: string): '\r\n' | '\n' =>
  (text.match(/\r\n/g)?.length ?? 0) > (text.match(/(?<!\r)\n/g)?.length ?? 0) ? '\r\n' : '\n';

/** LF text with its line ends written as `ending`. */
export const withEnding = (text: string, ending: '\r\n' | '\n'): string =>
  ending === '\n' ? text : text.replace(/\n/g, ending);

/**
 * Where an offset in the text with each CR LF made LF (`withoutCr`) is in the text itself. Offsets are asked in
 * order or not; each is found by a search of the places carriage returns were taken out.
 */
export function restorer(text: string): (offset: number) => number {
  const gone: number[] = [];
  let removed = 0;
  for (const m of text.matchAll(/\r\n/g)) gone.push(m.index - removed++);
  return (offset) => {
    let lo = 0;
    let hi = gone.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((gone[mid] as number) < offset) lo = mid + 1;
      else hi = mid;
    }
    return offset + lo;
  };
}

/** A text as a text box shows it, which can't tell its line ends apart: every one as LF. */
export const asTyped = (text: string): string => text.replace(/\r\n?/g, '\n');

/**
 * What was typed in a text box (LF ends only) as the file's text: with the ending most of the lines it had before (CR LF
 * for a Windows file), since the box can't show which line had which. A file with LF ends is typed as it is.
 */
export const fromTyped = (typed: string, before: string): string => withEnding(typed, mostlyEnds(before));
