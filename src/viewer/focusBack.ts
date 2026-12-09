/**
 * After a dialog closes, put focus back on what opened it (`opener`), or on `fallback()` when that's gone; but only if
 * focus is still where the dialog left it, on the page itself. Anything focused since has been chosen: it stays.
 */
export function focusBack(opener: Element | null, fallback: () => HTMLElement | null, doc: Document = document) {
  const now = doc.activeElement;
  if (now && now !== doc.body) return;
  const to = opener instanceof HTMLElement && opener !== doc.body && opener.isConnected ? opener : fallback();
  to?.focus();
}
