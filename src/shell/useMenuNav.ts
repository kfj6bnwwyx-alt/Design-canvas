import { type KeyboardEvent, type RefObject, useEffect, useRef } from 'react';
import { nextRow } from './menuNav.ts';

const ROWS = '[role^="menuitem"]:not(:disabled)';

const rowsOf = (wrapper: HTMLElement | null) => [...(wrapper?.querySelectorAll<HTMLElement>(ROWS) ?? [])];

/** A key with a modifier is the browser's or the board's (⌘←, ⇧↑), not a move between rows. */
const modified = (e: KeyboardEvent<HTMLElement>) => e.metaKey || e.ctrlKey || e.altKey || e.shiftKey;

const nowhere = () => !document.activeElement || document.activeElement === document.body;

/**
 * The keys of a toolbar menu: when its button is pressed with Enter the first row takes the focus, and the arrows, Home
 * and End move between the rows (from the button, Down goes to the first). A menu used from the keyboard gives the
 * focus back to its button when choosing a row closes it, as Esc does. A menu opened with the pointer leaves the focus
 * alone. Esc and a press outside are `useOutsideClose`'s. Put the returned handler on the wrapper that holds the button
 * and the menu.
 */
export function useMenuNav(wrapper: RefObject<HTMLDivElement | null>, open: boolean) {
  // Whether Enter on the button is what's opening it, and whether the keyboard has been used in it since.
  const byKey = useRef(false);
  const keyed = useRef(false);
  useEffect(() => {
    if (!open) return;
    const trigger = wrapper.current?.querySelector('button');
    keyed.current = byKey.current;
    byKey.current = false;
    if (keyed.current) rowsOf(wrapper.current)[0]?.focus();
    return () => {
      // The row that was chosen went with the menu, and the focus with it.
      if (keyed.current && nowhere()) trigger?.focus();
      keyed.current = false;
    };
  }, [open, wrapper]);
  return (e: KeyboardEvent<HTMLElement>) => {
    if (e.nativeEvent.isComposing || modified(e)) return;
    if (!open) {
      byKey.current = e.key === 'Enter' && e.target === wrapper.current?.querySelector('button');
      return;
    }
    const rows = rowsOf(wrapper.current);
    const to = nextRow(rows.length, rows.indexOf(document.activeElement as HTMLElement), e.key);
    if (to === null) return;
    e.preventDefault();
    e.stopPropagation();
    keyed.current = true;
    rows[to]?.focus();
  };
}
