// A panel that goes, or a button that opens or closes one, must not leave the focus on the body: there the board's keys
// apply, and someone typing would delete what's selected.
import { flushSync } from 'react-dom';

const DELETES = new Set(['Backspace', 'Delete']);

/** What deletes, or what someone typing would hit: a shortcut with ⌘ or Ctrl, an arrow or Tab is neither. */
const typed = (e: KeyboardEvent): boolean =>
  !(e.metaKey || e.ctrlKey) && (DELETES.has(e.key) || e.key === 'Enter' || e.key.length === 1);

/**
 * Focus `el` and keep from the board, while it stays, what's typed there. A section (or anything that isn't a button or
 * a field) was given the focus in place of what someone was in: it is marked, so a press on the board or in a screen
 * lets go of it (fieldFocus.ts), and so does Esc, which is the board's too. Where no one was `typing` (a button that
 * went when pressed), as on a button, only the keys that delete are kept.
 */
export function restOn(el: HTMLElement, typing = true): void {
  if (el.matches('input, textarea, select')) {
    el.focus();
    return;
  }
  const section = !el.matches('button');
  const kept = section && typing ? typed : (e: KeyboardEvent) => DELETES.has(e.key);
  const keep = (e: KeyboardEvent) => {
    if (e.target !== el) return;
    if (section && e.key === 'Escape') el.blur();
    else if (kept(e)) e.stopPropagation();
  };
  const done = () => {
    // The window losing the focus blurs it too, and leaves it the focused element.
    if (document.activeElement === el) return;
    el.removeEventListener('keydown', keep);
    el.removeEventListener('blur', done);
    if (!section) return;
    el.removeAttribute('tabindex');
    el.removeAttribute('data-resting');
  };
  if (section) {
    el.tabIndex = -1;
    el.setAttribute('data-resting', '');
  }
  el.addEventListener('keydown', keep);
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
