// A press on the board takes the focus from a field outside it. The board's presses stop the browser's own default
// (a drag, a pan), which is what would have moved the focus, so a field that had it, such as the outline's filter, kept
// it, and the board's keys (F, D, N, ⌘D) were typed into it.

import { isTyping } from '../shared/input.ts';

const FIELD = 'input, textarea, select, [contenteditable]';

/**
 * Take the focus from the field that has it, when the press is on something else: not in that field, and not on another
 * field, which takes the focus itself.
 */
export function letGoOfField(target: EventTarget | null, active: Element | null): void {
  if (!(active instanceof HTMLElement) || !isTyping(active)) return;
  if (!(target instanceof Node)) return;
  if (active.contains(target)) return;
  if (target instanceof Element && target.closest(FIELD)) return;
  active.blur();
}
