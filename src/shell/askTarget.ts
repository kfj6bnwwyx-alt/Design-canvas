import type { AskTarget } from '../shared/claude.ts';
import { type Board, frameLabel } from './board.ts';
import type { Selection } from './selection.ts';
import type { Box, View } from './viewport.ts';

/** What a request made now would be about: the selected screen or element. Other things on the board aren't asked about. */
export function askTarget(selection: Selection | null, board: Board): AskTarget | null {
  if (!selection || (selection.kind !== 'element' && selection.kind !== 'frame')) return null;
  const id = selection.kind === 'element' ? selection.frameId : selection.id;
  const frame = board.frames.find((f) => f.id === id);
  if (!frame) return null;
  const base = { page: frame.path, device: frame.device, name: frameLabel(frame) };
  if (selection.kind !== 'element') return base;
  const { selector, text, html } = selection.el;
  return { ...base, element: { selector, text, html } };
}

const ASK_WIDTH = 380;
const ASK_HEIGHT = 96;
const EDGE = 12;
/** Kept clear of the floating toolbar along the bottom. */
const BOTTOM = 72;
const GAP = 10;

/**
 * Where the ask box goes, in px over the stage: just under what it's about, and always on screen, since a tall screen's
 * bottom edge is often out of view.
 */
export function askSpot(box: Box, view: View, stage: { width: number; height: number }): { left: number; top: number } {
  const left = view.x + box.x * view.z;
  const top = view.y + (box.y + box.height) * view.z + GAP;
  return {
    left: Math.max(EDGE, Math.min(left, stage.width - ASK_WIDTH - EDGE)),
    top: Math.max(EDGE, Math.min(top, stage.height - ASK_HEIGHT - BOTTOM)),
  };
}
