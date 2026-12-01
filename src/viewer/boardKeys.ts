// Who gets the keys after a click in a screen. A click in a framed page gives that page the focus, and its inspector
// forwards a key to the board only as a shortcut, which can't choose a tool (keys.ts). Once something is picked there,
// the page has nothing more to type into, so the board takes the keys back and its own V, I and C work again.

/** Hands the keys back to the board when a framed page has them. */
export function takeKeysBack(doc: Document = document): void {
  const el = doc.activeElement;
  if (el && el.tagName === 'IFRAME' && 'blur' in el) (el as HTMLElement).blur();
}
