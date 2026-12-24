import { askSpot } from './askTarget.ts';
import type { Box, View } from './viewport.ts';

const PAD = 12;
/** Kept clear of the floating toolbar along the bottom. */
const BOTTOM = 72;

interface Size {
  width: number;
  height: number;
}

const within = (at: number, size: number, limit: number) => Math.max(PAD, Math.min(at, limit - size));

/**
 * Where the form for a drawn rectangle goes, in px over the stage: inside it, at its top left, when there's room on
 * screen, else under it as the ask box goes. On screen either way.
 */
export function chooserSpot(box: Box, view: View, stage: Size, form: Size): { left: number; top: number } {
  const roomy = box.width * view.z >= form.width + 2 * PAD && box.height * view.z >= form.height + 2 * PAD;
  if (!roomy) return askSpot(box, view, stage, form.height);
  return {
    left: within(view.x + box.x * view.z + PAD, form.width, stage.width - PAD),
    top: within(view.y + box.y * view.z + PAD, form.height, stage.height - BOTTOM),
  };
}
