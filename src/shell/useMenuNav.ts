import { type KeyboardEvent, type RefObject, useEffect } from 'react';
import { nextRow } from './menuNav.ts';

const ROWS = '[role^="menuitem"]:not(:disabled)';

const rowsOf = (wrapper: HTMLElement | null) => [...(wrapper?.querySelectorAll<HTMLElement>(ROWS) ?? [])];

const focusedByKeyboard = (el: Element | null) => {
  try {
    return !!el?.matches(':focus-visible');
  } catch {
    return false;
  }
};

/**
 * The keys of a toolbar menu: when it opens from the keyboard the first row takes the focus, and the arrows, Home and
 * End move between the rows (from the button, Down goes to the first). Esc and a press outside are `useOutsideClose`'s.
 * Put the returned handler on the wrapper that holds the button and the menu.
 */
export function useMenuNav(wrapper: RefObject<HTMLDivElement | null>, open: boolean) {
  useEffect(() => {
    if (!open) return;
    const trigger = wrapper.current?.querySelector('button');
    const active = document.activeElement;
    if (active === trigger && focusedByKeyboard(active)) rowsOf(wrapper.current)[0]?.focus();
  }, [open, wrapper]);
  return (e: KeyboardEvent<HTMLElement>) => {
    if (!open || e.nativeEvent.isComposing) return;
    const rows = rowsOf(wrapper.current);
    const to = nextRow(rows.length, rows.indexOf(document.activeElement as HTMLElement), e.key);
    if (to === null) return;
    e.preventDefault();
    e.stopPropagation();
    rows[to]?.focus();
  };
}
