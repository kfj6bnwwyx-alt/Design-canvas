import { isDocSlug, MAX_DOC_TITLE } from './docs.ts';
import { MAX_SELECTOR } from './elementRef.ts';
import { isObject } from './guards.ts';
import { parseRecordedUnder, type RecordedUnder } from './privateSelectors.ts';

// The notes, documents and lines on the board as Claude reads them (get_board_notes):
// the shell describes them and posts them, the server keeps the latest.

/** One end of a line, by what it's attached to. */
export type BoardEnd =
  | { note: string; side?: string }
  | { doc: string; side?: string }
  | { screen: string; page: string; side?: string; element?: EndElement }
  | { point: { x: number; y: number } };

/** The element in a screen's page that a line's end is on: where it starts from, or what it points at. */
interface EndElement extends RecordedUnder {
  selector: string;
  text: string;
}

export interface BoardNote {
  id: string;
  /** Bold text is marked **like this**. */
  text: string;
  /** The screen it's laid over, when it is: it's probably about what's there. */
  over?: { screen: string; page: string };
}

/** A document's card: its title and where it sits, not its text, which Claude reads with read_doc. */
export interface BoardDoc {
  id: string;
  slug: string;
  title: string;
  /** The screen it's laid over, when it is. */
  over?: { screen: string; page: string };
}

/** A heading: a label for a row or region, by what it says and the screen it's laid over, when it is. */
export interface BoardHeading {
  id: string;
  text: string;
  sub?: string;
  over?: { screen: string; page: string };
}

interface BoardLine {
  id: string;
  from: BoardEnd;
  to: BoardEnd;
  label?: string;
  arrow: string;
}

export interface BoardNotes {
  notes: BoardNote[];
  docs: BoardDoc[];
  /** Absent from what an older canvas posted. */
  headings?: BoardHeading[];
  lines: BoardLine[];
}

const short = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const MAX_NAME = 500;
/** As much of an element's text as says which one it is. */
export const MAX_END_TEXT = 200;

function parseEndElement(v: unknown): EndElement | null {
  if (!isObject(v) || typeof v.selector !== 'string' || !v.selector) return null;
  return { selector: short(v.selector, MAX_SELECTOR), text: short(v.text, MAX_END_TEXT), ...parseRecordedUnder(v) };
}

function parseEnd(v: unknown): BoardEnd | null {
  if (!isObject(v)) return null;
  const side = typeof v.side === 'string' ? { side: short(v.side, 10) } : {};
  if (typeof v.note === 'string') return { note: short(v.note, 64), ...side };
  if (isDocSlug(v.doc)) return { doc: v.doc, ...side };
  if (typeof v.screen === 'string') {
    const element = parseEndElement(v.element);
    return { screen: short(v.screen, MAX_NAME), page: short(v.page, 2048), ...side, ...(element && { element }) };
  }
  const p = v.point;
  if (isObject(p) && Number.isFinite(p.x) && Number.isFinite(p.y)) {
    return { point: { x: p.x as number, y: p.y as number } };
  }
  return null;
}

/** What the shell posted, from untrusted JSON: whatever isn't one is dropped. */
export function parseBoardNotes(data: unknown): BoardNotes {
  const d = isObject(data) ? data : {};
  return {
    notes: parsed(d.notes, 500, parseNote),
    docs: parsed(d.docs, 200, parseDoc),
    headings: parsed(d.headings, 200, parseHeading),
    lines: parsed(d.lines, 1000, parseLine),
  };
}

const parsed = <T>(list: unknown, max: number, parse: (item: unknown) => T | null): T[] =>
  (Array.isArray(list) ? list.slice(0, max) : []).map(parse).filter((item) => item !== null);

/** The screen something is laid over, if what was sent says one. */
function parseOver(v: unknown): { over?: { screen: string; page: string } } {
  if (!isObject(v) || typeof v.screen !== 'string') return {};
  return { over: { screen: short(v.screen, MAX_NAME), page: short(v.page, 2048) } };
}

function parseNote(n: unknown): BoardNote | null {
  if (!isObject(n) || typeof n.id !== 'string' || typeof n.text !== 'string') return null;
  return { id: short(n.id, 64), text: short(n.text, 20_000), ...parseOver(n.over) };
}

function parseHeading(h: unknown): BoardHeading | null {
  if (!isObject(h) || typeof h.id !== 'string' || typeof h.text !== 'string' || !h.text) return null;
  const sub = short(h.sub, 120);
  return { id: short(h.id, 64), text: short(h.text, 80), ...(sub && { sub }), ...parseOver(h.over) };
}

function parseDoc(d: unknown): BoardDoc | null {
  if (!isObject(d) || typeof d.id !== 'string' || !isDocSlug(d.slug)) return null;
  const title = short(d.title, MAX_DOC_TITLE) || d.slug;
  return { id: short(d.id, 64), slug: d.slug, title, ...parseOver(d.over) };
}

function parseLine(l: unknown): BoardLine | null {
  if (!isObject(l) || typeof l.id !== 'string') return null;
  const from = parseEnd(l.from);
  const to = parseEnd(l.to);
  if (!from || !to) return null;
  const label = short(l.label, 200);
  return { id: short(l.id, 64), from, to, arrow: short(l.arrow, 10), ...(label && { label }) };
}
