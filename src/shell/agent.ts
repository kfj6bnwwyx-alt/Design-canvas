import type { AgentStatus } from '../shared/agentStatus.ts';
import { samePage } from '../shared/paths.ts';
import { agentBox } from './agentPin.ts';
import { type FrameModel, sizeOf } from './board.ts';
import type { Size } from './camera.ts';
import type { PinRects } from './pins.ts';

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
