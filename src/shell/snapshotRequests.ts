// Claude asking for a fresh snapshot (`screenshot_page` with `as_seen`, server/claudeOnCanvas.ts `freshSnapshot`): the
// open canvas asks a live screen showing that page at that width to take one now. Plain functions.

import { type FrameModel, sizeOf } from '../model/board.ts';
import type { Size } from '../model/viewport.ts';
import { isObject } from '../shared/guards.ts';
import { isPath, samePage } from '../shared/paths.ts';

export interface SnapshotRequest {
  page: string;
  width: number;
}

/** The request, from untrusted JSON, or null for anything that isn't one. */
export function parseSnapshotRequest(v: unknown): SnapshotRequest | null {
  if (!isObject(v) || !isPath(v.page)) return null;
  const { width } = v;
  return typeof width === 'number' && Number.isFinite(width) && width > 0 ? { page: v.page, width } : null;
}

/** The screens that show `page` at `width` and have a live page to ask, those in `usable`, in board order. */
export function screensToAsk(
  frames: FrameModel[],
  sizes: Record<string, Size>,
  request: SnapshotRequest,
  usable: (frameId: string) => boolean,
): string[] {
  return frames
    .filter((f) => samePage(f.path, request.page) && sizeOf(f, sizes).width === request.width && usable(f.id))
    .map((f) => f.id);
}
