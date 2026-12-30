// A panel that goes, or a button that opens or closes one, must not leave the focus on the body: there the board's keys
// apply, and someone typing would delete what's selected.
import { flushSync } from 'react-dom';
import { isTyping } from '../shared/input.ts';
import { listShows, type RightView } from './panels.ts';

export const DELETES: ReadonlySet<string> = new Set(['Backspace', 'Delete']);

/** What deletes, or what someone typing would hit: a shortcut with ⌘ or Ctrl, an arrow or Tab is neither. */
const typed = (e: KeyboardEvent): boolean =>
  !(e.metaKey || e.ctrlKey) && (DELETES.has(e.key) || e.key === 'Enter' || e.key.length === 1);

/** The kinds of input that are pressed or slid, never typed in. */
const PRESSED = new Set(['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit']);

function takesText(el: Element): boolean {
  if (el instanceof HTMLInputElement) return !PRESSED.has(el.type);
  return isTyping(el) && !el.matches('select');
}

/**
 * Whether what's typed after the focus `had` went may have been meant for it, so that letters are kept from the board
 * too. Someone whose panel went (`gone`) may be about to type, someone whose button went from under the press wasn't.
 * Sent `nowhere` (the interface hidden) only a field that takes text counts: there's no panel to say where the letters went.
 */
export function meantToType(had: Element, to: { nowhere: boolean; gone: boolean }): boolean {
  if (to.nowhere) return takesText(had);
  return to.gone || !had.matches('button');
}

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

/**
 * What `O` does to the panels: into a list, the focus goes to its filter (with no screen to filter, to its tab); back to
 * the controls, to their tab where the focus was in the panel, and is otherwise left where it is. With the interface
 * hidden there is no panel to turn, and turning one unseen could open and save a closed one.
 */
export function pressListKey(
  panels: { shown: { right: boolean }; view: RightView; toggleList: () => void },
  hidden = false,
): void {
  if (hidden) return;
  const tab = '.panel-tabs [aria-selected="true"]';
  if (!(panels.shown.right && listShows(panels.view))) turnAndFocus(panels.toggleList, '.panel .outline-filter', tab);
  else if (document.activeElement?.closest('.app > .panel')) turnAndFocus(panels.toggleList, tab);
  else panels.toggleList();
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

/** Each side panel, and the button over the board that brings it back. */
export const SIDES = [
  { side: 'claude', panel: '.claude-side', button: '.panel-open.is-claude' },
  { side: 'right', panel: '.app > .panel', button: '.panel-open.is-right' },
] as const;

/**
 * For a control to be given the focus back that has been taken out since: rests on its side's panel, or the button
 * that brings the panel back, where `⌫` deletes nothing.
 */
export function restAfterGone(gone: Element): void {
  const { panel, button } = SIDES[gone.closest('.claude-side, .panel-open.is-claude') ? 0 : 1];
  const to =
    document.querySelector<HTMLElement>(`${panel}:not([hidden])`) ?? document.querySelector<HTMLElement>(button);
  if (to) restOn(to, false);
}
