import { type FrameModel, sizeOf } from '../model/board.ts';
import type { PinRects } from '../model/lineEnds.ts';
import type { Size } from '../model/viewport.ts';
import type { AgentSaying, AgentStatus } from '../shared/agentStatus.ts';
import type { Turn } from '../shared/claude.ts';
import { samePage } from '../shared/paths.ts';
import { agentBox } from './agentPin.ts';
import { runRows } from './runsView.ts';

/**
 * Where Claude's marker sits on the board: over the top-right corner of the element it's working on, when its screen
 * can see it, else of the screen showing its page.
 */
export function markerAt(
  status: AgentStatus | null,
  frames: FrameModel[],
  sizes: Record<string, Size>,
  rects: PinRects = {},
): { x: number; y: number } | null {
  const page = status?.page;
  if (!page) return null;
  const shown = frames.filter((f) => samePage(f.path, page));
  const frame = shown.find((f) => !f.variant) ?? shown[0];
  if (!frame) return null;
  const size = sizeOf(frame, sizes);
  const box = agentBox(frame, size, rects);
  return box ? { x: box.x + box.width, y: box.y } : { x: frame.x + size.width, y: frame.y };
}

/** One of the marks on the board for who is working: a run by its number among several, or Claude. */
export interface Marker {
  key: string;
  label: string;
  status: AgentStatus;
}

/** Whose marks the board shows: the latest said, or with several runs going each of them, and each session. */
export function markersOf(turns: Turn[], latest: AgentStatus | null, sayings: AgentSaying[]): Marker[] {
  const rows = runRows(turns, sayings);
  if (!rows.length) return latest ? [{ key: 'claude', label: 'C', status: latest }] : [];
  const runs = rows.flatMap(({ id, number, status }) => (status ? [{ key: id, label: String(number), status }] : []));
  const sessions = sayings.filter((s) => s.turn === undefined);
  return [...runs, ...sessions.map((status, i) => ({ key: `session ${i}`, label: 'C', status }))];
}

type Spot = { x: number; y: number } | null;

/** Where a mark goes, or why that couldn't be worked out. */
export type Placing = { at: Spot } | { error: unknown };

/** One that fails keeps what it threw for that mark to throw as it's drawn, in its own boundary: the others stand. */
export function placing(find: () => Spot): Placing {
  try {
    return { at: find() };
  } catch (error) {
    return { error };
  }
}

/** Which marks have another before them at the very same spot, and so go beside it instead of on it. */
export const besideAnother = (spots: Spot[]): boolean[] =>
  spots.map((at, i) => !!at && spots.slice(0, i).some((other) => other?.x === at.x && other.y === at.y));
