// A text's line endings, for the parts of the canvas that read a file as lines of LF and write it back as it was: a
// text whose lines end CR LF (Windows), CR alone (an old Mac) or some of each is read as LF with the places its line
// feeds were taken from kept, so what's found in the LF text is found in the file at its own offset.

export type LineEnd = '\n' | '\r\n' | '\r';

/** The text with every line end as LF. */
export const withoutCr = (text: string): string => text.replace(/\r\n?/g, '\n');

/** The ending a text's lines mostly have; on a tie LF, then CR LF. */
export function mostlyEnds(text: string): LineEnd {
  const count: Record<LineEnd, number> = { '\n': 0, '\r\n': 0, '\r': 0 };
  for (const [end] of text.matchAll(/\r\n|\r|\n/g)) count[end as LineEnd]++;
  const other = count['\r'] > count['\r\n'] ? '\r' : '\r\n';
  return count[other] > count['\n'] ? other : '\n';
}

/** LF text with its line ends written as `ending`. */
export const withEnding = (text: string, ending: LineEnd): string =>
  ending === '\n' ? text : text.replace(/\n/g, ending);

/**
 * Pieces of a text put together with every line end they have: a CR at the end of one and an LF at the start of the next
 * would make one line end of two, so that CR is written as CR LF.
 */
export const joinedEnds = (pieces: string[]): string =>
  pieces.reduce((text, piece) => text + (text.endsWith('\r') && piece.startsWith('\n') ? '\n' : '') + piece, '');

/**
 * Where an offset in the text with every line end made LF (`withoutCr`) is in the text itself. Offsets are asked in
 * order or not; each is found by a search of the places a CR LF became one character (a CR alone already is one).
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
export const asTyped = withoutCr;

/**
 * What was typed in a text box (LF ends only) as the file's text: with the ending most of the lines it had before (CR LF
 * for a Windows file), since the box can't show which line had which. A file with LF ends is typed as it is.
 */
export const fromTyped = (typed: string, before: string): string => withEnding(typed, mostlyEnds(before));
