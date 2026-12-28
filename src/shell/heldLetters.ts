// When the Layers filter goes while it's being typed in (the app down, the screen taken off the board), the focus moves to
// the tab and the letters that follow are still meant for the filter: they are kept from the board there until the person
// does something else (a click, Tab, Esc).

const held = new WeakSet<EventTarget>();

/** Keep letters from the board while the focus, just moved to `tab`, stays on it. */
export function holdLetters(tab: HTMLElement): void {
  const done = () => {
    held.delete(tab);
    window.removeEventListener('pointerdown', done, true);
    tab.removeEventListener('keydown', onKey);
    tab.removeEventListener('blur', onBlur);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Tab' || e.key === 'Escape') done();
  };
  // The window losing the focus blurs the tab too, and leaves it the focused element.
  const onBlur = () => {
    if (document.activeElement !== tab) done();
  };
  held.add(tab);
  window.addEventListener('pointerdown', done, true);
  tab.addEventListener('keydown', onKey);
  tab.addEventListener('blur', onBlur);
}

export const holdsLetters = (at: EventTarget): boolean => held.has(at);
