// Which button has the focus because the pointer clicked it, as against the keyboard reaching it. The browser's own
// `:focus-visible` can't say at the time it matters: it starts matching a clicked button at the first key pressed.

/** The button a press landed on, kept while the focus stays on it. */
export class ClickedButton {
  private el: Element | null = null;

  /** A press: on a button, that one is remembered. */
  pressed(target: EventTarget | null): void {
    this.el = target instanceof Element ? target.closest('button') : null;
  }

  /** The focus moved: anywhere but onto the pressed button, nothing is remembered. */
  focused(target: EventTarget | null): void {
    if (target !== this.el) this.el = null;
  }

  /** Whether `target` is focused by a click on it. */
  is(target: EventTarget | null): boolean {
    return !!this.el && target === this.el;
  }
}

export const clickedButton = new ClickedButton();

/** Follow presses and focus in this window. Returns the undo. */
export function watchClickedButton(win: Window, clicked: ClickedButton = clickedButton): () => void {
  const onDown = (e: Event) => clicked.pressed(e.target);
  const onFocus = (e: Event) => clicked.focused(e.target);
  win.addEventListener('pointerdown', onDown, true);
  win.addEventListener('focusin', onFocus, true);
  return () => {
    win.removeEventListener('pointerdown', onDown, true);
    win.removeEventListener('focusin', onFocus, true);
  };
}
