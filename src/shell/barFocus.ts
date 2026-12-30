// The bar moves with its element and goes with it, which its focus and its menus have to survive.
import { isTyping } from '../shared/input.ts';
import { draftCommitOf } from './draftCommit.ts';
import { DELETES, meantToType, restOn } from './panelFocus.ts';

/** A field of `within` with something typed and not yet applied: a number or alpha field marks itself when it has none. */
export function holdsDraft(within: Element | null, active: Element | null): boolean {
  if (!(active instanceof HTMLInputElement) || !within?.contains(active)) return false;
  return active.type === 'text' && !active.dataset.canvasUndo;
}

/**
 * What holds `within`'s fields is about to close: the one with the focus is left first, so that it applies what was
 * typed, as on any blur. Unmounted with the focus, it would be lost.
 */
export function commitDraft(within: Element | null): void {
  const active = document.activeElement;
  if (active instanceof HTMLElement && isTyping(active) && within?.contains(active)) active.blur();
}

/**
 * The bar is going, however it goes, with something typed in it: that is applied once the change that takes the bar has
 * been drawn, to what it was typed for. `stays` says then whether that is still there to be written to.
 */
export function leaveDraft(bar: HTMLElement, stays: () => boolean): void {
  const active = document.activeElement;
  const commit = active && holdsDraft(bar, active) && draftCommitOf(active);
  if (commit) queueMicrotask(() => stays() && commit());
}

/** A press that began on the bar, until the pointer is let go: a label being scrubbed has no focus to say so. */
export function pressHold(onRelease: () => void = () => {}) {
  let held = false;
  const release = () => {
    held = false;
    window.removeEventListener('pointerup', release, true);
    window.removeEventListener('pointercancel', release, true);
    onRelease();
  };
  return {
    press() {
      held = true;
      window.addEventListener('pointerup', release, true);
      window.addEventListener('pointercancel', release, true);
    },
    held: () => held,
  };
}

/** The bar is going: a focus in it is rested, since on the body ⌫ would delete what's selected. */
export function handOnFocus(bar: HTMLElement): void {
  const active = document.activeElement;
  if (!active || !bar.contains(active)) return;
  const rest = document.querySelector<HTMLElement>('.focus-rest');
  // As a panel's control sent nowhere: only a field that takes text had letters meant for it.
  if (rest) restOn(rest, meantToType(active, { nowhere: true, gone: true }));
}

/**
 * Close the lists open in the bar, which are placed against the window and would be left behind as it moves. Each is
 * pressed shut by its own button, the inner ones first, with the focus on that button so it isn't lost with the list.
 */
export function closeOpenMenus(bar: HTMLElement): void {
  for (const button of [...bar.querySelectorAll<HTMLElement>('[aria-expanded="true"]')].reverse()) {
    if (button.parentElement?.contains(document.activeElement)) button.focus();
    button.click();
  }
}

/** Someone is in the bar, or has a list of it open: it mustn't move from under them as the element changes size. */
export const busy = (bar: HTMLElement | null): boolean =>
  !!bar && (bar.contains(document.activeElement) || !!bar.querySelector('[aria-expanded="true"]'));

export interface Held {
  /** What the board and the stage were at. */
  view: string;
  spot: { left: number; top: number };
}

/**
 * Where the bar is: where it was while it is busy, even with its element gone from there by itself, unless the board
 * or the stage has moved or the page has scrolled.
 */
export function holdSpot(held: Held | null, view: string, spot: Held['spot'] | null, isBusy: boolean): Held | null {
  if (isBusy && held?.view === view) return held;
  return spot && { view, spot };
}

/** A key on the bar that would delete the selection, pressed where nobody is typing. */
export const keepsDeletes = (e: { key: string; target: EventTarget | null }): boolean =>
  DELETES.has(e.key) && !isTyping(e.target);
