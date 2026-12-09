import { isDocSlug, MAX_DOC_TITLE } from './docs.ts';
import { isObject } from './guards.ts';

// The notes, documents and lines on the board as Claude reads them (get_board_notes):
// the shell describes them and posts them, the server keeps the latest.

/** One end of a line, by what it's attached to. */
export type BoardEnd =
  | { note: string; side?: string }
  | { doc: string; side?: string }
  | { screen: string; page: string; side?: string }
  | { point: { x: number; y: number } };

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

export interface BoardLine {
  id: string;
  from: BoardEnd;
  to: BoardEnd;
  label?: string;
  arrow: string;
}

export interface BoardNotes {
  notes: BoardNote[];
  docs: BoardDoc[];
  lines: BoardLine[];
}

const short = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const MAX_NAME = 500;

function parseEnd(v: unknown): BoardEnd | null {
  if (!isObject(v)) return null;
  const side = typeof v.side === 'string' ? { side: short(v.side, 10) } : {};
  if (typeof v.note === 'string') return { note: short(v.note, 64), ...side };
  if (isDocSlug(v.doc)) return { doc: v.doc, ...side };
  if (typeof v.screen === 'string') {
    return { screen: short(v.screen, MAX_NAME), page: short(v.page, 2048), ...side };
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
