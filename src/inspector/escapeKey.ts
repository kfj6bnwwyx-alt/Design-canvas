// Escape in a page, in Interact. The board's keys are the page's then, so Esc pressed in a screen clicked into would
// never reach the board to let go of it. It's told to the board when it's the page's for no purpose of its own: not
// typed into a field, not with a dialog, modal or popover of the page's open (Esc closes those, and the page may have
// just closed one with it), and not used by the page's handlers (`preventDefault`), checked once they've all had it.

import { isTyping } from '../shared/input.ts';
import type { InspectMode, InspectorMessage } from '../shared/protocol.ts';

const LAYERS = 'dialog[open], [aria-modal="true"]';

/** Whether the page has a dialog, a modal or a popover open. */
export function layerOpen(doc: Document): boolean {
  if (doc.querySelector(LAYERS)) return true;
  try {
    return !!doc.querySelector(':popover-open');
  } catch {
    // A browser without popovers has none open.
    return false;
  }
}

/** Whether a key goes to the page's own purposes before any thought of the board's. */
const pagesOwn = (e: KeyboardEvent) => isTyping(e.composedPath()[0] ?? e.target) || layerOpen(document);

/** Listen on the page's window; returns how to stop. */
export function hearEscape(
  send: (msg: InspectorMessage) => void,
  mode: () => InspectMode,
  win: Window = window,
  trusted: (e: Event) => boolean = (e) => e.isTrusted,
): () => void {
  const waiting = new Set<Event>();
  const settle = (e: KeyboardEvent) => {
    if (!waiting.delete(e) || e.defaultPrevented || layerOpen(document)) return;
    send({ type: 'escaped' });
  };
  const capture = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.repeat || !trusted(e) || mode() !== 'interact' || pagesOwn(e)) return;
    waiting.add(e);
    // After the whole dispatch too: a part of the page may stop it before it bubbles up to `settle`.
    setTimeout(() => settle(e));
  };
  win.addEventListener('keydown', capture, true);
  win.addEventListener('keydown', settle);
  return () => {
    win.removeEventListener('keydown', capture, true);
    win.removeEventListener('keydown', settle);
  };
}
