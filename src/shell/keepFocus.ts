import { type RefObject, useEffect } from 'react';

/**
 * Whether the focus has fallen out of a dialog to nothing: the control that had it went away (a choice made, its
 * buttons removed), and the browser left the focus on the page's body, where the board's shortcuts would hear the keys.
 */
export function fellOut(active: Element | null, body: Element): boolean {
  return active === null || active === body;
}

/**
 * Keeps the focus in a dialog while it's open: when a control in it goes away with the focus, the dialog takes it, so
 * Esc still closes it and keys don't reach what's behind.
 */
export function useKeepFocus(dialog: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    const back = () => {
      if (el.isConnected && fellOut(document.activeElement, document.body)) el.focus();
    };
    // A removed element fires no focusout in every browser, so the dialog's own changes are watched too.
    const onFocusOut = () => setTimeout(back);
    const watch = new MutationObserver(back);
    el.addEventListener('focusout', onFocusOut);
    watch.observe(el, { childList: true, subtree: true });
    return () => {
      el.removeEventListener('focusout', onFocusOut);
      watch.disconnect();
    };
  }, [dialog]);
}
