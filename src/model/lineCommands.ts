// What Claude's draw_line asks for, found on the board: the thing each end is on, or why there's none.

import type { LineEndRequest, PointRequest } from '../shared/lineCommands.ts';
import { samePage } from '../shared/paths.ts';
import { recordedUnder } from '../shared/privateSelectors.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { type AttachedEnd, type Board, deviceOf, type FrameModel } from './board.ts';

export type Found<T> = T | { error: string };
export const isError = <T extends object>(found: Found<T>): found is { error: string } => 'error' in found;

/** The screen an end names: an ordinary one showing the page, at the size asked for when one is. */
export function screenFor(board: Board, page: string, device: string | undefined): Found<FrameModel> {
  const showing = board.frames.filter((f) => !f.variant && samePage(f.path, page));
  if (!showing.length) return { error: `No screen shows ${page}. Add it with add_screens first.` };
  const frame = device ? showing.find((f) => deviceOf(f).name === device) : showing[0];
  return frame ?? { error: `No screen shows ${page} at ${device}. See list_screens.` };
}

/** The thing an end is on, and the screen and selector to look in when it's an element. */
export function thingFor(
  board: Board,
  end: Exclude<LineEndRequest, { point: PointRequest }>,
): Found<{ item: string; frame?: FrameModel; selector?: string }> {
  if ('note' in end) {
    // A note kept from Claude is as good as not there, as it is for get_board_notes.
    return board.notes.some((n) => n.id === end.note && !n.hiddenFromAI)
      ? { item: end.note }
      : { error: `No note ${end.note}. See get_board_notes.` };
  }
  if ('doc' in end) {
    const card = board.docs?.find((d) => d.slug === end.doc && !d.hiddenFromAI);
    return card
      ? { item: card.id }
      : { error: `The document ${end.doc} has no card on the board. See get_board_notes.` };
  }
  const frame = screenFor(board, end.page, end.device);
  if (isError(frame)) return frame;
  return { item: frame.id, ...(end.selector && { frame, selector: end.selector }) };
}

/** A spot of open canvas an end asks for: the screen's corner plus the offset, in board units. */
export function pointFor(board: Board, { page, device, x, y }: PointRequest): Found<{ x: number; y: number }> {
  const frame = screenFor(board, page, device);
  return isError(frame) ? frame : { x: frame.x + x, y: frame.y + y };
}

/** An end on the element a screen found for a selector: recorded as the screen describes it, to be found again. */
export const endOnElement = (item: string, el: ElementSnapshot): AttachedEnd => ({
  item,
  element: { page: el.page, selector: el.selector, text: el.text, html: el.html, ...recordedUnder(el) },
});
