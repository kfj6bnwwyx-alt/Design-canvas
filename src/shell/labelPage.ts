import type { FrameModel } from '../model/board.ts';
import { draftSlug } from '../shared/drafts.ts';

/**
 * The page shown beside a screen's name on the board: for a screen nobody named, whose name is only its device, so
 * four of them in a row can be told apart. A named screen, a variant and a draft say what they are already.
 */
export function pageInLabel(frame: Pick<FrameModel, 'name' | 'variant' | 'path'>): string | null {
  if (frame.variant || frame.name?.trim() || draftSlug(frame.path)) return null;
  return frame.path;
}
