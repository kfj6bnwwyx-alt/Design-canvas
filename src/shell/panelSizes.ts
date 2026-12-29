// How big the canvas's own panels are. Chrome the person arranges for themselves, so it is saved per browser and
// changes nothing Claude reads, nothing in the board and nothing undo knows of (as `layers.ts` is).

/** The sizes a grabber can set: the right panel's, outline's and Claude panel's widths and the Activity list's height. */
export type DockKind = 'panel' | 'outline' | 'claude' | 'activity';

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
  outline: '--outline-w',
  claude: '--claude-w',
  activity: '--activity-h',
};

const FIXED = {
  panel: { min: 200, max: 560, initial: 240 },
  outline: { min: 200, max: 480, initial: 252 },
  claude: { min: 260, max: 560, initial: 320 },
  activity: { min: 80, max: 480, initial: 200 },
} as const;

/** The share of the window a thing may take, so the board always keeps room. */
const SHARE = { panel: 0.4, outline: 0.4, claude: 0.4, activity: 0.5 } as const;

/** What a size may be in a window this big. The window can only lower the top, never below the minimum. */
export function limitsFor(kind: DockKind, win: WindowSize): Limits {
  const f = FIXED[kind];
  const room = Math.floor((kind === 'activity' ? win.height : win.width) * SHARE[kind]);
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

type Direction = { axis: 'x' | 'y'; sign: 1 | -1 };

/** Which way a key moves the separator, in screen terms: a left arrow takes it left, and so on. */
const DIRECTION: Record<string, Direction> = {
  ArrowLeft: { axis: 'x', sign: -1 },
  ArrowRight: { axis: 'x', sign: 1 },
  ArrowUp: { axis: 'y', sign: -1 },
  ArrowDown: { axis: 'y', sign: 1 },
};

/**
 * How each size grows with its separator's move on the screen: the right panel and the Activity list grow when
 * their separator moves towards the board (left, up), the outline and Claude's panel when it moves away from their
 * edge (right).
 */
const GROWS_WITH: Record<DockKind, Direction> = {
  panel: { axis: 'x', sign: -1 },
  outline: { axis: 'x', sign: 1 },
  claude: { axis: 'x', sign: 1 },
  activity: { axis: 'y', sign: -1 },
};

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
  const grows = GROWS_WITH[kind];
  if (!dir || dir.axis !== grows.axis) return null;
  const step = (shift ? KEY_STEP_BIG : KEY_STEP) * dir.sign * grows.sign;
  return clampSize(kind, current + step, win);
}

/** The size a drag sets: where the pointer started and is now, along the grabber's axis. */
export function draggedSize(kind: DockKind, start: number, from: number, to: number, win: WindowSize): number {
  return clampSize(kind, start + (to - from) * GROWS_WITH[kind].sign, win);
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
