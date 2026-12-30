// A press on the board takes the focus from a field outside it. The board's presses stop the browser's own default
// (a drag, a pan), which is what would have moved the focus, so a field that had it, such as the outline's filter, kept
// it, and the board's keys (F, D, N, ⌘D) were typed into it.

import { isTyping } from '../shared/input.ts';

const FIELD = 'input, textarea, select, [contenteditable]';

/** What owns a field along with its own buttons: a comment box or reply (a form), a mention field with its list. */
const OWNERS = ['form', '.mention-field'];

/**
 * Take the focus from the field that has it, when the press is on something else: not in that field, not in what
 * surrounds it (a comment box's suggestions and buttons act on the field and keep its focus), and not on another
 * field, which takes the focus itself.
 */
export function letGoOfField(target: EventTarget | null, active: Element | null): void {
  if (!(active instanceof HTMLElement) || !isTyping(active)) return;
  if (!(target instanceof Node)) return;
  if (active.contains(target)) return;
  if (OWNERS.some((o) => active.closest(o)?.contains(target))) return;
  if (target instanceof Element && target.closest(FIELD)) return;
  active.blur();
}

/**
 * A press in a screen: it happens in the page, which never reaches the board's own handler, and the inspector's word
 * of it (screenFocus.ts) stands in. A shell field outside the screen lets go as it would for a press on the board.
 */
export function letGoOfFieldOnScreenPress(iframe: Element | null, active: Element | null): void {
  if (!iframe) return;
  letGoOfField(iframe, active);
  letGoOfButton(iframe, active);
}

/** A button, or what a panel's focus was rested on (panelFocus.ts). */
const HELD_BY_PRESS = 'button, [role="button"], summary, [data-resting]';

/**
 * Take the focus from a button that has it, when the press is elsewhere: the board's and the pages' presses don't move
 * the focus themselves, so the last button clicked (Undo, Tidy up) kept it, and ↵, which moves the selection, pressed
 * that button again. A resting panel and the panel's lists go the same way, or the board's keys stayed dead after a
 * press back on it.
 */
export function letGoOfButton(target: EventTarget | null, active: Element | null): void {
  if (!(active instanceof HTMLElement)) return;
  // Anything in a list that lets go (PanelViews.tsx), or what is held by itself.
  const held = active.closest('[data-let-go]') ?? (active.matches(HELD_BY_PRESS) ? active : null);
  if (!held || !(target instanceof Node) || held.contains(target)) return;
  active.blur();
}
