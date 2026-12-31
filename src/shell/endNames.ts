// What a line's end is on, in words, for its panel.

import type { Board, ConnectorEnd, FrameModel } from '../model/board.ts';
import { isAttached } from '../model/connectors.ts';
import type { EndBoxes, EndName } from '../model/lineEnds.ts';
import { END_NAMES } from '../model/lineEnds.ts';
import { markedText } from '../model/notes.ts';
import { draftSlug } from '../shared/drafts.ts';
import { isMasked } from '../shared/privacy.ts';
import { EMPTY_NOTE, noteLabel, type OutlineDocs } from './outline.ts';
import { pageName } from './pageName.ts';

const MAX_TEXT = 28;

/** An element by its text, or by its tag when it has none: `“Book a time”`, `a button`. */
function elementName(text: string, html: string): string {
  const said = isMasked(text) ? '' : text.trim().replace(/\s+/g, ' ');
  if (said) return `“${said.length > MAX_TEXT ? `${said.slice(0, MAX_TEXT - 1).trimEnd()}…` : said}”`;
  const tag = /^<([\w-]+)/.exec(html)?.[1];
  return tag ? `<${tag}>` : 'An element';
}

export interface EndInfo {
  /** `“Book a time” on /event-types`, `Screen /cards`, `Draft · Order placed`, `A note`. */
  name: string;
  /** It's on an element of a screen's page, and could be put on the whole screen instead. */
  onElement: boolean;
  /** Its element isn't in its screen just now, so it's drawn at the screen's side. */
  lost: boolean;
}

/** A note by its first line, or just `A note` while it says nothing. */
function noteName(text: string): string {
  const first = noteLabel(text);
  return first === EMPTY_NOTE ? 'A note' : `Note “${first}”`;
}

/** A whole screen. A draft's is said once, by this screen's own name before another's, and never by its address. */
function screenName(frame: FrameModel | undefined, frames: FrameModel[]): string {
  if (frame && draftSlug(frame.path) !== null) return pageName(frame.path, [frame, ...frames]);
  return `${frame?.name || 'Screen'} ${frame?.path ?? ''}`.trim();
}

/** What one end is on. `inView` is whether its element's box is known (lineEnds.ts). */
export function endInfo(board: Board, end: ConnectorEnd, inView: boolean, docs: OutlineDocs = {}): EndInfo {
  const plain = (name: string): EndInfo => ({ name, onElement: false, lost: false });
  if (!isAttached(end)) return plain('A point on the board');
  const note = board.notes.find((n) => n.id === end.item);
  // By what it says, so two notes can be told apart.
  if (note) return plain(noteName(markedText(note.runs)));
  const doc = board.docs?.find((d) => d.id === end.item);
  if (doc) return plain(`Document “${docs[doc.slug]?.title.trim() || doc.slug}”`);
  const frame = board.frames.find((f) => f.id === end.item);
  if (!end.element) return plain(screenName(frame, board.frames));
  const { text, html, page } = end.element;
  return { name: `${elementName(text, html)} on ${pageName(page, board.frames)}`, onElement: true, lost: !inView };
}

/** Both ends of a line. */
export const endsInfo = (
  board: Board,
  line: { from: ConnectorEnd; to: ConnectorEnd },
  boxes: EndBoxes,
  docs: OutlineDocs = {},
): Record<EndName, EndInfo> =>
  Object.fromEntries(END_NAMES.map((which) => [which, endInfo(board, line[which], !!boxes[which], docs)])) as Record<
    EndName,
    EndInfo
  >;

/** An end on an element put on its whole screen: the same screen, by whichever side faces the other end. */
export const onWholeScreen = (end: ConnectorEnd): ConnectorEnd => (isAttached(end) ? { item: end.item } : end);
