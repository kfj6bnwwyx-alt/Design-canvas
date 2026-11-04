// What's on the canvas: screens (frames, each showing a page of the app at a
// device size), notes and the lines connecting them, positioned in world px. Saved per target app in the browser so a layout survives reloads.

import { isPath } from '../shared/paths.ts';
import type { Size } from './camera.ts';
import { type NoteRun, parseRuns } from './notes.ts';
import { type Box, DEFAULT_DEVICE, type Device, deviceByName, LABEL_SPACE } from './viewport.ts';

export interface FrameModel {
  id: string;
  path: string;
  device: string;
  x: number;
  y: number;
  /** What people call it; without one its label shows the device. A variant has its own name below. */
  name?: string;
  /** Its height, when set; the width always comes from `device`, and without this so does the height. */
  height?: number;
  /** Someone signed this screen off for building; Claude reads it through list_screens. */
  ready?: boolean;
  /**
   * Set on a variant (SPEC.md section 8): a copy of frame `of` whose edits stay
   * its own, so versions can be compared side by side before one goes to Claude.
   */
  variant?: { name: string; of: string };
  /** One of several options Claude drew for frame `optionOf`, to pick between (see options.ts). */
  optionOf?: string;
}

export const MAX_VARIANT_NAME = 60;
export const MIN_FRAME_HEIGHT = 200;
export const MAX_FRAME_HEIGHT = 20_000;

/** A height a frame can have: whole pixels, within limits. */
export const clampFrameHeight = (height: number): number =>
  Math.round(Math.min(MAX_FRAME_HEIGHT, Math.max(MIN_FRAME_HEIGHT, height)));

export const MAX_FRAME_NAME = 60;

/** The name a frame's label shows. */
export const frameLabel = (frame: FrameModel): string => frame.variant?.name || frame.name?.trim() || frame.device;

/** The next free default name among `source`'s variants: Variant A, B, C… */
export function nextVariantName(frames: FrameModel[], source: string): string {
  const taken = new Set(frames.filter((f) => f.variant?.of === source).map((f) => f.variant?.name));
  for (let i = 0; i < 26; i++) {
    const name = `Variant ${String.fromCharCode(65 + i)}`;
    if (!taken.has(name)) return name;
  }
  return `Variant ${taken.size + 1}`;
}

/** A note about the work, set apart from the design by its tilt, colour and monospace type. */
export interface Note {
  id: string;
  x: number;
  y: number;
  runs: NoteRun[];
  /** Kept from Claude: get_board_notes leaves it out, and the lines attached to it. */
  hiddenFromAI?: boolean;
}

export const SIDES = ['top', 'right', 'bottom', 'left'] as const;
export type Side = (typeof SIDES)[number];

/**
 * One end of a line: attached to a screen or note (following it) at the middle
 * of one of its sides, or at a free point. With no side, the one facing the other end.
 */
export type ConnectorEnd = { item: string; side?: Side } | { x: number; y: number };

export const CONNECTOR_ARROWS = ['none', 'end', 'both'] as const;
export type ConnectorArrow = (typeof CONNECTOR_ARROWS)[number];

export interface Connector {
  id: string;
  from: ConnectorEnd;
  to: ConnectorEnd;
  arrow: ConnectorArrow;
  dash: boolean;
  label?: string;
}

export const MAX_LINE_LABEL = 200;

export interface Board {
  frames: FrameModel[];
  notes: Note[];
  connectors: Connector[];
}

export type CanvasItem = { kind: 'frame' | 'note' | 'connector'; id: string };

export const FRAME_GAP = 80;
export const NOTE_SIZE = { width: 240, height: 120 };
/** Degrees. */
export const NOTE_ANGLE = -5;

export const newId = (prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 8)}`;

/** Two paths show the same page when they match without their #hash. */
export function samePage(a: string, b: string): boolean {
  return a.split('#')[0] === b.split('#')[0];
}

export function deviceOf(frame: FrameModel): Device {
  return deviceByName(frame.device);
}

/** A fresh board: one screen, on the page the canvas was pointed at (`--target http://localhost:4321/en/`). */
export function defaultBoard(target: string): Board {
  let path = '/';
  try {
    const u = new URL(target);
    if (isPath(u.pathname + u.search)) path = u.pathname + u.search;
  } catch {
    // not a URL: the app's root
  }
  return {
    frames: [{ id: newId('f'), path, device: DEFAULT_DEVICE.name, x: 0, y: 0 }],
    notes: [],
    connectors: [],
  };
}

