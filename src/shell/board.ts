// What's on the canvas: screens (frames, each showing a page of the app at a
// device size) and sticky notes, positioned in world px. Saved per target app
// in the browser so a layout survives reloads.
import type { Size } from './camera.ts';
import { type Box, DEVICES, type Device, LABEL_SPACE } from './viewport.ts';

export interface FrameModel {
  id: string;
  path: string;
  device: string;
  x: number;
  y: number;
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
  return DEVICES.find((d) => d.name === frame.device) ?? DEVICES[1];
}

export function defaultBoard(): Board {
  return { frames: [{ id: newId('f'), path: '/', device: DEVICES[1].name, x: 0, y: 0 }], stickies: [] };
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

export function loadBoard(target: string): Board {
  try {
    const raw = localStorage.getItem(storageKey(target));
    const board = raw ? (JSON.parse(raw) as Board) : null;
    if (board?.frames?.length && Array.isArray(board.stickies)) return board;
  } catch {
    // unavailable or corrupt storage: start fresh
  }
  return defaultBoard();
}

export function saveBoard(target: string, board: Board): void {
  try {
    localStorage.setItem(storageKey(target), JSON.stringify(board));
  } catch {
    // private mode or full: the layout just won't persist
  }
}
