/**
 * The script tag this bundle is running from, read while it runs. A page can put an element named `currentScript`
 * in its markup, which `document.currentScript` would then give instead, so the browser's own getter is asked and
 * anything that isn't a script is no answer: such an element could otherwise name its own board.
 */
export function ownScript(doc: Document = document): HTMLScriptElement | null {
  const getter = Object.getOwnPropertyDescriptor(Document.prototype, 'currentScript')?.get;
  return asScript(getter ? getter.call(doc) : null);
}

export const asScript = (value: unknown): HTMLScriptElement | null =>
  value instanceof HTMLScriptElement ? value : null;