/** A new frame to the right of everything, top-aligned with the frames. */
export function placeFrame(board: Board, path: string, device: string, sizes: Record<string, Size>): FrameModel {
  const right = Math.max(...board.frames.map((f) => f.x + sizeOf(f, sizes).width), 0);
  const top = board.frames.length ? Math.min(...board.frames.map((f) => f.y)) : 0;
  return { id: newId('f'), path, device, x: board.frames.length ? right + FRAME_GAP : 0, y: top };
}

/** The drawn size: mid-animation sizes win over the device's. */
export function sizeOf(frame: FrameModel, sizes: Record<string, Size>): Size {
  const d = deviceOf(frame);
  return sizes[frame.id] ?? { width: d.width, height: frame.height ?? d.height };
}

/** Line frames up left to right in their current order, top-aligned, evenly spaced. */
export function tidyUp(frames: FrameModel[]): FrameModel[] {
  if (!frames.length) return frames;
  const ordered = [...frames].sort((a, b) => a.x - b.x || a.y - b.y);
  const top = Math.min(...frames.map((f) => f.y));
  let x = ordered[0].x;
  const placed = new Map<string, { x: number; y: number }>();
  for (const f of ordered) {
    placed.set(f.id, { x, y: top });
    x += deviceOf(f).width + FRAME_GAP;
  }
  return frames.map((f) => ({ ...f, ...placed.get(f.id) }));
}

/** World-space box around everything (frame labels included), for zoom to fit. */
export function boundsOf(board: Board, sizes: Record<string, Size>): Box | null {
  const boxes: Box[] = [
    ...board.frames.map((f) => ({ x: f.x, y: f.y - LABEL_SPACE, ...grow(sizeOf(f, sizes)) })),
    ...board.notes.map((n) => ({ x: n.x - NOTE_OVERHANG.x, y: n.y - NOTE_OVERHANG.y, ...NOTE_TILTED })),
    ...board.connectors
      .flatMap((c) => [c.from, c.to])
      .flatMap((e) => ('x' in e ? [{ ...e, width: 0, height: 0 }] : [])),
  ];
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  };
}

const grow = (s: Size) => ({ width: s.width, height: s.height + LABEL_SPACE });

// How far a tilted note reaches beyond its untilted box.
const COS = Math.cos((NOTE_ANGLE * Math.PI) / 180);
const SIN = Math.abs(Math.sin((NOTE_ANGLE * Math.PI) / 180));
const NOTE_TILTED = {
  width: NOTE_SIZE.width * COS + NOTE_SIZE.height * SIN,
  height: NOTE_SIZE.width * SIN + NOTE_SIZE.height * COS,
};
const NOTE_OVERHANG = {
  x: (NOTE_TILTED.width - NOTE_SIZE.width) / 2,
  y: (NOTE_TILTED.height - NOTE_SIZE.height) / 2,
};

const storageKey = (target: string) => `canvas:board:${target}`;

/** Bumped when the saved shape changes; `parseBoard` reads this and the unversioned shape before it. */
export const BOARD_VERSION = 2;

/** Older boards still read: version 1 and the unversioned shape had sticky notes, now read as notes. */
const OLD_VERSIONS: unknown[] = [undefined, 1];

// Limits on anything read back from storage (or, later, a synced board).
const MAX_SAVED = 1_000_000;
const MAX_COORD = 1_000_000;
const MAX_FRAMES = 50;
const MAX_NOTES = 500;
const MAX_CONNECTORS = 1000;
const ID = /^[\w-]{1,64}$/;

/**
 * A board from untrusted JSON: a saved layout that may be corrupt, edited by
 * hand or written by an older version. Invalid frames and stickies are dropped
 * one by one; null when nothing usable is left or the version is unknown.
 */
