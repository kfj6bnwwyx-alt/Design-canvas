// How big the canvas's own panels are. Chrome the person arranges for themselves, so it is saved per browser and
// changes nothing Claude reads, nothing in the board and nothing undo knows of (as `layers.ts` is).

/** The sizes a grabber can set: the right panel's and Claude panel's widths. */
export type DockKind = 'panel' | 'claude';

export interface Limits {
  min: number;
  max: number;
  /** What a double-click puts it back to. */
  initial: number;
}

export interface WindowSize {
  width: number;
  height: number;
}

/** The CSS custom property each size is written to; the stylesheets read it with the initial size as fallback. */
export const DOCK_VARS: Record<DockKind, string> = {
  panel: '--panel',
  claude: '--claude-w',
};

const FIXED = {
  panel: { min: 200, max: 560, initial: 240 },
  claude: { min: 260, max: 560, initial: 320 },
} as const;

/** The share of the window a side panel may take, so the board always keeps room. */
const SHARE = 0.4;

/** What a size may be in a window this big. The window can only lower the top, never below the minimum. */
export function limitsFor(kind: DockKind, win: WindowSize): Limits {
  const f = FIXED[kind];
  const room = Math.floor(win.width * SHARE);
  return { min: f.min, max: Math.max(f.min, Math.min(f.max, room)), initial: f.initial };
}

/** `value` held between the limits, rounded to a whole pixel; the initial size when it isn't a number. */
export function clampSize(kind: DockKind, value: number, win: WindowSize): number {
  const { min, max, initial } = limitsFor(kind, win);
  const v = Number.isFinite(value) ? Math.round(value) : initial;
  return Math.min(max, Math.max(min, v));
}

export const KEY_STEP = 16;
export const KEY_STEP_BIG = 64;

/** Which way a key moves the separator across the screen. */
const DIRECTION: Record<string, 1 | -1> = { ArrowLeft: -1, ArrowRight: 1 };

/**
 * How each width grows with its separator's move on the screen: the right panel grows when its separator moves
 * towards the board (left), Claude's panel when it moves away from its edge (right).
 */
const GROWS_WITH: Record<DockKind, 1 | -1> = { panel: -1, claude: 1 };

/** The size a key sets from `current`, or null when the key is no business of a grabber. Home is the smallest, End the largest. */
export function keyedSize(
  kind: DockKind,
  key: string,
  shift: boolean,
  current: number,
  win: WindowSize,
): number | null {
  const limits = limitsFor(kind, win);
  if (key === 'Home') return limits.min;
  if (key === 'End') return limits.max;
  const dir = DIRECTION[key];
  if (!dir) return null;
  const step = (shift ? KEY_STEP_BIG : KEY_STEP) * dir * GROWS_WITH[kind];
  return clampSize(kind, current + step, win);
}

/** The size a drag sets: where the pointer started and is now, across the screen. */
export function draggedSize(kind: DockKind, start: number, from: number, to: number, win: WindowSize): number {
  return clampSize(kind, start + (to - from) * GROWS_WITH[kind], win);
}

export type SavedSizes = Partial<Record<DockKind, number>>;

/** Saved sizes from untrusted JSON: only finite numbers of the known kinds. */
export function parseSizes(data: unknown): SavedSizes {
  const d = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
  const out: SavedSizes = {};
  for (const kind of Object.keys(DOCK_VARS) as DockKind[]) {
    const v = d[kind];
    if (typeof v === 'number' && Number.isFinite(v)) out[kind] = v;
  }
  return out;
}

const KEY = 'canvas:panel-sizes';

export function loadSizes(): SavedSizes {
  try {
    return parseSizes(JSON.parse(localStorage.getItem(KEY) ?? '{}'));
  } catch {
    return {};
  }
}

/** Save one size, or forget it (`null`) so the initial one applies. */
export function saveSize(kind: DockKind, size: number | null): void {
  try {
    const next = { ...loadSizes() };
    if (size === null) delete next[kind];
    else next[kind] = size;
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // private mode or full: it just won't persist
  }
}
