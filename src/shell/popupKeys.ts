/** Whether a key closes an open popup: Esc, but not the one that ends a composition (an IME's own). */
export const closesPopup = (e: Pick<KeyboardEvent, 'key' | 'isComposing'>): boolean =>
  e.key === 'Escape' && !e.isComposing;

/**
 * Where the focus goes as a popup closes on Esc: back to the button that opened it (the first in its wrapper) when
 * the focus was inside, so the keyboard carries on from there; nowhere when it was elsewhere.
 */
export function focusAfterClose(wrapper: Element | null, active: Element | null): HTMLElement | null {
  if (!wrapper || !active || !wrapper.contains(active)) return null;
  return wrapper.querySelector<HTMLElement>('button');
}
