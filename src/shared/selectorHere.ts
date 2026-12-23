/** Whether this browser takes it for a selector. */
export function isSelectorHere(selector: string): boolean {
  try {
    document.createDocumentFragment().querySelector(selector);
    return true;
  } catch {
    return false;
  }
}
