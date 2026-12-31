// The element Claude is working on, followed the way a comment's pin follows its element: each screen's inspector
// reports its box with the pins (`track-pins`), so the marker can sit on it, and a screen that can't find it is
// worked on as a whole.

import type { FrameModel } from '../model/board.ts';
import { boxOn, type PinRects, shownPart } from '../model/lineEnds.ts';
import type { Shape } from '../model/shapes.ts';
import type { Size } from '../model/viewport.ts';
import type { PinRef } from '../shared/protocol.ts';

/** What the element is followed as: no thread's id, which has no colon, and no line's end, which ends in one. */
export const AGENT_PIN = 'agent:marker';

/** The pin a screen's inspector follows for the element Claude is working in it, when there is one. */
export function agentRefsFor(marks: Record<string, string | null>, frame: FrameModel): PinRef[] {
  const selector = marks[frame.id];
  return selector ? [{ id: AGENT_PIN, selector, text: '', html: '' }] : [];
}

/**
 * Each screen's work as the board shows it: an element, or the whole screen when a screen that looked for the element
 * can't find it (the page moved on, or the element is gone until it's back).
 */
export function withMissingAsWhole(
  marks: Record<string, string | null>,
  rects: PinRects,
): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const [id, selector] of Object.entries(marks))
    out[id] = selector && rects[id]?.[AGENT_PIN] === null ? null : selector;
  return out;
}

/** Where the element is on the board, when its screen found it and shows some of it. */
export function agentBox(frame: FrameModel, size: Size, rects: PinRects): Shape | null {
  const rect = rects[frame.id]?.[AGENT_PIN]?.rect;
  const shown = rect && shownPart(rect, size);
  return shown ? boxOn(frame, shown) : null;
}
