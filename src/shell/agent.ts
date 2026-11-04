import type { AgentStatus } from '../shared/agentStatus.ts';
import { samePage } from '../shared/paths.ts';
import { type FrameModel, sizeOf } from './board.ts';
import type { Size } from './camera.ts';

/** Where Claude's marker sits on the board: over the top-right corner of the screen showing its page. */
export function markerAt(
  status: AgentStatus | null,
  frames: FrameModel[],
  sizes: Record<string, Size>,
): { x: number; y: number } | null {
  const page = status?.page;
  if (!page) return null;
  const shown = frames.filter((f) => samePage(f.path, page));
  const frame = shown.find((f) => !f.variant) ?? shown[0];
  return frame ? { x: frame.x + sizeOf(frame, sizes).width, y: frame.y } : null;
}
