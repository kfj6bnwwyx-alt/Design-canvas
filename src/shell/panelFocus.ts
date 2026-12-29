// Opening or closing a panel takes away the button that was pressed, so the focus is given to what stands in for it.
import { flushSync } from 'react-dom';

/** Make the change, then focus the first of `selectors` that is there. */
export function turnAndFocus(turn: () => void, ...selectors: string[]): void {
  flushSync(turn);
  for (const selector of selectors) {
    const found = document.querySelector<HTMLElement>(selector);
    if (!found) continue;
    found.focus();
    return;
  }
}
