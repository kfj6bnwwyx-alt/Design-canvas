// Moving through the outline's list with the keyboard.

/** Where the cursor goes for a key, or null when the key isn't one of the list's. It stops at the ends. */
export function movedBy(key: string, at: number, count: number): number | null {
  if (!count) return null;
  const last = count - 1;
  switch (key) {
    case 'ArrowDown':
      return Math.min(last, at + 1);
    case 'ArrowUp':
      return Math.max(0, at - 1);
    case 'Home':
      return 0;
    case 'End':
      return last;
    case 'PageDown':
      return Math.min(last, at + 8);
    case 'PageUp':
      return Math.max(0, at - 8);
    default:
      return null;
  }
}

/** The cursor kept within a list that has changed length, as when it's filtered. */
export const clampedTo = (at: number, count: number): number => Math.max(0, Math.min(at, count - 1));

/** Marks the button that opens the outline, which closing it with Escape returns the focus to. */
export const OUTLINE_TOGGLE = 'data-outline-toggle';

/** Puts focus back on the outline's button, once the panel that had it has gone. */
export function focusOutlineToggle(): void {
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`[${OUTLINE_TOGGLE}]`)?.focus());
}

interface Focusable {
  focus: () => void;
}

/**
 * Where the focus goes when a document is placed from under the list: the button pressed goes with its document, so the
 * focus moves now, to the list it joined, and never waits on the page with nothing focused for a key to land on the
 * board. With no list yet, it waits in the filter and goes on to the list once the document has made one.
 */
export function focusAfterPlacing(
  at: { list: () => Focusable | null; field: Focusable | null; focused: () => unknown },
  nextFrame: (run: () => void) => void = requestAnimationFrame,
): void {
  const list = at.list();
  if (list) {
    list.focus();
    return;
  }
  at.field?.focus();
  nextFrame(() => {
    if (at.focused() === at.field) at.list()?.focus();
  });
}

/** A key that types into the filter: a character on its own, which the board's shortcuts must not take. */
export const isTypedCharacter = (e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean }): boolean =>
  e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey;
