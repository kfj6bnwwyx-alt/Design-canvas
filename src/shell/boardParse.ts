// The board as it's saved, and reading it back: it may be corrupt, edited by hand or from an older version.

import { isPath } from '../shared/paths.ts';
import {
  type Board,
  CONNECTOR_ARROWS,
  type Connector,
  type ConnectorEnd,
  clampFrameHeight,
  type FrameModel,
  MAX_FRAME_NAME,
  MAX_LINE_LABEL,
  MAX_VARIANT_NAME,
  type Note,
  SIDES,
} from './board.ts';
import { parseRuns } from './notes.ts';
import { deviceByName } from './viewport.ts';

/** Bumped when the saved shape changes; `parseBoard` reads this and the unversioned shape before it. */
export const BOARD_VERSION = 2;

/** Older boards still read: version 1 and the unversioned shape had sticky notes, now read as notes. */
const OLD_VERSIONS: unknown[] = [undefined, 1];

// Limits on anything read back from storage (or, later, a synced board).
export const MAX_SAVED = 1_000_000;
const MAX_COORD = 1_000_000;
const MAX_FRAMES = 50;
const MAX_NOTES = 500;
const MAX_CONNECTORS = 1000;
const ID = /^[\w-]{1,64}$/;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const coord = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_COORD;
const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Each thing on a board has its own id: this takes one if it's valid and not used yet. */
const uniqueIds = () => {
  const seen = new Set<string>();
  const take = (id: unknown): id is string => {
    if (typeof id !== 'string' || !ID.test(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  };
  return { take, seen };
};
type Ids = ReturnType<typeof uniqueIds>;

function parseFrame(f: unknown, ids: Ids): FrameModel | null {
  if (!isObject(f) || !coord(f.x) || !coord(f.y) || !isPath(f.path) || !ids.take(f.id)) return null;
  // A device that no longer exists falls back to the default, as deviceByName does.
  const frame: FrameModel = { id: f.id, path: f.path, device: deviceByName(String(f.device)).name, x: f.x, y: f.y };
  const name = text(f.name, MAX_FRAME_NAME);
  if (name) frame.name = name;
  if (f.ready === true) frame.ready = true;
  if (typeof f.height === 'number' && Number.isFinite(f.height)) frame.height = clampFrameHeight(f.height);
  const v = f.variant;
  // A name cleared to retype it stays a variant.
  if (isObject(v) && typeof v.of === 'string' && ID.test(v.of)) {
    frame.variant = { name: text(v.name, MAX_VARIANT_NAME) || 'Variant', of: v.of };
  }
  if (typeof f.optionOf === 'string' && ID.test(f.optionOf)) frame.optionOf = f.optionOf;
  return frame;
}

function parseNote(n: unknown, ids: Ids): Note | null {
  if (!isObject(n) || !coord(n.x) || !coord(n.y) || !ids.take(n.id)) return null;
  return { id: n.id, x: n.x, y: n.y, runs: parseRuns(n.runs), ...(n.hiddenFromAI === true && { hiddenFromAI: true }) };
}

/** Sticky notes were replaced by notes; a saved one keeps its place and text. */
function parseSticky(s: unknown, ids: Ids): Note | null {
  if (!isObject(s) || !coord(s.x) || !coord(s.y) || typeof s.text !== 'string' || !ids.take(s.id)) return null;
  return { id: s.id, x: s.x, y: s.y, runs: parseRuns([{ text: s.text }]) };
}

/** One end of a line: a line to something gone goes too. */
function parseEnd(v: unknown, things: Set<string>): ConnectorEnd | null {
  if (!isObject(v)) return null;
  if (typeof v.item === 'string') {
    const side = SIDES.find((s) => s === v.side);
    return things.has(v.item) ? { item: v.item, ...(side && { side }) } : null;
  }
  return coord(v.x) && coord(v.y) ? { x: v.x, y: v.y } : null;
}

function parseConnector(c: unknown, things: Set<string>, ids: Ids): Connector | null {
  if (!isObject(c)) return null;
  const from = parseEnd(c.from, things);
  const to = parseEnd(c.to, things);
  if (!from || !to || !ids.take(c.id)) return null;
  const arrow = CONNECTOR_ARROWS.find((a) => a === c.arrow) ?? 'end';
  const label = typeof c.label === 'string' ? c.label.slice(0, MAX_LINE_LABEL) : '';
  return { id: c.id, from, to, arrow, dash: c.dash === true, ...(label && { label }) };
}

/** Those of a saved list that read, up to a limit. */
function readUpTo<T>(items: unknown[], max: number, read: (item: unknown) => T | null): T[] {
  const out: T[] = [];
  for (const item of items) {
    if (out.length === max) break;
    const value = read(item);
    if (value) out.push(value);
  }
  return out;
}

/**
 * A board from untrusted JSON: a saved layout that may be corrupt, edited by
 * hand or written by an older version. Invalid frames and stickies are dropped
 * one by one; null when nothing usable is left or the version is unknown.
 */
export function parseBoard(data: unknown): Board | null {
  if (!isObject(data)) return null;
  if (data.version !== BOARD_VERSION && !OLD_VERSIONS.includes(data.version)) return null;
  const ids = uniqueIds();
  const frames = readUpTo(listOf(data.frames), MAX_FRAMES, (f) => parseFrame(f, ids));
  if (!frames.length) return null;
  const notes = readUpTo(listOf(data.notes), MAX_NOTES, (n) => parseNote(n, ids));
  const room = MAX_NOTES - notes.length;
  notes.push(...readUpTo(listOf(data.stickies), room, (s) => parseSticky(s, ids)));
  // Ids so far are the things a line can attach to.
  const things = new Set(ids.seen);
  const connectors = readUpTo(listOf(data.connectors), MAX_CONNECTORS, (c) => parseConnector(c, things, ids));
  return { frames, notes, connectors };
}

/** The board as saved: what's compared to tell whether it changed, and what's sent to the server. */
export function boardText(board: Board): string {
  return JSON.stringify({ version: BOARD_VERSION, ...board });
}
