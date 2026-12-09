import { isTyping } from '../shared/input.ts';

/** Keys that keep their own meaning while held: leaving (Escape) and moving focus (Tab). */
const PASS = new Set(['Escape', 'Tab']);

/**
 * Put typing held back into a field that has just taken focus, over what's selected there, as if it had been typed
 * there: through the value's own setter and an `input` event, so a controlled React field hears it.
 */
function typeInto(field: HTMLInputElement | HTMLTextAreaElement, text: string) {
  const start = field.selectionStart ?? field.value.length;
  const end = field.selectionEnd ?? start;
  const value = field.value.slice(0, start) + text + field.value.slice(end);
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')?.set;
  if (setter) setter.call(field, value);
  else field.value = value;
  field.setSelectionRange(start + text.length, start + text.length);
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * The field the held letters were meant for, marked `data-held-keys` (a new document's title). Tab and a click can put
 * focus in another field first, such as the ask box: the letters are dropped then, not typed somewhere unasked.
 */
const isHeldKeysField = (t: EventTarget | null): t is HTMLInputElement | HTMLTextAreaElement =>
  (t instanceof HTMLTextAreaElement || t instanceof HTMLInputElement) && t.dataset.heldKeys !== undefined;

/**
 * Keep keys from the board's shortcuts for a moment: between asking for something that opens a field to type in and
 * the field taking focus, typing would otherwise switch tools or add things. The letters held are put into that field
 * (marked `data-held-keys`) when it takes focus, so nothing typed early is lost; any other field gets none. ⌘ and Ctrl combinations, Escape and Tab still go through.
 * Lets go when a field takes focus, when `release` is called, or after `longest` milliseconds, whichever is first.
 */
export function holdKeys(longest = 1500): () => void {
  let held = '';
  const swallow = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || PASS.has(e.key) || isTyping(e.target)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.key === 'Backspace') held = held.slice(0, -1);
    else if (e.key.length === 1 && !e.altKey) held += e.key;
  };
  const focused = (e: FocusEvent) => {
    if (!isTyping(e.target)) return;
    const field = e.target;
    const text = held;
    release();
    // After whatever focused it has also selected in it (a new document's title is selected to be typed over).
    if (text && isHeldKeysField(field)) setTimeout(() => typeInto(field, text), 0);
  };
  const timer = setTimeout(release, longest);
  // On the way down from the window, ahead of the board's own listeners.
  window.addEventListener('keydown', swallow, true);
  window.addEventListener('focusin', focused, true);
  function release() {
    clearTimeout(timer);
    window.removeEventListener('keydown', swallow, true);
    window.removeEventListener('focusin', focused, true);
  }
  return release;
}
