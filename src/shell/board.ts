// What's on the canvas: screens (frames, each showing a page of the app at a
// device size) and sticky notes, positioned in world px. Saved per target app
// in the browser so a layout survives reloads.
import type { Size } from './camera.ts';
import { type Box, DEFAULT_DEVICE, type Device, deviceByName, LABEL_SPACE } from './viewport.ts';

export interface FrameModel {
  id: string;
  path: string;
  device: string;
  x: number;
  y: number;
  /**
   * Set on a variant (SPEC.md section 8): a copy of frame `of` whose edits stay
   * its own, so versions can be compared side by side before one goes to Claude.
   */
  variant?: { name: string; of: string };
}

export const MAX_VARIANT_NAME = 60;

/** The next free default name among `source`'s variants: Variant A, B, C… */
export function nextVariantName(frames: FrameModel[], source: string): string {
  const taken = new Set(frames.filter((f) => f.variant?.of === source).map((f) => f.variant?.name));
  for (let i = 0; i < 26; i++) {
    const name = `Variant ${String.fromCharCode(65 + i)}`;
    if (!taken.has(name)) return name;
  }
  return `Variant ${taken.size + 1}`;
}

export const STICKY_COLORS = ['yellow', 'pink', 'blue', 'green'] as const;
export type StickyColor = (typeof STICKY_COLORS)[number];

export interface Sticky {
  id: string;
  x: number;
  y: number;
  text: string;
  color: StickyColor;
}

export interface Board {
  frames: FrameModel[];
  stickies: Sticky[];
}

export type CanvasItem = { kind: 'frame' | 'sticky'; id: string };

export const FRAME_GAP = 80;
export const STICKY_SIZE = { width: 200, height: 160 };

export const newId = (prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 8)}`;

/** Two paths show the same page when they match without their #hash. */
export function samePage(a: string, b: string): boolean {
  return a.split('#')[0] === b.split('#')[0];
}

export function deviceOf(frame: FrameModel): Device {
  return deviceByName(frame.device);
}

function defaultBoard(): Board {
  return { frames: [{ id: newId('f'), path: '/', device: DEFAULT_DEVICE.name, x: 0, y: 0 }], stickies: [] };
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
  return sizes[frame.id] ?? { width: d.width, height: d.height };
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
    ...board.stickies.map((s) => ({ x: s.x, y: s.y, ...STICKY_SIZE })),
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

const storageKey = (target: string) => `canvas:board:${target}`;

/** Bumped when the saved shape changes; `parseBoard` reads this and the unversioned shape before it. */
export const BOARD_VERSION = 1;

// Limits on anything read back from storage (or, later, a synced board).
const MAX_SAVED = 1_000_000;
const MAX_COORD = 1_000_000;
const MAX_FRAMES = 50;
const MAX_STICKIES = 500;
const MAX_PATH = 2048;
const MAX_TEXT = 10_000;
const ID = /^[\w-]{1,64}$/;

/**
 * A board from untrusted JSON: a saved layout that may be corrupt, edited by
 * hand or written by an older version. Invalid frames and stickies are dropped
 * one by one; null when nothing usable is left or the version is unknown.
 */
export function parseBoard(data: unknown): Board | null {
  if (!isObject(data)) return null;
  if (data.version !== undefined && data.version !== BOARD_VERSION) return null;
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
    const v = f.variant;
    if (isObject(v) && typeof v.of === 'string' && ID.test(v.of)) {
      // A name cleared to retype it stays a variant.
      const name = typeof v.name === 'string' ? v.name.trim().slice(0, MAX_VARIANT_NAME) : '';
      frame.variant = { name: name || 'Variant', of: v.of };
    }
    frames.push(frame);
  }
  if (!frames.length) return null;

  const stickies: Sticky[] = [];
  for (const s of Array.isArray(data.stickies) ? data.stickies : []) {
    if (stickies.length === MAX_STICKIES) break;
    if (!isObject(s) || !coord(s.x) || !coord(s.y) || typeof s.text !== 'string' || !unique(s.id)) continue;
    const color = STICKY_COLORS.find((c) => c === s.color) ?? 'yellow';
    stickies.push({ id: s.id, x: s.x, y: s.y, text: s.text.slice(0, MAX_TEXT), color });
  }
  return { frames, stickies };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const coord = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_COORD;
// Same-origin paths only: `//host`, `/\host`, or `/\t/host` (browsers drop tabs and newlines) would load
// another site in the frame. Whitespace controls are refused outright, then the path must resolve on our origin.
const PROBE = 'http://canvas.invalid';
const hasControl = (v: string) => [...v].some((c) => c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f);
const isPath = (v: unknown): v is string => {
  if (typeof v !== 'string' || v.length > MAX_PATH || !v.startsWith('/') || hasControl(v)) return false;
  try {
    return new URL(v, PROBE).origin === PROBE;
  } catch {
    return false;
  }
};

export function loadBoard(target: string): Board {
  try {
    const raw = localStorage.getItem(storageKey(target));
    if (raw && raw.length <= MAX_SAVED) return parseBoard(JSON.parse(raw)) ?? defaultBoard();
  } catch {
    // unavailable or corrupt storage: start fresh
  }
  return defaultBoard();
}

export function saveBoard(target: string, board: Board): void {
  try {
    localStorage.setItem(storageKey(target), JSON.stringify({ version: BOARD_VERSION, ...board }));
  } catch {
    // private mode or full: the layout just won't persist
  }
}
