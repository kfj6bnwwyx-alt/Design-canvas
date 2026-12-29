// The bar moves with its element and goes with it, which its focus and its menus have to survive.
import { isTyping } from '../shared/input.ts';
import { DELETES, restOn } from './panelFocus.ts';

/** The bar is going: a focus in it is rested, since on the body ⌫ would delete what's selected. */
export function handOnFocus(bar: HTMLElement): void {
  const active = document.activeElement;
  if (!active || !bar.contains(active)) return;
  const rest = document.querySelector<HTMLElement>('.focus-rest');
  if (rest) restOn(rest, isTyping(active));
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

/** Where the bar is: where it was while it is busy, unless the board or the stage has moved. */
export function holdSpot(held: Held | null, view: string, spot: Held['spot'], isBusy: boolean): Held {
  return isBusy && held?.view === view ? held : { view, spot };
}

/** A key on the bar that would delete the selection, pressed where nobody is typing. */
export const keepsDeletes = (e: { key: string; target: EventTarget | null }): boolean =>
  DELETES.has(e.key) && !isTyping(e.target);
