import { isObject } from './guards.ts';

// The notes and lines on the board as Claude reads them (get_board_notes): the
// shell describes them and posts them, the server keeps the latest.

/** One end of a line, by what it's attached to. */
export type BoardEnd =
  | { note: string; side?: string }
  | { screen: string; page: string; side?: string }
  | { point: { x: number; y: number } };

export interface BoardNote {
  id: string;
  /** Bold text is marked **like this**. */
  text: string;
  /** The screen it's laid over, when it is: it's probably about what's there. */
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
  lines: BoardLine[];
}

const short = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const MAX_NAME = 500;

function parseEnd(v: unknown): BoardEnd | null {
  if (!isObject(v)) return null;
  const side = typeof v.side === 'string' ? { side: short(v.side, 10) } : {};
  if (typeof v.note === 'string') return { note: short(v.note, 64), ...side };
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
  return { notes: parsed(d.notes, 500, parseNote), lines: parsed(d.lines, 1000, parseLine) };
}

const parsed = <T>(list: unknown, max: number, parse: (item: unknown) => T | null): T[] =>
  (Array.isArray(list) ? list.slice(0, max) : []).map(parse).filter((item) => item !== null);

function parseNote(n: unknown): BoardNote | null {
  if (!isObject(n) || typeof n.id !== 'string' || typeof n.text !== 'string') return null;
  const over = isObject(n.over) && typeof n.over.screen === 'string' ? n.over : null;
  return {
    id: short(n.id, 64),
    text: short(n.text, 20_000),
    ...(over && { over: { screen: short(over.screen, MAX_NAME), page: short(over.page, 2048) } }),
  };
}

function parseLine(l: unknown): BoardLine | null {
  if (!isObject(l) || typeof l.id !== 'string') return null;
  const from = parseEnd(l.from);
  const to = parseEnd(l.to);
  if (!from || !to) return null;
  const label = short(l.label, 200);
  return { id: short(l.id, 64), from, to, arrow: short(l.arrow, 10), ...(label && { label }) };
}
