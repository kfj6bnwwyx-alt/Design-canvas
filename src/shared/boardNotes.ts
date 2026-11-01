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

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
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
  const notes: BoardNote[] = [];
  for (const n of Array.isArray(d.notes) ? d.notes.slice(0, 500) : []) {
    if (!isObject(n) || typeof n.id !== 'string' || typeof n.text !== 'string') continue;
    const over = isObject(n.over) && typeof n.over.screen === 'string' ? n.over : null;
    notes.push({
      id: short(n.id, 64),
      text: short(n.text, 20_000),
      ...(over && { over: { screen: short(over.screen, MAX_NAME), page: short(over.page, 2048) } }),
    });
  }
  const lines: BoardLine[] = [];
  for (const l of Array.isArray(d.lines) ? d.lines.slice(0, 1000) : []) {
    if (!isObject(l) || typeof l.id !== 'string') continue;
    const from = parseEnd(l.from);
    const to = parseEnd(l.to);
    if (!from || !to) continue;
    const label = short(l.label, 200);
    lines.push({ id: short(l.id, 64), from, to, arrow: short(l.arrow, 10), ...(label && { label }) });
  }
  return { notes, lines };
}
