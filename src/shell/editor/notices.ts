// What the formatted editor tells the person about their text being saved.

const MARK_NAMES: Record<string, string> = {
  bold: 'Bold',
  italic: 'Italic',
  strike: 'Strikethrough',
  code: 'Code formatting',
  link: 'A link',
};

/** What's said of each change that isn't a mark taken off (`fixName`, and `coded`), in this order. */
const SAID: Record<string, string> = {
  coded:
    'Markdown can’t hold formatting up against that letter, so the letter was written as HTML in the file (&#116; for t). It reads as the same letter.',
  cell: 'A table cell holds one line in Markdown, so its lines were joined.',
  html: 'HTML with a | in it can’t be in a table cell, so it’s now plain text.',
  piece: 'A piece kept as written that Markdown can’t hold in its place is now plain text.',
  apart: 'A space was put after a reference, which would have been read together with what follows it.',
  flat: 'A block Markdown couldn’t hold as it was is now plain text.',
};

/** Names in a sentence: "Bold", "Bold and italic", "Bold, italic and code formatting". */
function listed(names: string[]): string {
  const words = names.map((n, i) => (i ? n.charAt(0).toLowerCase() + n.slice(1) : n));
  return words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}

/**
 * The notice for what was changed so the text could be saved (`fixes.ts`): which formatting was taken off, a table
 * cell made one line, a letter written as HTML, and that what's shown now is what was saved.
 */
export function droppedNotice(changes: string[]): string {
  const marks = [...new Set(changes.filter((c) => !(c in SAID)))].map((m) => MARK_NAMES[m] ?? m);
  const said: string[] = [];
  if (marks.length) {
    said.push(
      `${listed(marks)} ${marks.length > 1 ? 'were' : 'was'} taken off where Markdown can’t hold it (next to punctuation or code).`,
    );
  }
  for (const [change, sentence] of Object.entries(SAID)) if (changes.includes(change)) said.push(sentence);
  return `${said.join(' ')} What you see is what’s saved.`;
}

/** Asked before leaving the formatted text when its last change couldn't be written (`DocDraft.stuck`). */
export const STUCK_CONFIRM =
  'Your last change couldn’t be saved as Markdown, so leaving the formatted text loses it. Leave anyway?';