export function parseBoard(data: unknown): Board | null {
  if (!isObject(data)) return null;
  if (data.version !== BOARD_VERSION && !OLD_VERSIONS.includes(data.version)) return null;
  const seen = new Set<string>();
  const unique = (id: unknown): id is string => {
    if (typeof id !== 'string' || !ID.test(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  };

  const frames: FrameModel[] = [];
  for (const f of Array.isArray(data.frames) ? data.frames : []) {
    if (frames.length === MAX_FRAMES) break;
    if (!isObject(f) || !coord(f.x) || !coord(f.y) || !isPath(f.path) || !unique(f.id)) continue;
    // A device that no longer exists falls back to the default, as deviceByName does.
    const frame: FrameModel = { id: f.id, path: f.path, device: deviceByName(String(f.device)).name, x: f.x, y: f.y };
    const name = typeof f.name === 'string' ? f.name.trim().slice(0, MAX_FRAME_NAME) : '';
    if (name) frame.name = name;
    if (f.ready === true) frame.ready = true;
    if (typeof f.height === 'number' && Number.isFinite(f.height)) frame.height = clampFrameHeight(f.height);
    const v = f.variant;
    if (isObject(v) && typeof v.of === 'string' && ID.test(v.of)) {
      // A name cleared to retype it stays a variant.
      const name = typeof v.name === 'string' ? v.name.trim().slice(0, MAX_VARIANT_NAME) : '';
      frame.variant = { name: name || 'Variant', of: v.of };
    }
    if (typeof f.optionOf === 'string' && ID.test(f.optionOf)) frame.optionOf = f.optionOf;
    frames.push(frame);
  }
  if (!frames.length) return null;

  const notes: Note[] = [];
  for (const n of Array.isArray(data.notes) ? data.notes : []) {
    if (notes.length === MAX_NOTES) break;
    if (!isObject(n) || !coord(n.x) || !coord(n.y) || !unique(n.id)) continue;
    notes.push({
      id: n.id,
      x: n.x,
      y: n.y,
      runs: parseRuns(n.runs),
      ...(n.hiddenFromAI === true && { hiddenFromAI: true }),
    });
  }
  // Sticky notes were replaced by notes; a saved one keeps its place and text.
  for (const s of Array.isArray(data.stickies) ? data.stickies : []) {
    if (notes.length === MAX_NOTES) break;
    if (!isObject(s) || !coord(s.x) || !coord(s.y) || typeof s.text !== 'string' || !unique(s.id)) continue;
    notes.push({ id: s.id, x: s.x, y: s.y, runs: parseRuns([{ text: s.text }]) });
  }

  // Ids so far are the things a line can attach to; a line to something gone goes too.
  const things = new Set(seen);
  const end = (v: unknown): ConnectorEnd | null => {
    if (!isObject(v)) return null;
    if (typeof v.item === 'string') {
      const side = SIDES.find((s) => s === v.side);
      return things.has(v.item) ? { item: v.item, ...(side && { side }) } : null;
    }
    return coord(v.x) && coord(v.y) ? { x: v.x, y: v.y } : null;
  };
  const connectors: Connector[] = [];
  for (const c of Array.isArray(data.connectors) ? data.connectors : []) {
    if (connectors.length === MAX_CONNECTORS) break;
    if (!isObject(c)) continue;
    const from = end(c.from);
    const to = end(c.to);
    if (!from || !to || !unique(c.id)) continue;
    const arrow = CONNECTOR_ARROWS.find((a) => a === c.arrow) ?? 'end';
    const label = typeof c.label === 'string' ? c.label.slice(0, MAX_LINE_LABEL) : '';
    connectors.push({ id: c.id, from, to, arrow, dash: c.dash === true, ...(label && { label }) });
  }
  return { frames, notes, connectors };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const coord = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_COORD;

/** The board as saved: what's compared to tell whether it changed, and what's sent to the server. */
export function boardText(board: Board): string {
  return JSON.stringify({ version: BOARD_VERSION, ...board });
}

/** This page load, so a later load can tell the project's last save was its own. */
const PAGE_ID = newId('p');

const SAVED_API = '/__canvas/api/board/saved';

/** A stamp and saver read from a saved board; the server's clock made the stamp. */
const savedFields = (data: unknown) => {
  const { savedAt, savedBy } = (data ?? {}) as { savedAt?: unknown; savedBy?: unknown };
  return {
    savedAt: typeof savedAt === 'number' ? savedAt : null,
    savedBy: typeof savedBy === 'string' ? savedBy : null,
  };
};

/**
 * A board browser storage is holding for the project: a change not sent yet, on top of the save stamped `base`
 * and made by page `by`. Without `by` it's from before boards lived in `.canvas/`.
 */
export interface HeldBoard {
  board: Board;
  base: number | null;
  by: string | null;
}

export function readHeldBoard(target: string): HeldBoard | null {
  try {
    const raw = localStorage.getItem(storageKey(target));
    if (raw && raw.length <= MAX_SAVED) {
      const data = JSON.parse(raw) as { base?: unknown; by?: unknown } | null;
      const board = parseBoard(data);
      if (!board) return null;
      return {
        board,
        base: typeof data?.base === 'number' ? data.base : null,
        by: typeof data?.by === 'string' ? data.by : null,
      };
    }
  } catch {
    // unavailable or corrupt storage: nothing held
  }
  return null;
}

export function holdBoard(target: string, board: Board, base: number | null): void {
  try {
    localStorage.setItem(storageKey(target), JSON.stringify({ version: BOARD_VERSION, ...board, base, by: PAGE_ID }));
  } catch {
    // private mode or full: only the project's copy remains
  }
}

export function releaseHeldBoard(target: string): void {
  try {
    localStorage.removeItem(storageKey(target));
  } catch {
    // unavailable storage held nothing
  }
}

/**
 * Whether a held board replaces the project's. No clocks are compared: it wins only if nobody else has saved since
 * it was held, so the project's stamp is still the one it was built on, or the last save was its own page's.
 */
export function heldBoardWins(
  held: HeldBoard,
  saved: { board: Board | null; savedAt: number | null; savedBy: string | null },
): boolean {
  if (!saved.board) return true;
  if (!held.by) return false;
  return held.base === saved.savedAt || held.by === saved.savedBy;
}

/** The board to open: a held change if it's still current, else the project's, else a fresh one. */
export async function openBoard(target: string): Promise<{ board: Board; held: boolean; base: number | null }> {
  const data: unknown = await fetch(SAVED_API)
    .then((res) => (res.ok ? (res.json() as Promise<unknown>) : null))
    .catch(() => null);
  const board = parseBoard(data);
  const { savedAt, savedBy } = savedFields(data);
  const held = readHeldBoard(target);
  if (held && heldBoardWins(held, { board, savedAt, savedBy })) return { board: held.board, held: true, base: savedAt };
  // A change someone else's save overtook is dropped; a board from before `.canvas/` is kept until the next save.
  if (held?.by) releaseHeldBoard(target);
  return { board: board ?? defaultBoard(target), held: false, base: savedAt };
}

/**
 * Save to the project and return the server's stamp. On failure browser storage holds the board, for the next load
 * to send, and this returns null.
 */
export async function sendBoard(target: string, board: Board, base: number | null): Promise<number | null> {
  const stamp = await fetch(SAVED_API, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ version: BOARD_VERSION, ...board, savedBy: PAGE_ID }),
  })
    .then((res) => (res.ok ? (res.json() as Promise<{ savedAt: number }>) : null))
    .then((body) => body?.savedAt ?? null)
    .catch(() => null);
  if (stamp === null) holdBoard(target, board, base);
  return stamp;
}

/**
 * Screens going from one page to another: those that can go, and those that would only repeat a screen already showing
 * it at that size, which come off the board.
 */
export function planSwap(frames: FrameModel[], from: string, to: string) {
  const already = frames.filter((f) => !f.variant && f.path !== from && samePage(f.path, to));
  const moving = frames.filter((f) => f.path === from);
  const stayingFor = (f: FrameModel) => already.find((a) => a.device === f.device);
  return {
    move: moving.filter((f) => !stayingFor(f)),
    drop: moving.flatMap((f) => {
      const stays = stayingFor(f);
      return stays ? [{ frame: f, stays }] : [];
    }),
  };
}
