// A panel that goes, or a button that opens or closes one, must not leave the focus on the body: there the board's keys
// apply, and someone typing would delete what's selected.
import { flushSync } from 'react-dom';

const DELETES = new Set(['Backspace', 'Delete']);
/** The clipboard's events, which the board takes too (clipboardEvents.ts). */
const CLIPBOARD = ['copy', 'paste'];

/**
 * Focus `el` and keep what's typed there from the board while it stays: everything but Tab on a section, which was
 * given the focus in place of what someone was in (Esc lets go of it), and only the keys that delete on a button.
 */
export function restOn(el: HTMLElement): void {
  if (el.matches('input, textarea, select')) {
    el.focus();
    return;
  }
  const section = !el.matches('button');
  const keep = (e: Event) => {
    if (e.target !== el) return;
    const { key } = e as KeyboardEvent;
    if (section ? key === 'Tab' : !DELETES.has(key)) return;
    e.stopPropagation();
    if (key === 'Escape') el.blur();
  };
  const events = section ? ['keydown', ...CLIPBOARD] : ['keydown'];
  const done = () => {
    // The window losing the focus blurs it too, and leaves it the focused element.
    if (document.activeElement === el) return;
    for (const type of events) el.removeEventListener(type, keep);
    el.removeEventListener('blur', done);
    if (section) el.removeAttribute('tabindex');
  };
  if (section) el.tabIndex = -1;
  for (const type of events) el.addEventListener(type, keep);
  el.addEventListener('blur', done);
  el.focus();
}

/** Make the change, then focus the first of `selectors` that is there. */
export function turnAndFocus(turn: () => void, ...selectors: string[]): void {
  flushSync(turn);
  for (const selector of selectors) {
    const found = document.querySelector<HTMLElement>(selector);
    if (!found) continue;
    restOn(found);
    return;
  }
}
