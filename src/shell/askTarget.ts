import { type Board, frameLabel } from '../model/board.ts';
import { type Box, LABEL_SPACE, type View } from '../model/viewport.ts';
import type { AskTarget } from '../shared/claude.ts';
import { recordedUnder } from '../shared/privateSelectors.ts';
import type { Selection } from './selection.ts';

/** What a request made now would be about: the selected screen or element. Other things on the board aren't asked about. */
export function askTarget(selection: Selection | null, board: Pick<Board, 'frames'>): AskTarget | null {
  if (!selection || (selection.kind !== 'element' && selection.kind !== 'frame')) return null;
  const id = selection.kind === 'element' ? selection.frameId : selection.id;
  const frame = board.frames.find((f) => f.id === id);
  if (!frame) return null;
  const base = {
    page: frame.path,
    device: frame.device,
    name: frameLabel(frame),
    ...(frame.height !== undefined && { height: frame.height }),
  };
  if (selection.kind !== 'element') return base;
  const { selector, text, html } = selection.el;
  return { ...base, element: { selector, text, html, ...recordedUnder(selection.el) } };
}

/** The screen the pointer is over, and whether it's on what's selected there. */
export interface PointerOver {
  frameId: string;
  selection: boolean;
}

/** Whether the pointer is on what's selected, which is when the way to ask Claude about it shows. */
export function pointerOnSelection(selection: Selection | null, pointer: PointerOver | null): boolean {
  if (!selection || !pointer) return false;
  if (selection.kind === 'frame') return pointer.frameId === selection.id;
  return selection.kind === 'element' && pointer.frameId === selection.frameId && pointer.selection;
}

/** What the icon sits on: for a screen that's its page, not the label above it. */
export function askIconBox(selection: Selection | null, box: Box | null): Box | null {
  if (!box || selection?.kind !== 'frame') return box;
  return { ...box, y: box.y + LABEL_SPACE, height: box.height - LABEL_SPACE };
}

const ICON = 22;
const ICON_INSET = 4;

/** The icon's place in px over the stage: in the top right corner, or above if what's selected is too small to hold it. */
export function askIconSpot(box: Box, view: View, stage: { width: number; height: number }) {
  const right = view.x + (box.x + box.width) * view.z;
  const top = view.y + box.y * view.z;
  const roomInside = box.width * view.z >= ICON + 2 * ICON_INSET && box.height * view.z >= ICON + 2 * ICON_INSET;
  return {
    left: Math.max(EDGE, Math.min(right - ICON - ICON_INSET, stage.width - ICON - EDGE)),
    top: Math.max(
      EDGE,
      Math.min(roomInside ? top + ICON_INSET : top - ICON - ICON_INSET, stage.height - ICON - BOTTOM),
    ),
  };
}

const ASK_WIDTH = 380;
/** Its height with one line in it, until it's been measured. */
export const ASK_HEIGHT = 74;
const EDGE = 12;
/** Kept clear of the floating toolbar along the bottom. */
const BOTTOM = 72;
const GAP = 10;

/**
 * Where the ask box goes, in px over the stage: just under what it's about, and always on screen, since a tall screen's
 * bottom edge is often out of view.
 */
export function askSpot(
  box: Box,
  view: View,
  stage: { width: number; height: number },
  height = ASK_HEIGHT,
  width = ASK_WIDTH,
): { left: number; top: number } {
  const left = view.x + box.x * view.z;
  const top = view.y + (box.y + box.height) * view.z + GAP;
  return {
    left: Math.max(EDGE, Math.min(left, stage.width - width - EDGE)),
    top: Math.max(EDGE, Math.min(top, stage.height - height - BOTTOM)),
  };
}
