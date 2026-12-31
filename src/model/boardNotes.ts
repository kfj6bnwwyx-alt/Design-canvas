import {
  type BoardDoc,
  type BoardEnd,
  type BoardHeading,
  type BoardNote,
  type BoardNotes,
  MAX_END_TEXT,
} from '../shared/boardNotes.ts';
import type { NamedThing } from '../shared/names.ts';
import { recordedUnder } from '../shared/privateSelectors.ts';
import { type Board, type ConnectorEnd, type Doc, type Heading, NOTE_SIZE, type Note, sizeOf } from './board.ts';
import { isAttached } from './connectors.ts';
import { markedText } from './notes.ts';
import { centerOf } from './shapes.ts';
import type { Size } from './viewport.ts';

type Point = { x: number; y: number };
type Screen = { screen: string; page: string };

/** How far down a document's card its title sits: the part that says what it's about, whatever its height. */
const DOC_TITLE_DROP = 24;

/** The screens on a board by the names people copy, and which one a point is over. */
function screensOf(board: Board, names: NamedThing[], sizes: Record<string, Size>) {
  const screen = (id: string): Screen | null => {
    const frame = board.frames.find((f) => f.id === id);
    if (!frame) return null;
    return { screen: names.find((n) => n.kind === 'screen' && n.frameId === id)?.name ?? frame.path, page: frame.path };
  };
  const under = (c: Point): Screen | null => {
    const frame = board.frames.find((f) => {
      const size = sizeOf(f, sizes);
      return c.x >= f.x && c.x <= f.x + size.width && c.y >= f.y && c.y <= f.y + size.height;
    });
    return frame ? screen(frame.id) : null;
  };
  return { screen, under };
}

const noteOf = (n: Note, under: (c: Point) => Screen | null): BoardNote => {
  const over = under(centerOf({ x: n.x, y: n.y, ...NOTE_SIZE, angle: 0 }));
  return { id: n.id, text: markedText(n.runs), ...(over && { over }) };
};

const headingOf = (h: Heading, under: (c: Point) => Screen | null): BoardHeading => {
  const over = under({ x: h.x, y: h.y });
  return { id: h.id, text: h.text, ...(h.sub && { sub: h.sub }), ...(over && { over }) };
};

const docOf = (d: Doc, title: string, under: (c: Point) => Screen | null): BoardDoc => {
  const over = under({ x: d.x + d.width / 2, y: d.y + DOC_TITLE_DROP });
  return { id: d.id, slug: d.slug, title, ...(over && { over }) };
};

/**
 * The notes, documents and lines as Claude reads them, with screens by the names people copy and documents by their
 * titles (`titles`, by slug; the slug when it isn't known). A note or document hidden from AI stays out, with its lines.
 */
export function boardNotes(
  board: Board,
  names: NamedThing[],
  sizes: Record<string, Size>,
  titles: Record<string, string> = {},
): BoardNotes {
  const { screen, under } = screensOf(board, names, sizes);
  const docs = board.docs ?? [];
  const slugOf = new Map(docs.map((d) => [d.id, d.slug]));
  const end = (e: ConnectorEnd): BoardEnd => {
    if (!isAttached(e)) return { point: { x: e.x, y: e.y } };
    const side = e.side ? { side: e.side } : {};
    const slug = slugOf.get(e.item);
    const on = screen(e.item);
    if (!on) return { ...(slug ? { doc: slug } : { note: e.item }), ...side };
    const { selector, text } = e.element ?? {};
    return {
      ...on,
      ...side,
      ...(selector && {
        element: { selector, text: (text ?? '').slice(0, MAX_END_TEXT), ...recordedUnder(e.element ?? {}) },
      }),
    };
  };
  // A document is hidden if any card for it is, as the server judges it: every card for it then goes, with its lines.
  const hiddenDocs = new Set(docs.filter((d) => d.hiddenFromAI).map((d) => d.slug));
  const docShown = (d: Doc) => !hiddenDocs.has(d.slug);
  const hidden = new Set([
    ...board.notes.filter((n) => n.hiddenFromAI).map((n) => n.id),
    ...docs.filter((d) => !docShown(d)).map((d) => d.id),
  ]);
  const touchesHidden = (e: ConnectorEnd) => isAttached(e) && hidden.has(e.item);
  return {
    notes: board.notes.filter((n) => !n.hiddenFromAI).map((n) => noteOf(n, under)),
    headings: (board.headings ?? []).map((h) => headingOf(h, under)),
    docs: docs.filter(docShown).map((d) => docOf(d, titles[d.slug] || d.slug, under)),
    lines: board.connectors
      .filter((c) => !touchesHidden(c.from) && !touchesHidden(c.to))
      .map((c) => ({
        id: c.id,
        from: end(c.from),
        to: end(c.to),
        arrow: c.arrow,
        ...(c.label && { label: c.label }),
      })),
  };
}
