// A toolbar is one stop for Tab: the arrow keys move along its buttons, and the last one used is the stop. The formatted
// editor's toolbar has ten buttons and more when the cursor is in a table, so Tab through them all stood between the
// title and the text.

/** The button an arrow key (or Home or End) moves to from button `at` of `count`, wrapping round; null for other keys. */
export function rovingTarget(key: string, count: number, at: number): number | null {
  if (count < 1) return null;
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (at + 1) % count;
    case 'ArrowLeft':
    case 'ArrowUp':
      return (at - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

const BUTTONS = 'button:not([disabled])';

/** The toolbar's buttons that can be used, in order. */
export const toolbarButtons = (toolbar: HTMLElement): HTMLButtonElement[] =>
  [...toolbar.querySelectorAll<HTMLButtonElement>(BUTTONS)].filter((b) => b.getClientRects().length > 0);

/** Make `stop` the toolbar's one Tab stop: every other button takes focus by arrow key only. */
export function setStop(buttons: readonly HTMLButtonElement[], stop: HTMLButtonElement | undefined): void {
  for (const b of buttons) b.tabIndex = b === stop ? 0 : -1;
}

/**
 * Keep `toolbar` a single Tab stop and move along it with the arrow keys. It follows the buttons coming and going (the
 * table buttons), and stays on the last one used. Returns what undoes it.
 */
export function rovingToolbar(toolbar: HTMLElement): () => void {
  let stop: HTMLButtonElement | undefined;
  let chosen = false;
  const sync = () => {
    const buttons = toolbarButtons(toolbar);
    // Until one is used, the stop is the first, whichever buttons came in first.
    if (!chosen || !stop || !buttons.includes(stop)) stop = buttons[0];
    setStop(buttons, stop);
  };
  const onFocusIn = (e: FocusEvent) => {
    if (e.target instanceof HTMLButtonElement && toolbarButtons(toolbar).includes(e.target)) {
      stop = e.target;
      chosen = true;
      sync();
    }
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const buttons = toolbarButtons(toolbar);
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const to = at < 0 || e.altKey || e.ctrlKey || e.metaKey ? null : rovingTarget(e.key, buttons.length, at);
    if (to === null) return;
    e.preventDefault();
    buttons[to].focus();
  };
  const watch = new MutationObserver(sync);
  watch.observe(toolbar, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
  toolbar.addEventListener('focusin', onFocusIn);
  toolbar.addEventListener('keydown', onKeyDown);
  sync();
  return () => {
    watch.disconnect();
    toolbar.removeEventListener('focusin', onFocusIn);
    toolbar.removeEventListener('keydown', onKeyDown);
  };
}
