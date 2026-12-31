// The board as it's saved, and reading it back: it may be corrupt, edited by hand or from an older version.

import { parseOptionFacts } from '../shared/componentOptions.ts';
import { isDocSlug } from '../shared/docs.ts';
import { parseElementRef } from '../shared/elementRef.ts';
import { isObject } from '../shared/guards.ts';
import { isId } from '../shared/ids.ts';
import { isPath } from '../shared/paths.ts';
import { MAX_SCREENS } from '../shared/proposal.ts';
import {
  type Board,
  CONNECTOR_ARROWS,
  type Connector,
  type ConnectorEnd,
  clampDocWidth,
  clampFrameHeight,
  DOC_WIDTH,
  type Doc,
  type FrameModel,
  type Heading,
  MAX_FRAME_NAME,
  MAX_LINE_LABEL,
  MAX_VARIANT_NAME,
  type Note,
  SIDES,
} from './board.ts';
import { DEFAULT_HEADING_SIZE, isHeadingSize, MAX_HEADING_SUB, MAX_HEADING_TEXT, oneLine } from './headings.ts';
import { parseRuns } from './notes.ts';
import { deviceByName } from './viewport.ts';

/** Bumped when the saved shape changes; `parseBoard` reads this and the unversioned shape before it. */
export const BOARD_VERSION = 2;

/** Older boards still read: version 1 and the unversioned shape had sticky notes, now read as notes. */
const OLD_VERSIONS: unknown[] = [undefined, 1];

/** Whether a saved board says a version this canvas reads: a newer canvas's file doesn't, and isn't ours to replace. */
export const isReadableVersion = (version: unknown): boolean =>
  version === BOARD_VERSION || OLD_VERSIONS.includes(version);

// Limits on anything read back from storage (or, later, a synced board).
export const MAX_SAVED = 1_000_000;
/** How far from the origin anything on a saved board can be: what's further is dropped as it's read. */
export const MAX_COORD = 1_000_000;
export const MAX_NOTES = 500;
const MAX_CONNECTORS = 1000;
/** The most document cards a board keeps: a saved board with more drops the rest as it's read. */
export const MAX_BOARD_DOCS = 200;
/** The most headings a board keeps. */
export const MAX_HEADINGS = 200;

const coord = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_COORD;
const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Each thing on a board has its own id: this takes one if it's valid and not used yet. */
const uniqueIds = () => {
  const seen = new Set<string>();
  const take = (id: unknown): id is string => {
    if (!isId(id) || seen.has(id)) return false;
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
  if (isObject(v) && isId(v.of)) {
    frame.variant = { name: text(v.name, MAX_VARIANT_NAME) || 'Variant', of: v.of };
  }
  if (isId(f.optionOf)) frame.optionOf = f.optionOf;
  if (isId(f.sizeSet)) frame.sizeSet = f.sizeSet;
  return Object.assign(frame, parseOptionFacts(f));
}

/** One screen, note or heading read as a saved board's are, for a paste that came from another tab (clipTransfer.ts). */
export const readFrame = (f: unknown): FrameModel | null => parseFrame(f, uniqueIds());
export const readNote = (n: unknown): Note | null => parseNote(n, uniqueIds());

/** A size set of one screen is no set: what's left after the others were deleted, or a hand-edited file. */
function withoutLoneSets(frames: FrameModel[]): FrameModel[] {
  const counts = new Map<string, number>();
  for (const f of frames) if (f.sizeSet) counts.set(f.sizeSet, (counts.get(f.sizeSet) ?? 0) + 1);
  return frames.map((f) => {
    if (!f.sizeSet || (counts.get(f.sizeSet) ?? 0) > 1) return f;
    const { sizeSet: _, ...rest } = f;
    return rest;
  });
}

function parseNote(n: unknown, ids: Ids): Note | null {
  if (!isObject(n) || !coord(n.x) || !coord(n.y) || !ids.take(n.id)) return null;
  return { id: n.id, x: n.x, y: n.y, runs: parseRuns(n.runs), ...(n.hiddenFromAI === true && { hiddenFromAI: true }) };
}

/**
 * A document's card. The same file can't be on the board twice: a second card for it is dropped, but if it hid the
 * document from AI the one kept does, since the server hides a document when any card for it says so.
 */
function parseDocCard(d: unknown, ids: Ids, slugs: Map<string, Doc>): Doc | null {
  if (!isObject(d) || !coord(d.x) || !coord(d.y) || !isDocSlug(d.slug)) return null;
  const kept = slugs.get(d.slug);
  if (kept) {
    if (d.hiddenFromAI === true) kept.hiddenFromAI = true;
    return null;
  }
  if (!ids.take(d.id)) return null;
  const width = typeof d.width === 'number' && Number.isFinite(d.width) ? clampDocWidth(d.width) : DOC_WIDTH.default;
  const card: Doc = {
    id: d.id,
    x: d.x,
    y: d.y,
    slug: d.slug,
    width,
    ...(d.hiddenFromAI === true && { hiddenFromAI: true }),
  };
  slugs.set(d.slug, card);
  return card;
}

/** A heading with no text says nothing and is dropped; a size that isn't one of the three is the middle one. */
function parseHeading(h: unknown, ids: Ids): Heading | null {
  if (!isObject(h) || !coord(h.x) || !coord(h.y)) return null;
  const label = oneLine(h.text, MAX_HEADING_TEXT);
  if (!label || !ids.take(h.id)) return null;
  const sub = oneLine(h.sub, MAX_HEADING_SUB);
  return {
    id: h.id,
    x: h.x,
    y: h.y,
    text: label,
    ...(sub && { sub }),
    size: isHeadingSize(h.size) ? h.size : DEFAULT_HEADING_SIZE,
    ...(h.align === 'right' && { align: 'right' as const }),
  };
}

export const readHeading = (h: unknown): Heading | null => parseHeading(h, uniqueIds());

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
    // An element that doesn't read leaves the end on its screen.
    const element = parseElementRef(v.element);
    return things.has(v.item) ? { item: v.item, ...(side && { side }), ...(element && { element }) } : null;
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
  if (!isReadableVersion(data.version)) return null;
  const ids = uniqueIds();
  const frames = withoutLoneSets(readUpTo(listOf(data.frames), MAX_SCREENS, (f) => parseFrame(f, ids)));
  if (!frames.length) return null;
  const notes = readUpTo(listOf(data.notes), MAX_NOTES, (n) => parseNote(n, ids));
  const room = MAX_NOTES - notes.length;
  notes.push(...readUpTo(listOf(data.stickies), room, (s) => parseSticky(s, ids)));
  const slugs = new Map<string, Doc>();
  const docs = readUpTo(listOf(data.docs), MAX_BOARD_DOCS, (d) => parseDocCard(d, ids, slugs));
  // Ids so far are the things a line can attach to.
  const things = new Set(ids.seen);
  const connectors = readUpTo(listOf(data.connectors), MAX_CONNECTORS, (c) => parseConnector(c, things, ids));
  // Headings are read last: no line ends on one, so a line to an id that is a heading's reads as to nothing.
  const headings = readUpTo(listOf(data.headings), MAX_HEADINGS, (h) => parseHeading(h, ids));
  return { frames, notes, ...(docs.length && { docs }), ...(headings.length && { headings }), connectors };
}

/** The board as saved: what's compared to tell whether it changed, and what's sent to the server. */
export function boardText(board: Board): string {
  return JSON.stringify({ version: BOARD_VERSION, ...board });
}
