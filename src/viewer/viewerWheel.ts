// The published board's wheel: the board's own (src/shell/boardWheel.ts), kept apart from the canvas's. A screen scrolls
// with the wheel only once it's chosen, open in Look or holding the element picked (viewerFocus.ts); it's told when
// the board is being wheeled, so a pan that comes onto it carries on. What a screen says about the wheel counts only while the viewer last
// saw the pointer over it (watched from main.tsx), or a draft's own inspector says it's there (draftTickets.ts).

import type { InspectorMessage } from '../shared/protocol.ts';
import { createBoardWheel } from '../shell/boardWheel.ts';
import { pointerSpot } from '../shell/pointerSpot.ts';
import type { DraftTickets } from './draftTickets.ts';

/**
 * How far outside a screen the viewer's last pointer event may be for the pointer to count as gone into it: a page of
 * another site runs in a process of its own, and the viewer hears nothing at its edge (pointerSpot.ts). A draft does too,
 * but says itself when the pointer is on it.
 */
const REACH = 32;

export const viewerPointer = pointerSpot(undefined, REACH);

/** What an inspector sends only with a real pointer on its page. */
const onPage = (msg: InspectorMessage): boolean =>
  msg.type === 'wheel' || msg.type === 'wheel-kept' || (msg.type === 'pointer-over' && msg.page);

/**
 * Whether a message from a screen's frame is to be heard, by the ticket it came with. A draft's own inspector is
 * believed about the pointer: it's on the draft when the message couldn't have been sent otherwise.
 */
export function hears(tickets: DraftTickets, frame: Element | undefined, msg: InspectorMessage, ticket: unknown) {
  const word = tickets.wordOf(frame, ticket);
  if (word === 'draft' && frame && onPage(msg)) viewerPointer.enter(frame);
  return word !== 'forged';
}

export const viewerWheel = createBoardWheel((el) => viewerPointer.over(el));
