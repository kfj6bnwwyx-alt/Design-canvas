// What a line's end is on, in words, for its panel.

import type { Board, ConnectorEnd } from './board.ts';
import { isAttached } from './connectors.ts';
import type { EndBoxes, EndName } from './lineEnds.ts';
import { END_NAMES } from './lineEnds.ts';

const MAX_TEXT = 28;

/** An element by its text, or by its tag when it has none: `“Book a time”`, `a button`. */
function elementName(text: string, html: string): string {
  const said = text.trim().replace(/\s+/g, ' ');
  if (said) return `“${said.length > MAX_TEXT ? `${said.slice(0, MAX_TEXT - 1).trimEnd()}…` : said}”`;
  const tag = /^<([\w-]+)/.exec(html)?.[1];
  return tag ? `<${tag}>` : 'An element';
}

export interface EndInfo {
  /** `“Book a time” on /event-types`, `Screen /cards`, `A note`. */
  name: string;
  /** It's on an element of a screen's page, and could be put on the whole screen instead. */
  onElement: boolean;
  /** Its element isn't in its screen just now, so it's drawn at the screen's side. */
  lost: boolean;
}

/** What one end is on. `inView` is whether its element's box is known (lineEnds.ts). */
export function endInfo(board: Board, end: ConnectorEnd, inView: boolean): EndInfo {
  const plain = (name: string): EndInfo => ({ name, onElement: false, lost: false });
  if (!isAttached(end)) return plain('A point on the board');
  if (board.notes.some((n) => n.id === end.item)) return plain('A note');
  if (board.docs?.some((d) => d.id === end.item)) return plain('A document');
  const frame = board.frames.find((f) => f.id === end.item);
  const screen = `${frame?.name || 'Screen'} ${frame?.path ?? ''}`.trim();
  if (!end.element) return plain(screen);
  const { text, html, page } = end.element;
  return { name: `${elementName(text, html)} on ${page}`, onElement: true, lost: !inView };
}

/** Both ends of a line. */
export const endsInfo = (
  board: Board,
  line: { from: ConnectorEnd; to: ConnectorEnd },
  boxes: EndBoxes,
): Record<EndName, EndInfo> =>
  Object.fromEntries(END_NAMES.map((which) => [which, endInfo(board, line[which], !!boxes[which])])) as Record<
    EndName,
    EndInfo
  >;

/** An end on an element put on its whole screen: the same screen, by whichever side faces the other end. */
export const onWholeScreen = (end: ConnectorEnd): ConnectorEnd => (isAttached(end) ? { item: end.item } : end);
